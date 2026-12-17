import Foundation
import AVFoundation
import UIKit

final class Downloads {
    typealias Record = [String: Any]
    private let worker = DispatchQueue(label:"local.lml.download")
    private var busy = false

    func start(_ request:Record, root:URL, notify:@escaping (String,[Any])->Void, commit:@escaping (URL)throws->Void) {
        guard !busy else {return}
        let job = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at:job,withIntermediateDirectories:true)
            try JSONSerialization.data(withJSONObject:request).write(to:job.appendingPathComponent("request.json"))
        } catch {notify("downloadProgress",["無法建立下載工作",true,false]);return}
        busy=true
        // Ask iOS for time to finish when the app is sent to the background mid-download.
        var task=UIBackgroundTaskIdentifier.invalid
        task=UIApplication.shared.beginBackgroundTask(withName:"LML download") {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
        let timer=Timer.scheduledTimer(withTimeInterval:0.5,repeats:true){ _ in
            if let raw=try? String(contentsOf:job.appendingPathComponent("progress"),encoding:.utf8),let percent=Int(raw){
                notify("downloadProgress",["正在下載",false,false,percent])
            }
        }
        worker.async {
            let status=lml_download(Bundle.main.bundlePath,job.path)
            DispatchQueue.main.async {
                defer {
                    try? FileManager.default.removeItem(at:job)
                    if task != .invalid {UIApplication.shared.endBackgroundTask(task)}
                }
                timer.invalidate()
                self.busy=false
                do {
                    guard status==0 || FileManager.default.fileExists(atPath:job.appendingPathComponent("result.json").path) else {throw NSError(domain:"LML",code:1,userInfo:[NSLocalizedDescriptionKey:"Python 啟動失敗"])}
                    try commit(job)
                    notify("downloadProgress",["下載完成",true,true,100])
                } catch {notify("downloadProgress",[error.localizedDescription,true,false])}
            }
        }
    }
    // Returns the new library and the audio files moved into the library folder, so the caller
    // can remove exactly those files when the library cannot be saved.
    func merge(_ job:URL,request:Record,into library:Record,root:URL) throws -> (Record,[URL]) {
        let data=try Data(contentsOf:job.appendingPathComponent("result.json"))
        let result=try JSONSerialization.jsonObject(with:data) as? Record
        guard let songs=result?["songs"] as? [[String:String]],let first=songs.first else {
            throw NSError(domain:"LML",code:2,userInfo:[NSLocalizedDescriptionKey:result?["error"] as? String ?? "無法下載"])
        }
        var db=library, tracks=db["tracks"] as? [Record] ?? [], ids=[String](), moved=[URL]()
        let artist=request["artist"] as? String ?? ""
        do {
        for song in songs {
            guard let video=song["video"],video.range(of:"^[A-Za-z0-9_-]{11}$",options:.regularExpression) != nil else {continue}
            if let old=tracks.first(where:{$0["video"] as? String == video}),let key=old["id"] as? String {ids.append(key);continue}
            let url=job.appendingPathComponent(video+".m4a")
            let audio=try AVAudioPlayer(contentsOf:url)
            let key=UUID().uuidString
            try FileManager.default.moveItem(at:url,to:root.appendingPathComponent(key))
            moved.append(root.appendingPathComponent(key))
            tracks.append(["id":key,"title":song["title"] ?? video,"artist":artist.isEmpty ? song["artist"] ?? "" : artist,"seconds":audio.duration,"video":video])
            ids.append(key)
        }
        } catch {
            for url in moved {try? FileManager.default.removeItem(at:url)}
            throw error
        }
        db["tracks"]=tracks
        let kind=request["kind"] as? String ?? "Singles"
        if kind=="Singles" {
            var singles=db["singles"] as? [String] ?? []
            for id in ids where !singles.contains(id) {singles.append(id)}
            db["singles"]=singles
        } else {
            let album=kind=="Albums", key=album ? "albums":"playlists"
            var groups=db[key] as? [Record] ?? []
            let target=request["target"] as? String ?? "", folder=request["folder"] as? String ?? ""
            let name=folder.isEmpty ? first["album"] ?? "下載" : folder
            let i=groups.firstIndex{target.isEmpty ? $0["title"] as? String == name : $0["id"] as? String == target} ?? groups.count
            if i==groups.count {groups.append(["id":UUID().uuidString,"title":name,"artist":artist.isEmpty ? first["artist"] ?? "" : artist])}
            if album {
                var entries=groups[i]["entries"] as? [Record] ?? []
                for id in ids where !entries.contains(where:{$0["trackId"] as? String == id}) {entries.append(["trackId":id,"number":entries.count+1])}
                groups[i]["entries"]=entries
            } else {
                var members=groups[i]["trackIds"] as? [String] ?? []
                for id in ids where !members.contains(id) {members.append(id)}
                groups[i]["trackIds"]=members
            }
            db[key]=groups
        }
        return (db,moved)
    }
}
