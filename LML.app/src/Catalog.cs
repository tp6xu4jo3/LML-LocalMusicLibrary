using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;

partial class Player
{
    sealed class Catalog : IDisposable
    {
        const string Lib = "winsqlite3.dll";
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl, CharSet=CharSet.Unicode, ExactSpelling=true)]
        static extern int sqlite3_open16(string file, out IntPtr db);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl)]
        static extern int sqlite3_close(IntPtr db);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl)]
        static extern int sqlite3_exec(IntPtr db, byte[] sql, IntPtr callback, IntPtr arg, IntPtr error);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl)]
        static extern IntPtr sqlite3_errmsg16(IntPtr db);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern int sqlite3_prepare16_v2(IntPtr db, string sql, int n, out IntPtr stmt, IntPtr tail);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl,CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern int sqlite3_bind_text16(IntPtr stmt,int index,string text,int length,IntPtr destroy);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl)]
        static extern int sqlite3_step(IntPtr stmt);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl)]
        static extern IntPtr sqlite3_column_text16(IntPtr stmt,int index);
        [DllImport(Lib, CallingConvention=CallingConvention.Cdecl)]
        static extern int sqlite3_finalize(IntPtr stmt);
        IntPtr handle;
        static string Sql(string name)
        {
            using(var reader=new StreamReader(typeof(Catalog).Assembly.GetManifestResourceStream(name+".sql")))
                return reader.ReadToEnd();
        }
        public Catalog() : this(Path.Combine(Music,"library.sqlite")) {}
        public Catalog(string path)
        {
            try {
                if(File.Exists(path) && (File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("資料庫路徑無效");
                Check(sqlite3_open16(path,out handle));
                Exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;");
                var version=Query("PRAGMA user_version",null);
                if(version=="0") Exec(Sql("catalog"));
                else if(version!="1") throw new IOException("請更新 LML 以讀取曲庫");
                Exec("CREATE TEMP TABLE incoming(doc TEXT NOT NULL)");
            } catch { Dispose(); throw; }
        }
        public void Dispose()
        {
            if(handle!=IntPtr.Zero) sqlite3_close(handle);
            handle=IntPtr.Zero;
        }
        void Check(int rc)
        {
            if(rc!=0) throw new IOException("SQLite "+rc+" "+Marshal.PtrToStringUni(sqlite3_errmsg16(handle)));
        }
        void Exec(string sql)
        {
            Check(sqlite3_exec(handle,Encoding.UTF8.GetBytes(sql+"\0"),IntPtr.Zero,IntPtr.Zero,IntPtr.Zero));
        }
        string Query(string sql,string value)
        {
            IntPtr stmt;
            Check(sqlite3_prepare16_v2(handle,sql,-1,out stmt,IntPtr.Zero));
            try {
                if(value!=null) Check(sqlite3_bind_text16(stmt,1,value,value.Length*2,new IntPtr(-1)));
                int rc=sqlite3_step(stmt);
                if(rc==100)return Marshal.PtrToStringUni(sqlite3_column_text16(stmt,0));
                if(rc!=101) Check(rc);
                return null;
            } finally {sqlite3_finalize(stmt);}
        }
        // A whole copy of the catalogue as it stands between two writes.
        public void CopyTo(string path)
        {
            Exec("VACUUM INTO '"+path.Replace("'","''")+"'");
        }
        public bool Sound()
        {
            return Query("PRAGMA quick_check",null)=="ok";
        }
        public Library Read()
        {
            var raw=Query(Sql("read"),null);
            if(raw==null)return null;
            var result=Json.Deserialize<Library>(raw);
            Validate(result);
            return result;
        }
        public void Write(Library library,bool migrating)
        {
            Exec("BEGIN IMMEDIATE");
            try {
                if(migrating && Query("SELECT 1 FROM meta WHERE k='header'",null)!=null)
                    throw new IOException("曲庫已由其他視窗完成遷移，請重新載入");
                Query("INSERT INTO incoming VALUES(?)",Json.Serialize(library));
                Exec(Sql("write"));
                if(migrating && (Fingerprint(Read())!=Fingerprint(library) || Query("PRAGMA quick_check",null)!="ok"))
                    throw new IOException("曲庫遷移驗證失敗");
                Exec("COMMIT");
            } catch {
                // SQLite may already have rolled back (disk full, I/O); keep the original error.
                try {Exec("ROLLBACK");} catch {}
                throw;
            }
        }
    }
}
