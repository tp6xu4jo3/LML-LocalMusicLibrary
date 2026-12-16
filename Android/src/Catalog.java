package local.lml.player;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import java.io.*;
import java.util.*;
import org.json.*;

// SAF exposes a versioned snapshot to the PC. Only the app opens its SQLite file.
final class Catalog {
  final Context context;
  final String name;
  static final String[] groups = {"tracks","albums","playlists"};

  Catalog(Context ctx, String tree) throws Exception {
    context = ctx.getApplicationContext();
    name = Library.hash(tree.getBytes("UTF-8")) + ".sqlite";
  }

  SQLiteDatabase open() throws Exception {
    SQLiteDatabase db = context.openOrCreateDatabase(name, Context.MODE_PRIVATE, null);
    try {
      db.setForeignKeyConstraintsEnabled(true);
      if (db.getVersion() == 0) {
        try (Scanner input = new Scanner(context.getAssets().open("catalog.sql"), "UTF-8")) {
          input.useDelimiter(";");
          while (input.hasNext()) {
            String sql = input.next().trim();
            if (!sql.isEmpty()) db.execSQL(sql);
          }
        }
      }
      if (db.getVersion() != 1) throw new IOException("曲庫版本不符");
      return db;
    } catch(Exception e) {db.close(); throw e;}
  }

  String text(JSONObject o, String key) {
    return o.isNull(key) ? null : o.optString(key);
  }

  void store(JSONObject root, String pc, String edit) throws Exception {
    JSONObject lib = root.getJSONObject("library");
    try (SQLiteDatabase db = open()) {
      db.beginTransaction();
      try {
        for (String table : new String[]{"members","entries","singles","files","tracks","albums","playlists","artists","meta"})
          db.delete(table,null,null);
        db.execSQL("INSERT INTO meta VALUES('state',?)",new Object[]{new JSONArray().put(pc).put(edit).toString()});
        db.execSQL("INSERT INTO meta VALUES('modified',?)",new Object[]{lib.optLong("modified")});
        JSONObject covers = lib.getJSONObject("artistCovers");
        for (Iterator<String> it=covers.keys();it.hasNext();) {
          String key=it.next();
          db.execSQL("INSERT INTO artists VALUES(?,?)",new Object[]{key,text(covers,key)});
        }
        for (String kind : groups) {
          JSONArray items=lib.getJSONArray(kind);
          for (int i=0;i<items.length();i++) {
            JSONObject item=items.getJSONObject(i);
            String id=item.getString("id"), title=text(item,"title"), artist=text(item,"artist");
            JSONObject extra=new JSONObject(item.toString());
            for(String key : new String[]{"id","title","entries","trackIds"})extra.remove(key);
            if (kind.equals("playlists")) {
              db.execSQL("INSERT INTO playlists VALUES(?,?,?,?)",new Object[]{id,i,title,extra.toString()});
              JSONArray list=item.getJSONArray("trackIds");
              for(int n=0;n<list.length();n++)
                db.execSQL("INSERT INTO members VALUES(?,?,?)",new Object[]{id,n,list.getString(n)});
            } else {
              extra.remove("artist");
              if(artist!=null)db.execSQL("INSERT OR IGNORE INTO artists(name) VALUES(?)",new Object[]{artist});
              db.execSQL("INSERT INTO "+kind+" VALUES(?,?,?,?,?)",new Object[]{id,i,title,artist,extra.toString()});
              if(kind.equals("albums")) {
                JSONArray entries=item.getJSONArray("entries");
                for(int n=0;n<entries.length();n++){
                  JSONObject e=entries.getJSONObject(n);
                  db.execSQL("INSERT INTO entries VALUES(?,?,?,?)",new Object[]{id,n,e.getString("trackId"),e.optInt("number",n+1)});
                }
              } else {
                db.execSQL("INSERT INTO files VALUES(?,?)",new Object[]{id,root.getJSONObject("files").getString(id)});
              }
            }
          }
        }
        JSONArray singles=lib.getJSONArray("singles");
        for(int n=0;n<singles.length();n++)db.execSQL("INSERT INTO singles VALUES(?,?)",new Object[]{n,singles.getString(n)});
        db.setTransactionSuccessful();
      } finally {db.endTransaction();}
    }
  }

  JSONObject load(String pc, String edit) throws Exception {
    try(SQLiteDatabase db=open()) {
      String state=new JSONArray().put(pc).put(edit).toString();
      try(Cursor c=db.rawQuery("SELECT v FROM meta WHERE k='state'",null)){
        if(!c.moveToFirst() || !state.equals(c.getString(0))) return null;
      }
      JSONObject files=new JSONObject(), covers=new JSONObject(), lib=new JSONObject();
      JSONArray singles=new JSONArray();
      try(SQLiteStatement stamp=db.compileStatement("SELECT v FROM meta WHERE k='modified'")){
        lib.put("modified",stamp.simpleQueryForLong());
      }
      lib.put("version",1).put("artistCovers",covers).put("singles",singles);
      try(Cursor c=db.rawQuery("SELECT track,path FROM files",null)){
        while(c.moveToNext())files.put(c.getString(0),c.getString(1));
      }
      try(Cursor c=db.rawQuery("SELECT name,cover FROM artists WHERE cover IS NOT NULL",null)){
        while(c.moveToNext())covers.put(c.getString(0),c.getString(1));
      }
      try(Cursor c=db.rawQuery("SELECT track FROM singles ORDER BY pos",null)){
        while(c.moveToNext())singles.put(c.getString(0));
      }
      Map<String,JSONArray> albums=new HashMap<>(), lists=new HashMap<>();
      for(String kind:groups){
        JSONArray items=new JSONArray();
        lib.put(kind,items);
        try(Cursor c=db.rawQuery("SELECT * FROM "+kind+" ORDER BY pos",null)){
          while(c.moveToNext()){
            JSONObject item=new JSONObject(c.getString(c.getColumnIndexOrThrow("payload")));
            String id=c.getString(0);
            item.put("id",id).put("title",c.getString(2));
            if(!kind.equals("playlists"))item.put("artist",c.getString(3));
            if(kind.equals("albums")){JSONArray a=new JSONArray();albums.put(id,a);item.put("entries",a);}
            if(kind.equals("playlists")){JSONArray a=new JSONArray();lists.put(id,a);item.put("trackIds",a);}
            items.put(item);
          }
        }
      }
      try(Cursor c=db.rawQuery("SELECT album,track,number FROM entries ORDER BY album,pos",null)){
        while(c.moveToNext())albums.get(c.getString(0)).put(new JSONObject().put("trackId",c.getString(1)).put("number",c.getInt(2)));
      }
      try(Cursor c=db.rawQuery("SELECT list,track FROM members ORDER BY list,pos",null)){
        while(c.moveToNext())lists.get(c.getString(0)).put(c.getString(1));
      }
      return new JSONObject().put("library",lib).put("files",files);
    }
  }
}
