import UIKit
import AVFoundation
import WebKit
import UniformTypeIdentifiers
import MediaPlayer
import CryptoKit

@main
final class Player: UIResponder, UIApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, UIDocumentPickerDelegate, AVAudioPlayerDelegate {
    typealias Record = [String: Any]
    var window: UIWindow?
    private var view: WKWebView!
    private var music: MusicTab!
    private var player: AVAudioPlayer?
    // LML's own volume, sent by the page when it loads and on every change; the iPhone's stays as it is.
    private var volume: Float = 1
    private var order = [String](), original = [String]()
    private var current = "", random = false, loop = 0
    private let root = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private var index: URL { root.appendingPathComponent("library.json") }
    private var catalog: Catalog!
    let downloads = Downloads()
    private var db: Record = ["tracks": [Record](), "albums": [Record](), "playlists": [Record](), "singles": [String](), "artistCovers": [String:String]()]
    private var tracks: [Record] { db["tracks"] as? [Record] ?? [] }
    // Songs whose audio file is not on this iPhone. The page leaves them out.
    private var gone = Set<String>()
    // The library's file is damaged, or gone while there are copies of it (Backup.swift).
    private var lost = false
    private var backups: Backup { Backup(root) }
    private let copying = DispatchQueue(label: "local.lml.backup")
    private var triedToday = ""
    // Copies picked in the import window, kept until "開始匯入", and whether an import is running.
    private var picked=[URL]()
    private var importing=false
    // "暫停" during an import: the next file waits until "繼續".
    private var importPaused=false
    // "取消" during an import: no further file is started.
    private var importCancelled=false
    private var ready = false, wanted = false, resumeAfter = false, visual = false
    private var spectrum: Spectrum?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "player")
        view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        // The page scrolls inside itself. Without this, sliding down from a header button pulls the whole
        // page along, and the next tap may only stop it as it springs back.
        view.scrollView.bounces = false
        let host = UIViewController()
        host.view.backgroundColor = .black
        let pane = Pane()
        pane.backgroundColor = UIColor(red: 10 / 255, green: 11 / 255, blue: 14 / 255, alpha: 1)
        pane.clipsToBounds = true
        host.view.addSubview(pane)
        pane.addSubview(view)
        pane.translatesAutoresizingMaskIntoConstraints = false
        view.translatesAutoresizingMaskIntoConstraints = false
        music = MusicTab(pane: pane, page: view, playing: { [weak self] in self?.player?.isPlaying == true },
                         started: { [weak self] in
            // The site took over: LML must not start again when it stops.
            self?.resumeAfter = false
            if self?.player?.isPlaying == true { self?.setPlaying(false) }
        })
        let safe = host.view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([pane.topAnchor.constraint(equalTo: safe.topAnchor),pane.bottomAnchor.constraint(equalTo: safe.bottomAnchor),pane.leftAnchor.constraint(equalTo: safe.leftAnchor),pane.rightAnchor.constraint(equalTo: safe.rightAnchor),
                                     view.topAnchor.constraint(equalTo: pane.topAnchor),view.bottomAnchor.constraint(equalTo: pane.bottomAnchor),view.leftAnchor.constraint(equalTo: pane.leftAnchor),view.rightAnchor.constraint(equalTo: pane.rightAnchor)])
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = host
        window?.makeKeyAndVisible()
        let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")!
        view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            self?.status()
            self?.analyze()
            if UIApplication.shared.applicationState == .active { self?.music.watch() }
        }
        let controls = MPRemoteCommandCenter.shared()
        controls.playCommand.addTarget { _ in self.setPlaying(true); return .success }
        controls.pauseCommand.addTarget { _ in self.setPlaying(false); return .success }
        controls.togglePlayPauseCommand.addTarget { _ in self.setPlaying(self.player?.isPlaying != true); return .success }
        controls.nextTrackCommand.addTarget { _ in self.step(1); return .success }
        controls.previousTrackCommand.addTarget { _ in self.step(-1); return .success }
        controls.changePlaybackPositionCommand.addTarget { event in
            guard let e = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            self.seek(e.positionTime)
            return .success
        }
        let center = NotificationCenter.default
        center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in self?.interruption(note) }
        center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
            guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                  AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable else { return }
            self?.setPlaying(false)
            self?.music.quiet()
        }
        // The music sites stop when LML is left or the screen is locked. LML's own songs play on.
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.music.visible(false) }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.music.visible(true)
            self?.dailySoon()
        }
        return true
    }
    private func interruption(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        if type == .began {
            resumeAfter = wanted
            wanted = false
            nowPlaying()
            status()
        } else {
            let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
            if resumeAfter && options.contains(.shouldResume) { setPlaying(true) }
            resumeAfter = false
        }
    }
    private func setPlaying(_ on: Bool) {
        if on {
            music.quiet()
            try? AVAudioSession.sharedInstance().setActive(true)
            player?.play()
        } else { player?.pause() }
        wanted = player?.isPlaying == true
        nowPlaying()
        status()
    }
    private func seek(_ seconds: Double) {
        player?.currentTime = seconds
        nowPlaying()
        status()
    }
    private func nowPlaying() {
        guard let p = player, let track = tracks.first(where: {$0["id"] as? String == current}) else {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            return
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [MPMediaItemPropertyTitle: track["title"] as? String ?? "", MPMediaItemPropertyArtist: track["artist"] as? String ?? "", MPMediaItemPropertyPlaybackDuration: p.duration, MPNowPlayingInfoPropertyElapsedPlaybackTime: p.currentTime, MPNowPlayingInfoPropertyPlaybackRate: p.isPlaying ? 1.0 : 0.0]
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        music.dropAll()
        webView.reload()
    }
    private let appVersion = "v" + (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")
    func call(_ function: String, _ args: [Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: args) else { return }
        view.evaluateJavaScript(function + "(..." + String(decoding:data,as:UTF8.self) + ")")
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        lost = false
        do {
            catalog = try catalog ?? Catalog(root)
            if let existing = try catalog.load() {
                db = existing
            } else if FileManager.default.fileExists(atPath:index.path) {
                guard let saved = try JSONSerialization.jsonObject(with:Data(contentsOf:index)) as? Record,
                      saved["tracks"] is [Record] else { throw CocoaError(.fileReadCorruptFile) }
                let repaired = try Catalog.checked(saved, repair: true)
                try catalog.save(repaired)
                db = repaired
            } else if !backups.names().isEmpty {
                broken()
                return
            } else {
                call("demoProgress",[0])
                defer {call("demoProgress",[100])}
                try installDemo()
            }
            ready = true
            show()
            fillQuality()
            dailySoon()
        } catch {
            if Catalog.damaged(error) { broken() } else { call("toast",["無法讀取曲庫"]) }
        }
    }
    // The names of the audio files, which are the songs' ids.
    private func here() -> Set<String> {
        Set((try? FileManager.default.contentsOfDirectory(atPath:root.path)) ?? [])
    }
    // Gives the page the library.
    private func show() {
        gone=Set(tracks.compactMap{$0["id"] as? String}).subtracting(here())
        call("LML.update",[db,appVersion,Array(gone)])
    }

    // ---- Copies of the library (Backup.swift) and songs whose file is gone, as on Android.
    private func broken() {
        ready = false
        lost = true
        catalog = nil
        call("libraryBroken",[backups.list()])
    }
    // The list as it is now, and why something was not done.
    private func copies(_ done:String?=nil,_ work:@escaping @Sendable () throws->Void={}) {
        let backups=self.backups
        copying.async { [weak self] in
            var note=done
            do {try work()} catch {note=error.localizedDescription}
            let told=note, list=backups.list()
            DispatchQueue.main.async {
                guard let self=self else {return}
                self.call("backupsIn",[list,self.gone.count])
                if let told=told {self.call("toast",[told])}
            }
        }
    }
    // What the library's file holds, once SQLite has found it in order.
    private func sound() throws -> Record {
        guard catalog.sound(), let now=try catalog.load(), (try? Catalog.checked(now,repair:false)) != nil else {throw Backup.Problem("曲庫檢查失敗，沒有備份")}
        return now
    }
    // The day's own copy, a while after LML was opened. Nothing is said when all is well.
    private func dailySoon() {
        DispatchQueue.main.asyncAfter(deadline:.now()+4) { [weak self] in self?.daily() }
    }
    private func daily() {
        guard ready, triedToday != Backup.today() else {return}
        triedToday=Backup.today()
        do {
            let now=try sound(), backups=self.backups
            copying.async { [weak self] in
                do {try backups.daily(now)} catch {
                    let reason=error.localizedDescription
                    DispatchQueue.main.async {self?.notCopied(reason)}
                }
            }
        } catch {notCopied(error.localizedDescription)}
    }
    private func notCopied(_ reason:String) {call("toast",["曲庫備份失敗。"+reason])}
    // file: the copy to go back to, or nil to begin a new library in place of a lost one.
    private func restore(_ file:String?) {
        do {
            guard !downloads.running, !importing else {throw Backup.Problem("請先等候下載完成")}
            guard file != nil || lost else {throw Backup.Problem("曲庫正常，不需要重新建立")}
            var next:Record=["tracks":[Record](),"albums":[Record](),"playlists":[Record](),"singles":[String](),"artistCovers":[String:String]()]
            if let file=file {
                next=Backup.mend(try backups.read(file),lost ? nil : db,here()).library
                // Whatever is being copied is done first.
                if !lost && !tracks.isEmpty {
                    let now=db, backups=self.backups
                    try copying.sync {try backups.snap("before",Backup.keepBefore,now)}
                }
            }
            let stamped=try Catalog.checked(next,repair:true)
            if lost {catalog=try Catalog.renew(root,stamped)} else {try catalog.save(stamped)}
            db=stamped
        } catch {
            call("toast",["未能還原。"+error.localizedDescription])
            if lost {broken()} else {copies()}
            return
        }
        lost=false
        ready=true
        let kept=Set(tracks.compactMap{$0["id"] as? String}).intersection(here())
        order.removeAll{!kept.contains($0)}
        original.removeAll{!kept.contains($0)}
        if !current.isEmpty, !kept.contains(current) {
            player?.stop()
            player=nil
            wanted=false
            current=""
            call("statusUpdate",["",false,0,0,random,loop])
            nowPlaying()
        }
        call("libraryRestored",[file==nil ? "已建立新的曲庫" : "已還原曲庫",tracks.count-kept.count])
        show()
        fillQuality()
    }
    private func refetch(_ asked:[String]) {
        guard !downloads.running, !importing else {return}
        let songs=tracks.compactMap{song -> [String:String]? in
            guard let id=song["id"] as? String, asked.contains(id), gone.contains(id), let link=Backup.source(song) else {return nil}
            return ["id":id,"link":link]
        }
        guard !songs.isEmpty else {call("downloadProgress",["沒有可以重新下載的歌",true,false]);return}
        let ids=songs.compactMap{$0["id"]}
        downloads.start(["kind":"Singles","again":songs],root:root,notify:call) { [weak self] job in
            guard let self=self else {return nil}
            let fresh=try self.downloads.refill(job,ids:ids,into:self.db,root:self.root)
            if !fresh.moved.isEmpty {
                do {try self.save(fresh.library)} catch {
                    for url in fresh.moved {try? FileManager.default.removeItem(at:url)}
                    throw error
                }
            }
            for id in ids {Backup.problems[id]=fresh.problems[id]}
            let done=fresh.moved.count, bad=ids.count-done
            if fresh.cancelled {return ("已取消，已完成 \(done) 首",false)}
            // What could not be fetched again is listed with the reason.
            if bad>0 {DispatchQueue.main.async {self.call("missingSongs",[])}}
            return ("已重新下載 \(done) 首"+(bad>0 ? "，\(bad) 首無法下載" : ""),true)
        }
    }
    // Songs from before 2.1.3 get their quality measured off the main thread, then saved once.
    private func fillQuality() {
        let todo=tracks.compactMap{t -> (String,URL)? in
            guard t["quality"]==nil, let id=t["id"] as? String, !gone.contains(id) else {return nil}
            return (id,root.appendingPathComponent(t["file"] as? String ?? id))
        }
        guard !todo.isEmpty else {return}
        DispatchQueue.global(qos:.utility).async { [weak self] in
            var found=[String:String]()
            for (id,url) in todo {found[id]=Downloads.quality(url)}
            DispatchQueue.main.async {
                guard let self=self else {return}
                var next=self.db
                next["tracks"]=self.tracks.map{t -> Record in
                    var t=t
                    if t["quality"]==nil, let id=t["id"] as? String, let q=found[id] {t["quality"]=q}
                    return t
                }
                try? self.save(next)
            }
        }
    }
    private func installDemo() throws {
        let folder=Bundle.main.bundleURL.appendingPathComponent("Web/sample")
        let data=try Data(contentsOf:folder.appendingPathComponent("album.json"))
        guard let sample=try JSONSerialization.jsonObject(with:data) as? Record,
              let songs=sample["tracks"] as? [Record] else {throw CocoaError(.fileReadCorruptFile)}
        var records=[Record](), entries=[Record](), copied=[URL]()
        do {
            for (i,song) in songs.enumerated() {
                guard let file=song["file"] as? String else {continue}
                let key=UUID().uuidString
                let source=folder.appendingPathComponent(file).deletingPathExtension().appendingPathExtension("m4a")
                let target=root.appendingPathComponent(key)
                try FileManager.default.copyItem(at:source,to:target)
                copied.append(target)
                var item=song
                item["id"]=key
                item["video"]=String(file.prefix(11))
                item["file"]=key
                item.removeValue(forKey:"hash")
                item.removeValue(forKey:"sha256")
                records.append(item)
                entries.append(["number":i+1,"trackId":key])
                call("demoProgress",[(i+1)*99/songs.count])
            }
            var next=db
            next["tracks"]=records
            next["albums"]=[["id":"lml_preview","title":"LML Preview","artist":"Kevin MacLeod","entries":entries] as Record]
            try catalog.save(next)
            db=next
        } catch {
            for url in copied {try? FileManager.default.removeItem(at:url)}
            throw error
        }
    }
    private func save(_ next: Record) throws {
        let stamped = try Catalog.checked(next, repair: false)
        try catalog.save(stamped)
        db = stamped
        show()
    }
    private func status() {
        guard let p = player, ready, UIApplication.shared.applicationState == .active else { return }
        call("statusUpdate",[current,p.isPlaying,p.currentTime*1000,p.duration*1000,random,loop])
    }
    // Decode beside the player only while the page shows a moving visual for a playing song.
    private func analyze() {
        guard visual, ready, UIApplication.shared.applicationState == .active, let p = player, p.isPlaying, let url = p.url else {
            spectrum?.close()
            spectrum = nil
            return
        }
        if let s = spectrum, s.url != url || abs(s.position - p.currentTime) > 0.18 {
            s.close()
            spectrum = nil
        }
        if let s = spectrum { s.sync(p.currentTime); return }
        let s = Spectrum(url: url, position: p.currentTime) { [weak self] frame in
            guard let self = self, self.spectrum != nil else { return }
            self.view.evaluateJavaScript("LML.next='" + frame + "'")
        }
        spectrum = s
    }
    private func start(_ id: String) {
        guard tracks.contains(where:{$0["id"] as? String == id}), UUID(uuidString:id) != nil else { return }
        do {
            let audio=try AVAudioPlayer(contentsOf:root.appendingPathComponent(id))
            music.quiet()
            try AVAudioSession.sharedInstance().setActive(true)
            player=audio
            current=id
            audio.delegate=self
            audio.volume=volume
            wanted=audio.play()
            nowPlaying()
            status()
        } catch {call("toast",["此音檔無法播放"])}
    }
    private func step(_ n:Int) {
        guard let i=order.firstIndex(of:current) else {return}
        start(order[(i+n+order.count)%order.count])
    }
    func audioPlayerDidFinishPlaying(_ player:AVAudioPlayer, successfully flag:Bool) {
        if loop==2 {start(current)}
        else if loop==1 || current != order.last || extend() {step(1)}
        else {wanted=false;nowPlaying()}
    }
    // With repeat off a finished queue keeps going: ten random songs, as on the home page.
    private func extend() -> Bool {
        let pick=tracks.compactMap{$0["id"] as? String}.filter{!gone.contains($0)}.shuffled().prefix(10)
        var more=pick.filter{!order.contains($0)}
        if more.isEmpty {more=pick.filter{$0 != current}}
        order+=more
        original+=more
        return !more.isEmpty
    }
    // Play id right after the current song; a copy already waiting moves there.
    private func playNext(_ id:String) {
        guard id != current, tracks.contains(where:{$0["id"] as? String == id}), let i=order.firstIndex(of:current) else {return}
        var rest=order
        rest.remove(at:i)
        rest.removeAll{$0==id}
        let at=min(i,rest.count)
        rest.insert(current,at:at)
        rest.insert(id,at:at+1)
        order=rest
        original.removeAll{$0==id}
        original.insert(id,at:(original.firstIndex(of:current) ?? -1)+1)
    }
    // The import window's "選擇檔案": the picked copies stay here until "開始匯入"; the page gets their names.
    func documentPicker(_ controller:UIDocumentPickerViewController,didPickDocumentsAt urls:[URL]) {
        for url in picked where !urls.contains(url) {try? FileManager.default.removeItem(at:url)}
        picked=urls
        call("filesPicked",[urls.map{$0.lastPathComponent}])
    }
    // Files picked in the import window, placed the way it says, like a download. Embedded tags
    // name the song when they exist; audio already in the library is shared, not copied again.
    private func importFiles(_ urls:[URL],options m:Record) async {
        importing=true
        defer {
            importing=false
            importPaused=false
            importCancelled=false
            for url in urls {try? FileManager.default.removeItem(at:url)}
        }
        let kind=m["kind"] as? String ?? "Singles"
        let folder=(m["folder"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        let chosenArtist=(m["artist"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        var target=m["target"] as? String ?? ""
        var added=0, reused=0, failed=[String]()
        for (n,file) in urls.enumerated() {
            while importPaused && !importCancelled {try? await Task.sleep(nanoseconds:300_000_000)}
            if importCancelled {break}
            call("downloadProgress",["第 \(n+1)/\(urls.count) 個檔案 · 正在匯入 \(file.lastPathComponent)",false,false,100*n/urls.count])
            let fresh=UUID().uuidString
            var output=root.appendingPathComponent(fresh)
            var copied=false
            do {
                let hash=try Player.sha256(file)
                let tags=await Player.tags(file)
                let tagArtist=tags.artist ?? "本機音樂"
                let artist=kind != "Playlists" && !chosenArtist.isEmpty ? chosenArtist : tagArtist
                var next=db, list=tracks, id=fresh, shared=false
                if let i=list.firstIndex(where:{$0["sourceHash"] as? String == hash}), let key=list[i]["id"] as? String {
                    id=key
                    shared=true
                    // The song's own file was gone.
                    if !FileManager.default.fileExists(atPath:root.appendingPathComponent(key).path) {
                        output=root.appendingPathComponent(key)
                        try FileManager.default.copyItem(at:file,to:output)
                        copied=true
                    }
                    if kind=="Singles" && !chosenArtist.isEmpty {list[i]["artist"]=chosenArtist}
                } else {
                    let audio=try AVAudioPlayer(contentsOf:file)
                    try FileManager.default.copyItem(at:file,to:output)
                    copied=true
                    list.append(["id":id,"title":tags.title ?? file.deletingPathExtension().lastPathComponent,"artist":artist,
                                 "seconds":audio.duration,"sourceHash":hash,"quality":Downloads.quality(file)])
                }
                next["tracks"]=list
                // An album named in the window, or else the file's album tag; no album at all makes it a single.
                let albumTitle=folder.isEmpty ? tags.album : folder
                if kind=="Albums" && (!target.isEmpty || albumTitle != nil) {
                    var albums=next["albums"] as? [Record] ?? []
                    let i=albums.firstIndex{target.isEmpty
                        ? $0["title"] as? String == albumTitle && (!folder.isEmpty || $0["artist"] as? String == artist)
                        : $0["id"] as? String == target} ?? albums.count
                    if i==albums.count {albums.append(["id":UUID().uuidString,"title":albumTitle ?? "匯入的歌曲","artist":artist,"year":0,"entries":[Record]()])}
                    var entries=albums[i]["entries"] as? [Record] ?? []
                    if !entries.contains(where:{$0["trackId"] as? String == id}) {
                        entries.append(["trackId":id,"number":(entries.compactMap{$0["number"] as? Int}.max() ?? 0)+1])
                    }
                    albums[i]["entries"]=entries
                    // A name typed in the window gathers every file into that one album.
                    if !folder.isEmpty, let key=albums[i]["id"] as? String {target=key}
                    next["albums"]=albums
                } else if kind=="Playlists" {
                    var lists=next["playlists"] as? [Record] ?? []
                    let name=folder.isEmpty ? "匯入的歌曲" : folder
                    let i=lists.firstIndex{target.isEmpty ? $0["title"] as? String == name : $0["id"] as? String == target} ?? lists.count
                    if i==lists.count {lists.append(["id":UUID().uuidString,"title":name,"art":lists.count%6,"trackIds":[String]()])}
                    var members=lists[i]["trackIds"] as? [String] ?? []
                    if !members.contains(id) {members.append(id)}
                    lists[i]["trackIds"]=members
                    if let key=lists[i]["id"] as? String {target=key}
                    next["playlists"]=lists
                } else {
                    var singles=next["singles"] as? [String] ?? []
                    if !singles.contains(id) {singles.append(id)}
                    next["singles"]=singles
                }
                try save(next)
                if shared {reused+=1} else {added+=1}
            } catch {
                if copied {try? FileManager.default.removeItem(at:output)}
                failed.append(file.lastPathComponent)
            }
        }
        var note=(importCancelled ? "已取消，已加入 " : "匯入完成，已加入 ")+"\(added) 首"
        if reused>0 {note+="，\(reused) 首沿用音樂庫的音源"}
        if !failed.isEmpty {note+="，\(failed.count) 個檔案無法匯入："+failed.prefix(3).joined(separator:"、")+(failed.count>3 ? "…" : "")}
        call("downloadProgress",[note,true,failed.isEmpty && !importCancelled,100])
    }
    // LRCLIB lookups for the page: only its get and search endpoints, answered to
    // lrclibDone(request, status, body), the same way on Android.
    private func lrclib(_ m:Record) {
        let request=m["request"] as? String ?? ""
        guard let path=m["path"] as? String, ["get","search"].contains(path),
              var parts=URLComponents(string:"https://lrclib.net/api/"+path) else {call("lrclibDone",[request,0,""]);return}
        parts.queryItems=(m["params"] as? [String:Any] ?? [:]).map{URLQueryItem(name:$0.key,value:"\($0.value)")}
        guard let url=parts.url else {call("lrclibDone",[request,0,""]);return}
        var ask=URLRequest(url:url,timeoutInterval:20)
        ask.setValue("LML Local Music Library",forHTTPHeaderField:"User-Agent")
        URLSession.shared.dataTask(with:ask) { [weak self] data,response,_ in
            let status=(response as? HTTPURLResponse)?.statusCode ?? 0
            let body=status==200 && (data?.count ?? 0)<4_000_000 ? String(decoding:data ?? Data(),as:UTF8.self) : ""
            DispatchQueue.main.async {self?.call("lrclibDone",[request,status,body])}
        }.resume()
    }
    // What a song's file is made of, for the page's "音訊詳細資訊"; read off the main thread.
    private func audioInfo(_ id:String) {
        guard let song=tracks.first(where:{$0["id"] as? String == id}) else {return}
        let url=root.appendingPathComponent(song["file"] as? String ?? id)
        let seconds=song["seconds"] as? Double ?? 0, quality=song["quality"] as? String ?? ""
        DispatchQueue.global(qos:.userInitiated).async { [weak self] in
            var info:Record=["ext":"","seconds":seconds,"quality":quality]
            if let size=(try? FileManager.default.attributesOfItem(atPath:url.path))?[.size] as? NSNumber {info["size"]=size}
            if let (ext,probe)=Downloads.probe(url) {
                info["ext"]=ext
                info["probe"]=probe
            }
            let found=info
            DispatchQueue.main.async {self?.call("audioInfoIn",[id,found])}
        }
    }
    private static func sha256(_ url:URL) throws -> String {
        let handle=try FileHandle(forReadingFrom:url)
        defer {try? handle.close()}
        var hasher=SHA256()
        while let chunk=try handle.read(upToCount:1<<20), !chunk.isEmpty {hasher.update(data:chunk)}
        return hasher.finalize().map{String(format:"%02x",$0)}.joined()
    }
    private static func tags(_ url:URL) async -> (title:String?,artist:String?,album:String?) {
        guard let items=try? await AVURLAsset(url:url).load(.commonMetadata) else {return (nil,nil,nil)}
        func text(_ key:AVMetadataKey) async -> String? {
            guard let item=AVMetadataItem.metadataItems(from:items,withKey:key,keySpace:.common).first,
                  let value=try? await item.load(.stringValue) else {return nil}
            let trimmed=value.trimmingCharacters(in:.whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        }
        return (await text(.commonKeyTitle),await text(.commonKeyArtist),await text(.commonKeyAlbumName))
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let m=message.body as? Record,let action=m["action"] as? String,
              ready || (lost && ["backups","backupLook","backupDelete","restore","freshLibrary","openLink"].contains(action)) else {return}
        let id=m["id"] as? String ?? ""
        var next=db
        do {
            switch action {
            case "download":
                downloads.start(m,root:root,notify:call) { [weak self] result in
                    guard let self = self else {return nil}
                    let (next, moved) = try self.downloads.merge(result,request:m,into:self.db,root:self.root)
                    do { try self.save(next) } catch {
                        for url in moved { try? FileManager.default.removeItem(at:url) }
                        throw error
                    }
                    return nil
                }
            case "backups":copies()
            case "backupNow":
                let now=try? sound(), backups=self.backups
                copies("已備份曲庫") {
                    guard let now=now else {throw Backup.Problem("曲庫檢查失敗，沒有備份")}
                    try backups.make(true,now)
                }
            case "backupDelete":
                let file=m["file"] as? String ?? "", backups=self.backups
                copies("已刪除備份") {try backups.delete(file)}
            case "backupLook":
                let file=m["file"] as? String ?? "", now=lost ? nil : db, have=here(), backups=self.backups
                copying.async { [weak self] in
                    do {
                        let look=try backups.look(file,now,have)
                        DispatchQueue.main.async {self?.call("backupLooked",[file,look])}
                    } catch {
                        DispatchQueue.main.async {self?.copies {throw error}}
                    }
                }
            case "restore":restore(m["file"] as? String ?? "")
            case "freshLibrary":restore(nil)
            case "missingSongs":call("missingSongsIn",[Backup.missing(db,here())])
            case "refetch":
                let ids=try JSONSerialization.jsonObject(with:Data((m["value"] as? String ?? "").utf8)) as? [String]
                refetch(ids ?? [])
            case "importFiles":
                guard !importing else {break}
                guard !picked.isEmpty else {call("downloadProgress",["請先選擇檔案",true,false]);break}
                let files=picked
                picked=[]
                Task {await importFiles(files,options:m)}
            case "cancelDownload":
                if importing {importCancelled=true;importPaused=false}
                if downloads.running {downloads.cancel()}
            case "pauseDownload":
                let on=m["mode"] as? String == "pause"
                if importing {importPaused=on}
                if downloads.running {downloads.pause(on)}
                call("downloadPausedChanged",[on && (importing || downloads.running)])
            case "pickFiles":
                let picker=UIDocumentPickerViewController(forOpeningContentTypes:[.audio],asCopy:true)
                picker.delegate=self
                picker.allowsMultipleSelection=true
                window?.rootViewController?.present(picker,animated:true)
            case "play":
                original=m["ids"] as? [String] ?? []
                random=m["shuffle"] as? Bool ?? false
                loop=m["repeat"] as? Int ?? 0
                order=m["order"] as? [String] ?? (random ? original.shuffled() : original)
                if order.isEmpty {order=original}
                start(id)
                if let ms=m["offset"] as? Double {seek(ms/1000)}
                if m["paused"] as? Bool == true {setPlaying(false)}
            // The music sites.
            case "site":
                if m["on"] as? Bool == true {music.show(id,m["url"] as? String ?? "",CGFloat(m["top"] as? Double ?? 0))} else {music.hide()}
            case "siteHole":
                let edge=["left","top","right","bottom"].map{CGFloat(m[$0] as? Double ?? 0)}
                music.keep(edge[0],edge[1],edge[2],edge[3])
            case "siteForget":music.forget(id)
            case "siteIcons":music.icons(m["hosts"] as? [String] ?? [],m["fetch"] as? Bool ?? false)
            case "musicCover":music.cover(m["on"] as? Bool ?? false)
            case "musicBack":music.back()
            case "keyboard":view.evaluateJavaScript("LML.keyboard()",completionHandler:nil)
            case "visual":
                visual=m["on"] as? Bool ?? false
                analyze()
            case "queue":call("showQueue",[order.isEmpty ? NSNull() as Any : order as Any])
            case "jump":start(id)
            case "playNext":playNext(id)
            case "lrclib":lrclib(m)
            case "audioInfo":audioInfo(id)
            case "openLink":
                // About page links: only https pages on the hosts it shows, opened in Safari.
                if let text=m["url"] as? String, let url=URL(string:text), url.scheme=="https",
                   ["github.com","ffmpeg.org","lrclib.net"].contains(url.host ?? "") {UIApplication.shared.open(url)}
            case "reorder":
                // Accept the page's dragged order only when it holds the same songs.
                if let ids=m["ids"] as? [String], ids.sorted()==order.sorted() {order=ids}
            case "next":step(1)
            case "prev":step(-1)
            case "toggle":setPlaying(player?.isPlaying != true)
            case "volume":
                volume=Float(min(1,max(0,m["value"] as? Double ?? 1)))
                player?.volume=volume
            case "seek":seek((m["ms"] as? Double ?? 0)/1000)
            case "repeat":loop=(loop+1)%3
            case "shuffle":random.toggle();order=random ? original.shuffled() : original
            case "save","deleteRecords":
                for k in ["tracks","albums","singles","playlists","artistCovers"] where m[k] != nil {next[k]=m[k]}
                if let preset=m["preset"] as? Record, let type=preset["type"] as? String,
                   let key=preset["id"] as? String, let jpeg=preset["jpeg"] as? String {
                    let url="data:image/jpeg;base64,"+jpeg
                    if type=="artist" {
                        var covers=next["artistCovers"] as? [String:String] ?? [:]
                        covers[key]=url
                        next["artistCovers"]=covers
                    } else if var items=next[type] as? [Record], let index=items.firstIndex(where:{$0["id"] as? String == key}) {
                        items[index]["cover"]=url
                        next[type]=items
                    }
                }
                let before=tracks
                try save(next)
                if action=="deleteRecords" {
                    // The records are already saved; one file that cannot be removed must not
                    // leave the rest behind.
                    var failed=0
                    for key in m["ids"] as? [String] ?? [] where UUID(uuidString:key) != nil && before.contains(where:{$0["id"] as? String == key}) && !tracks.contains(where:{$0["id"] as? String == key}) {
                        if current==key {player=nil}
                        order.removeAll{$0==key}
                        original.removeAll{$0==key}
                        let file=root.appendingPathComponent(key)
                        if FileManager.default.fileExists(atPath:file.path) && (try? FileManager.default.removeItem(at:file)) == nil {failed+=1}
                    }
                    if failed>0 {call("toast",["曲庫已更新，但 \(failed) 個音檔未能刪除"])}
                }
            case "lyrics","preset":
                let type=m["type"] as? String ?? "tracks"
                let cover="data:image/jpeg;base64,"+(m["jpeg"] as? String ?? "")
                if type=="artist" {
                    var covers=db["artistCovers"] as? [String:String] ?? [:]
                    covers[id]=cover
                    next["artistCovers"]=covers
                } else if var records=db[type] as? [Record],let i=records.firstIndex(where:{$0["id"] as? String == id}) {
                    if action=="lyrics" {
                        // Lyrics found automatically never replace lyrics the song already has.
                        if m["onlyEmpty"] as? Bool == true, let old=records[i]["lyrics"] as? String, !old.isEmpty {return}
                        records[i]["lyrics"]=m["value"]
                    } else {records[i]["cover"]=cover}
                    next[type]=records
                }
                try save(next)
            case "exportLyrics":
                let url=FileManager.default.temporaryDirectory.appendingPathComponent("Lyrics.lrc")
                try (m["value"] as? String ?? "").write(to:url,atomically:true,encoding:.utf8)
                window?.rootViewController?.present(UIDocumentPickerViewController(forExporting:[url]),animated:true)
            default:break
            }
        } catch {call("toast",["操作未完成，請檢查儲存空間"]);show()}
    }
}
