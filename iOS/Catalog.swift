import Foundation
import SQLite3

final class Catalog {
    private var handle: OpaquePointer?
    private let root: URL
    private let sql = Bundle.main.bundleURL.appendingPathComponent("Web")

    init(_ root: URL) throws {
        self.root = root
        try check(sqlite3_open(root.appendingPathComponent("library.sqlite").path, &handle))
        guard ["0","1"].contains(try scalar("PRAGMA user_version") ?? "") else { throw CocoaError(.fileReadUnsupportedScheme) }
        try execute(source("catalog"))
        try execute("CREATE TEMP TABLE incoming(doc TEXT NOT NULL)")
    }
    deinit { sqlite3_close(handle) }
    private func source(_ name: String) throws -> String {
        try String(contentsOf:sql.appendingPathComponent(name+".sql"),encoding:.utf8)
    }
    private func check(_ code:Int32) throws {
        if code != SQLITE_OK { throw NSError(domain:"LML.SQLite",code:Int(code)) }
    }
    private func execute(_ sql:String) throws {
        try check(sqlite3_exec(handle,sql,nil,nil,nil))
    }
    private func scalar(_ sql:String) throws -> String? {
        var stmt:OpaquePointer?
        try check(sqlite3_prepare_v2(handle,sql,-1,&stmt,nil))
        defer {sqlite3_finalize(stmt)}
        let result=sqlite3_step(stmt)
        if result == SQLITE_DONE {return nil}
        if result != SQLITE_ROW {try check(result)}
        guard let value=sqlite3_column_text(stmt,0) else {throw CocoaError(.fileReadCorruptFile)}
        return String(cString:value)
    }
    func load() throws -> [String:Any]? {
        guard let json=try scalar(source("read")) else {return nil}
        guard let db=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? [String:Any] else {throw CocoaError(.fileReadCorruptFile)}
        return db
    }
    // Whether SQLite finds the whole file in order.
    func sound() -> Bool {(try? scalar("PRAGMA quick_check")) == "ok"}
    // The library's file itself is damaged. Anything else, such as a full disk, may pass.
    static func damaged(_ error:Error) -> Bool {
        let e=error as NSError
        if e.domain=="LML.SQLite" {return [SQLITE_ERROR,SQLITE_CORRUPT,SQLITE_NOTADB].contains(Int32(e.code))}
        let code=(error as? CocoaError)?.code
        return code == .fileReadCorruptFile || code == .propertyListReadCorrupt
    }
    // A library in the place of one that cannot be read. The old file is kept in Damaged, and is put
    // back when the new one fails.
    static func renew(_ root:URL,_ db:[String:Any]) throws -> Catalog {
        let files=FileManager.default, kept=root.appendingPathComponent("Damaged/"+UUID().uuidString)
        let names=["library.sqlite","library.sqlite-wal","library.sqlite-shm","library.sqlite-journal"]
        var moved=[String](), cleared=false
        do {
            try files.createDirectory(at:kept,withIntermediateDirectories:true)
            for name in names where files.fileExists(atPath:root.appendingPathComponent(name).path) {
                try files.moveItem(at:root.appendingPathComponent(name),to:kept.appendingPathComponent(name))
                moved.append(name)
            }
            cleared=true
            let made=try Catalog(root)
            try made.save(db)
            if moved.isEmpty {try? files.removeItem(at:kept)}
            return made
        } catch {
            if cleared {for name in names {try? files.removeItem(at:root.appendingPathComponent(name))}}
            for name in moved {try? files.moveItem(at:kept.appendingPathComponent(name),to:root.appendingPathComponent(name))}
            if (try? files.contentsOfDirectory(atPath:kept.path))?.isEmpty == true {try? files.removeItem(at:kept)}
            throw error
        }
    }
    // Refuses references SQLite would reject and stamps the revision like the other platforms.
    // repair drops only references to songs that no longer exist (old library.json files).
    static func checked(_ db:[String:Any], repair:Bool) throws -> [String:Any] {
        let ids=Set(((db["tracks"] as? [[String:Any]]) ?? []).compactMap{$0["id"] as? String})
        var broken=false
        func keep(_ id:Any?) -> Bool {
            if let id=id as? String, ids.contains(id) {return true}
            broken=true
            return false
        }
        var next=db
        next["singles"]=((db["singles"] as? [Any]) ?? []).filter{keep($0)}
        next["albums"]=((db["albums"] as? [[String:Any]]) ?? []).map{album -> [String:Any] in
            var album=album
            album["entries"]=((album["entries"] as? [[String:Any]]) ?? []).filter{keep($0["trackId"])}
            return album
        }
        next["playlists"]=((db["playlists"] as? [[String:Any]]) ?? []).map{list -> [String:Any] in
            var list=list
            list["trackIds"]=((list["trackIds"] as? [Any]) ?? []).filter{keep($0)}
            return list
        }
        if broken && !repair {
            throw NSError(domain:"LML.Library",code:1,userInfo:[NSLocalizedDescriptionKey:"曲庫資料不一致，未儲存"])
        }
        let previous=(db["modified"] as? NSNumber)?.int64Value ?? 0
        next["modified"]=max(Int64(Date().timeIntervalSince1970*1000),previous+1)
        return next
    }
    func save(_ db:[String:Any]) throws {
        let input=try JSONSerialization.data(withJSONObject:db)
        try execute("BEGIN IMMEDIATE")
        do {
            var stmt:OpaquePointer?
            try check(sqlite3_prepare_v2(handle,"INSERT INTO incoming VALUES(?)",-1,&stmt,nil))
            defer {sqlite3_finalize(stmt)}
            try input.withUnsafeBytes { (buf:UnsafeRawBufferPointer) in
                try check(sqlite3_bind_text(stmt,1,buf.bindMemory(to:CChar.self).baseAddress,Int32(buf.count),unsafeBitCast(-1,to:sqlite3_destructor_type.self)))
            }
            guard sqlite3_step(stmt)==SQLITE_DONE else {throw CocoaError(.fileWriteUnknown)}
            try execute(source("write"))
            guard try load() != nil else {throw CocoaError(.fileReadCorruptFile)}
            try execute("COMMIT")
        } catch {try? execute("ROLLBACK");throw error}
    }
}
