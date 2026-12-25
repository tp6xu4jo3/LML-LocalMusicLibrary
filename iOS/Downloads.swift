import Foundation
import AVFoundation
import AudioToolbox
import UIKit

final class Downloads {
    typealias Record = [String: Any]
    private let worker = DispatchQueue(label:"local.lml.download")
    private var busy = false
    // The running job's folder: "暫停" puts a pause file in it, which the Python hook waits on.
    private var job:URL?
    var running:Bool {busy}
    // "取消": a cancel file, which the Python hook stops at; songs already finished still come in.
    func cancel() {
        guard let job=job else {return}
        FileManager.default.createFile(atPath:job.appendingPathComponent("cancel").path,contents:Data())
        try? FileManager.default.removeItem(at:job.appendingPathComponent("pause"))
    }
    func pause(_ on:Bool) {
        guard let job=job else {return}
        let flag=job.appendingPathComponent("pause")
        if on {FileManager.default.createFile(atPath:flag.path,contents:Data())}
        else {try? FileManager.default.removeItem(at:flag)}
    }

    // commit brings the songs in, and answers what to tell when it is not the usual.
    func start(_ request:Record, root:URL, notify:@escaping (String,[Any])->Void, commit:@escaping (URL)throws->(text:String,ok:Bool)?) {
        guard !busy else {return}
        let job = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at:job,withIntermediateDirectories:true)
            try JSONSerialization.data(withJSONObject:request).write(to:job.appendingPathComponent("request.json"))
        } catch {notify("downloadProgress",["無法建立下載工作",true,false]);return}
        busy=true
        self.job=job
        // Ask iOS for time to finish when the app is sent to the background mid-download.
        var task=UIBackgroundTaskIdentifier.invalid
        task=UIApplication.shared.beginBackgroundTask(withName:"LML download") {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
        let again=request["again"] != nil
        let timer=Timer.scheduledTimer(withTimeInterval:0.5,repeats:true){ _ in
            if let raw=try? String(contentsOf:job.appendingPathComponent("progress"),encoding:.utf8),let percent=Int(raw){
                let link=(try? String(contentsOf:job.appendingPathComponent("link"),encoding:.utf8)) ?? ""
                let many=link.split(separator:"/").last.map{$0 != "1"} ?? false
                let which=again ? "第 \(link) 首 · " : many ? "第 \(link) 個連結 · " : ""
                notify("downloadProgress",[which+"正在下載",false,false,percent])
            }
        }
        worker.async {
            let status=lml_download(Bundle.main.bundlePath,job.path)
            Downloads.takeAudio(job)
            DispatchQueue.main.async {
                defer {
                    try? FileManager.default.removeItem(at:job)
                    if task != .invalid {UIApplication.shared.endBackgroundTask(task)}
                }
                timer.invalidate()
                self.busy=false
                self.job=nil
                do {
                    guard status==0 || FileManager.default.fileExists(atPath:job.appendingPathComponent("result.json").path) else {throw NSError(domain:"LML",code:1,userInfo:[NSLocalizedDescriptionKey:"Python 啟動失敗"])}
                    if let told=try commit(job) {
                        var news:[Any]=[told.text,true,told.ok]
                        if told.ok {news.append(100)}
                        notify("downloadProgress",news)
                        return
                    }
                    // Some links of a batch may have failed while others came in.
                    let result=(try? JSONSerialization.jsonObject(with:Data(contentsOf:job.appendingPathComponent("result.json")))) as? Record
                    let failed=result?["failed"] as? [String] ?? [], songs=(result?["songs"] as? [Any])?.count ?? 0
                    if result?["cancelled"] as? Bool == true {notify("downloadProgress",["已取消，已完成 \(songs) 首",true,false])}
                    else if failed.isEmpty {notify("downloadProgress",["下載完成，共 \(songs) 首",true,true,100])}
                    else {notify("downloadProgress",["已完成 \(songs) 首；"+failed.prefix(5).joined(separator:"\n"),true,false])}
                } catch {notify("downloadProgress",[error.localizedDescription,true,false])}
            }
        }
    }
    // A site with only an MP4 or MOV video: its audio track is copied out, unchanged, into an M4A.
    // Runs on the download thread, before the songs are merged.
    static func takeAudio(_ job:URL) {
        let resultURL=job.appendingPathComponent("result.json")
        guard let data=try? Data(contentsOf:resultURL),
              var result=(try? JSONSerialization.jsonObject(with:data)) as? Record,
              var songs=result["songs"] as? [[String:String]] else {return}
        var failed=result["failed"] as? [String] ?? []
        songs=songs.compactMap { song in
            guard let file=song["file"], ["mp4","mov"].contains((file as NSString).pathExtension.lowercased()) else {return song}
            let input=job.appendingPathComponent(file), output=input.deletingPathExtension().appendingPathExtension("m4a")
            let asset=AVURLAsset(url:input), mix=AVMutableComposition()
            guard let source=asset.tracks(withMediaType:.audio).first,
                  let track=mix.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid),
                  (try? track.insertTimeRange(CMTimeRange(start:.zero,duration:asset.duration),of:source,at:.zero)) != nil,
                  let export=AVAssetExportSession(asset:mix,presetName:AVAssetExportPresetPassthrough) else {
                failed.append((song["title"] ?? file)+"：影片裡沒有可用的音訊")
                return nil
            }
            export.outputURL=output
            export.outputFileType = .m4a
            let done=DispatchSemaphore(value:0)
            export.exportAsynchronously {done.signal()}
            done.wait()
            try? FileManager.default.removeItem(at:input)
            guard export.status == .completed else {
                failed.append((song["title"] ?? file)+"：無法取出音訊")
                return nil
            }
            var next=song
            next["file"]=output.lastPathComponent
            return next
        }
        result["songs"]=songs
        result["failed"]=failed
        if songs.isEmpty {result["error"]=failed.prefix(5).joined(separator:"\n")}
        if let out=try? JSONSerialization.data(withJSONObject:result) {try? out.write(to:resultURL)}
    }
    // "lossless/44100" or "lossy/160" (sample rate or kbps); the page turns it into a badge. A
    // download is bounded by its source: a lossy stream saved losslessly is still only as good as it.
    static func quality(_ url:URL,sourceCodec:String="",sourceKbps:Double=0) -> String {
        guard let file=try? AVAudioFile(forReading:url) else {return ""}
        let format=file.fileFormat.streamDescription.pointee
        let rate=format.mSampleRate
        let seconds=rate>0 ? Double(file.length)/rate : 0
        let size=(try? FileManager.default.attributesOfItem(atPath:url.path)[.size] as? NSNumber)?.doubleValue ?? 0
        var kbps=seconds>0 ? size*8/seconds/1000 : 0
        var lossless=[kAudioFormatFLAC,kAudioFormatAppleLossless,kAudioFormatLinearPCM].contains(format.mFormatID)
        let codec=sourceCodec.lowercased()
        let sourceLossless=["flac","alac","wavpack","ape","tta"].contains(codec) || codec.hasPrefix("pcm_")
        if !["","none","null"].contains(codec) && !sourceLossless {
            if lossless && sourceKbps<=0 {return ""}
            if sourceKbps>0 && (lossless || sourceKbps<kbps) {kbps=sourceKbps}
            lossless=false
        }
        if lossless {return rate>0 ? "lossless/\(Int(rate))" : ""}
        return kbps>0 ? "lossy/\(Int(kbps.rounded()))" : ""
    }
    // The kind of file and what is in it, with ffprobe's names, as the desktop and Android tell it.
    // The files here have no extension, so the kind is read from the file itself.
    static func probe(_ url:URL) -> (String,Record)? {
        var opened:AudioFileID?
        guard AudioFileOpenURL(url as CFURL,.readPermission,0,&opened)==noErr, let file=opened else {return nil}
        defer {AudioFileClose(file)}
        func read<T>(_ key:AudioFilePropertyID,_ empty:T) -> T? {
            var value=empty, size=UInt32(MemoryLayout<T>.size)
            return AudioFileGetProperty(file,key,&size,&value)==noErr ? value : nil
        }
        guard let format=read(kAudioFilePropertyDataFormat,AudioStreamBasicDescription()) else {return nil}
        let depth=abs(Int(read(kAudioFilePropertySourceBitDepth,Int32(0)) ?? 0))
        let bits=depth>0 ? depth : Int(format.mBitsPerChannel)
        var stream:Record=["sample_rate":format.mSampleRate,"channels":Int(format.mChannelsPerFrame)]
        var lossless=true
        switch format.mFormatID {
        case kAudioFormatFLAC:stream["codec_name"]="flac"
        case kAudioFormatAppleLossless:stream["codec_name"]="alac"
        case kAudioFormatLinearPCM:
            stream["codec_name"]=(format.mFormatFlags & kAudioFormatFlagIsFloat != 0 ? "pcm_f" : "pcm_s")+"\(bits)"
        default:
            lossless=false
            let names:[AudioFormatID:String]=[kAudioFormatMPEG4AAC:"aac",kAudioFormatMPEG4AAC_HE:"aac",kAudioFormatMPEG4AAC_HE_V2:"aac",
                                              kAudioFormatMPEGLayer3:"mp3",kAudioFormatOpus:"opus",kAudioFormatAC3:"ac3"]
            stream["codec_name"]=names[format.mFormatID] ?? ""
        }
        if lossless && bits>0 {stream["bits_per_raw_sample"]=bits}
        if let rate=read(kAudioFilePropertyBitRate,UInt32(0)), rate>0 {stream["bit_rate"]=Int(rate)}
        var whole=Record()
        if let seconds=read(kAudioFilePropertyEstimatedDuration,Double(0)), seconds>0 {whole["duration"]=seconds}
        let kinds:[AudioFileTypeID:String]=[kAudioFileM4AType:"M4A",kAudioFileM4BType:"M4B",kAudioFileMPEG4Type:"MP4",kAudioFileMP3Type:"MP3",kAudioFileFLACType:"FLAC",
                                            kAudioFileWAVEType:"WAV",kAudioFileAIFFType:"AIFF",kAudioFileAIFCType:"AIFF",kAudioFileCAFType:"CAF",kAudioFileAAC_ADTSType:"AAC"]
        let kind=read(kAudioFilePropertyFileFormat,UInt32(0)).flatMap{kinds[$0]} ?? ""
        return (kind,["streams":[stream],"format":whole])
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
            guard let video=song["video"], !video.isEmpty, let file=song["file"],
                  !file.contains("/"), !file.hasPrefix(".") else {continue}
            let old=tracks.firstIndex{$0["video"] as? String == video}
            let key=old.flatMap{tracks[$0]["id"] as? String} ?? UUID().uuidString
            ids.append(key)
            // A song of the library whose file is gone takes the new one.
            if old != nil, FileManager.default.fileExists(atPath:root.appendingPathComponent(key).path) {continue}
            let url=job.appendingPathComponent(file)
            let audio=try AVAudioPlayer(contentsOf:url)
            let quality=Downloads.quality(url,sourceCodec:song["acodec"] ?? "",sourceKbps:Double(song["abr"] ?? "") ?? 0)
            try FileManager.default.moveItem(at:url,to:root.appendingPathComponent(key))
            moved.append(root.appendingPathComponent(key))
            var track:Record=["id":key,"title":song["title"] ?? video,"artist":artist.isEmpty ? song["artist"] ?? "" : artist,"video":video]
            if let old=old {track=tracks[old]}
            track["seconds"]=audio.duration
            track["quality"]=quality
            if let link=song["link"], link.hasPrefix("https://") {track["link"]=link}
            if let old=old {tracks[old]=track} else {tracks.append(track)}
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
    // Songs whose file was gone, fetched again (Backup.swift): each file takes its song's old place.
    // Answers like merge, and why others failed.
    func refill(_ job:URL,ids:[String],into library:Record,root:URL) throws -> (library:Record,moved:[URL],problems:[String:String],cancelled:Bool) {
        let result=(try? JSONSerialization.jsonObject(with:Data(contentsOf:job.appendingPathComponent("result.json")))) as? Record
        guard var problems=result?["problems"] as? [String:String] else {
            throw NSError(domain:"LML",code:2,userInfo:[NSLocalizedDescriptionKey:result?["error"] as? String ?? "無法下載"])
        }
        let songs=result?["songs"] as? [[String:String]] ?? [], cancelled=result?["cancelled"] as? Bool ?? false
        var tracks=library["tracks"] as? [Record] ?? [], moved=[URL]()
        for id in ids {
            guard let song=songs.first(where:{$0["again"] == id}), let file=song["file"], !file.contains("/"), !file.hasPrefix(".") else {
                if !cancelled && problems[id] == nil {problems[id]="沒有 iPhone 能使用的音訊"}
                continue
            }
            let url=job.appendingPathComponent(file), place=root.appendingPathComponent(id)
            guard UUID(uuidString:id) != nil, let i=tracks.firstIndex(where:{$0["id"] as? String == id}),
                  !FileManager.default.fileExists(atPath:place.path) else {continue}
            guard let audio=try? AVAudioPlayer(contentsOf:url) else {
                problems[id]="下載的音檔無法播放"
                continue
            }
            let quality=Downloads.quality(url,sourceCodec:song["acodec"] ?? "",sourceKbps:Double(song["abr"] ?? "") ?? 0)
            do {try FileManager.default.moveItem(at:url,to:place)} catch {
                problems[id]="無法儲存音檔"
                continue
            }
            moved.append(place)
            tracks[i]["seconds"]=audio.duration
            tracks[i]["quality"]=quality
            // They told of the file that is gone.
            tracks[i]["hash"]=nil
            tracks[i]["sourceHash"]=nil
        }
        var next=library
        next["tracks"]=tracks
        return (next,moved,problems,cancelled)
    }
}
