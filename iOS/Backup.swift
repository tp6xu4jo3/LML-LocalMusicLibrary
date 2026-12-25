import Foundation
import CryptoKit

// Copies of the library in this app's own folder (Documents/Backups), by Android's rules (Backup.java):
// one at the first opening of a day, on request, and before going back to one. A copy is the whole
// library as it is saved, named with its hash. Lyrics and covers are in the library here; audio is
// not. Deleting the app deletes the copies too.
struct Backup {
    typealias Record = [String: Any]
    struct Problem: LocalizedError {
        let text: String
        init(_ text: String) {self.text=text}
        var errorDescription: String? {text}
    }
    static let keepDaily = 3, keepBefore = 3
    // Why a song could not be fetched again, until it is or LML closes. Main thread only.
    static var problems = [String:String]()
    private let folder: URL

    init(_ root: URL) {folder=root.appendingPathComponent("Backups")}

    // ---- The copies.
    private static func fits(_ name: String, _ kinds: String) -> Bool {
        name.range(of:"^("+kinds+")-[0-9]{8}-[0-9]{6}-[a-f0-9]{64}[.]json$",options:.regularExpression) != nil
    }
    // Newest first, of these kinds.
    func names(_ kinds: String = "library|manual|before") -> [String] {
        let found=((try? FileManager.default.contentsOfDirectory(atPath:folder.path)) ?? []).filter{Backup.fits($0,kinds)}
        func time(_ name: String) -> Substring {name[(name.firstIndex(of:"-") ?? name.startIndex)...]}
        return found.sorted{time($0)>time($1)}
    }
    private static func stamp(_ form: String) -> String {
        let f=DateFormatter()
        f.locale=Locale(identifier:"en_US_POSIX")
        f.dateFormat=form
        return f.string(from:Date())
    }
    static func today() -> String {stamp("yyyyMMdd")}
    private static func hash(_ data: Data) -> String {
        SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
    }
    // The library in a copy that is whole.
    func read(_ name: String) throws -> Record {
        let file=folder.appendingPathComponent(name)
        guard Backup.fits(name,"library|manual|before"), FileManager.default.fileExists(atPath:file.path) else {throw Problem("找不到這份備份")}
        guard let data=try? Data(contentsOf:file), name.hasSuffix("-"+Backup.hash(data)+".json"),
              let copy=(try? JSONSerialization.jsonObject(with:data)) as? Record,
              let db=copy["library"] as? Record, db["tracks"] is [Record], db["albums"] is [Record],
              db["playlists"] is [Record], db["singles"] is [String] else {throw Problem("備份檔案已損壞")}
        return db
    }
    // Only when the new copy can be read back do the oldest go.
    func snap(_ kind: String, _ keep: Int, _ db: Record) throws {
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
        let data=try JSONSerialization.data(withJSONObject:["version":1,"library":db] as Record)
        let name=kind+"-"+Backup.stamp("yyyyMMdd-HHmmss")+"-"+Backup.hash(data)+".json"
        let file=folder.appendingPathComponent(name)
        do {
            try data.write(to:file,options:.atomic)
            _=try read(name)
        } catch {
            try? FileManager.default.removeItem(at:file)
            throw error
        }
        // One that cannot be removed goes with the next copy.
        for old in names(kind).dropFirst(keep) {try? FileManager.default.removeItem(at:folder.appendingPathComponent(old))}
    }
    func make(_ asked: Bool, _ db: Record) throws {
        guard !Backup.tracks(db).isEmpty else {
            if asked {throw Problem("曲庫是空的，沒有可備份的內容")}
            return
        }
        // A damaged copy is no reason to skip a good one.
        if let last=names(asked ? "manual" : "library|manual").first, let was=try? read(last), Backup.plain(was)==Backup.plain(db) {
            if asked {throw Problem("曲庫和上一份手動備份相同，不需要再備份")}
            return
        }
        if asked {try snap("manual",Int.max,db)} else {try snap("library",Backup.keepDaily,db)}
    }
    func daily(_ db: Record) throws {
        guard !names("library").contains(where:{$0.hasPrefix("library-"+Backup.today())}) else {return}
        try make(false,db)
    }
    func delete(_ name: String) throws {
        let file=folder.appendingPathComponent(name)
        guard Backup.fits(name,"manual"), FileManager.default.fileExists(atPath:file.path) else {throw Problem("找不到這份手動備份")}
        do {try FileManager.default.removeItem(at:file)} catch {throw Problem("無法刪除備份")}
    }
    func list() -> [Record] {
        names().map { name -> Record in
            let part=name.components(separatedBy:"-"), d=part[1], t=part[2]
            let when="\(d.prefix(4))/\(d.dropFirst(4).prefix(2))/\(d.suffix(2)) \(t.prefix(2)):\(t.dropFirst(2).prefix(2))"
            var one: Record=["file":name,"kind":part[0],"when":when]
            if let db=try? read(name) {one.merge(Backup.count(db)){_,new in new}} else {one["damaged"]=true}
            return one
        }
    }

    // ---- What is in a library.
    static func tracks(_ db: Record) -> [Record] {db["tracks"] as? [Record] ?? []}
    private static func key(_ song: Record) -> String {song["id"] as? String ?? ""}
    private static func count(_ db: Record) -> Record {
        ["songs":tracks(db).count,"albums":(db["albums"] as? [Any])?.count ?? 0,"lists":(db["playlists"] as? [Any])?.count ?? 0]
    }
    // The same whatever order its keys are in. When it was saved, and what LML measures by itself,
    // make no other library.
    static func plain(_ db: Record) -> String {
        var out=""
        write(db,&out)
        return out
    }
    private static func write(_ value: Any, _ out: inout String) {
        if let text=value as? String {out+="\(text.utf8.count):"+text}
        else if let map=value as? Record {
            out+="{"
            for name in map.keys.sorted() where name != "modified" && name != "quality" {
                guard let one=map[name], !(one is NSNull), one as? String != "" else {continue}
                write(name,&out)
                write(one,&out)
            }
            out+="}"
        } else if let list=value as? [Any] {
            out+="["
            for one in list {write(one,&out)}
            out+="]"
        } else if let number=value as? NSNumber {out+="\(number.doubleValue);"}
    }
    // Where a song came from. Those from before links were kept still have their YouTube id.
    static func source(_ song: Record) -> String? {
        if let link=song["link"] as? String, link.hasPrefix("https://"), link.count<2000, !link.contains("\""),
           link.rangeOfCharacter(from:.whitespacesAndNewlines) == nil {return link}
        guard let video=song["video"] as? String, video.range(of:"^[A-Za-z0-9_-]{11}$",options:.regularExpression) != nil else {return nil}
        return "https://www.youtube.com/watch?v="+video
    }

    // ---- Going back to a copy. here: the names of the audio files on this iPhone, which are the songs' ids.
    private static func take(_ from: Record, _ to: inout Record) {
        for name in ["file","hash","sourceHash","quality","seconds","link"] {if let value=from[name] {to[name]=value}}
    }
    private static func same(_ a: Record, _ b: Record) -> Bool {
        guard let video=a["video"] as? String, !video.isEmpty else {return false}
        return video == b["video"] as? String
    }
    // Songs added since the copy stay, as singles. now: the library in use, or nil when it is lost.
    // Answers how many were added.
    static func mend(_ copy: Record, _ now: Record?, _ here: Set<String>) -> (library: Record, later: Int) {
        guard let now=now else {return (copy,0)}
        var songs=tracks(copy), singles=copy["singles"] as? [String] ?? [], later=0
        var place=[String:Int](), renamed=[String:String]()
        for (i,song) in songs.enumerated() {place[key(song)]=i}
        var gone=songs.indices.filter{!here.contains(key(songs[$0]))}
        for song in tracks(now) where here.contains(key(song)) {
            if let i=place[key(song)] {
                take(song,&songs[i])
            } else if let n=gone.firstIndex(where:{same(songs[$0],song)}) {
                // Deleted and downloaded again since the copy: the same song under a new id, which the
                // file has too, so the old one takes that id.
                let i=gone.remove(at:n)
                renamed[key(songs[i])]=key(song)
                songs[i]["file"]=nil
                take(song,&songs[i])
                songs[i]["id"]=key(song)
            } else {
                songs.append(song)
                singles.append(key(song))
                later+=1
            }
        }
        var next=copy
        next["tracks"]=songs
        next["singles"]=singles.map{renamed[$0] ?? $0}
        next["albums"]=(copy["albums"] as? [Record] ?? []).map{album -> Record in
            var album=album
            album["entries"]=(album["entries"] as? [Record] ?? []).map{entry -> Record in
                var entry=entry
                if let old=entry["trackId"] as? String, let new=renamed[old] {entry["trackId"]=new}
                return entry
            }
            return album
        }
        next["playlists"]=(copy["playlists"] as? [Record] ?? []).map{list -> Record in
            var list=list
            list["trackIds"]=(list["trackIds"] as? [String] ?? []).map{renamed[$0] ?? $0}
            return list
        }
        func modified(_ db: Record) -> Int64 {(db["modified"] as? NSNumber)?.int64Value ?? 0}
        next["modified"]=max(modified(copy),modified(now))
        return (next,later)
    }
    func look(_ name: String, _ now: Record?, _ here: Set<String>) throws -> Record {
        let (db,later)=Backup.mend(try read(name),now,here)
        let lost=Backup.tracks(db).filter{!here.contains(Backup.key($0))}
        var out=Backup.count(db)
        out["later"]=later
        out["lost"]=lost.count
        out["again"]=lost.filter{Backup.source($0) != nil}.count
        out["was"]=now.map{Backup.count($0) as Any} ?? NSNull()
        return out
    }
    // Songs of the library whose file is not on this iPhone.
    static func missing(_ db: Record, _ here: Set<String>) -> [Record] {
        tracks(db).filter{!here.contains(key($0))}.map{song -> Record in
            ["id":key(song),"title":song["title"] as? String ?? "","artist":song["artist"] as? String ?? "",
             "again":source(song) != nil,"problem":problems[key(song)].map{$0 as Any} ?? NSNull()]
        }
    }
}
