package local.lml.player;

import android.app.*;
import android.content.*;
import android.media.*;
import android.media.session.*;
import android.os.*;
import android.widget.Toast;
import java.util.*;
import org.json.*;

public class Playback extends Service {

  static Playback instance;
  MediaSession session;
  AudioManager audio;
  AudioFocusRequest focus;
  MediaPlayer player;
  Library lib;
  final PlayOrder order = new PlayOrder();
  final List<String> queue = order.queue;
  int index, repeat;
  boolean shuffle, ready, playing, resume, starting;

  String id() {
    return queue.isEmpty() ? null : queue.get(index);
  }

  int position() {
    return ready ? player.getCurrentPosition() : 0;
  }

  int duration() {
    return ready ? Math.max(1, player.getDuration()) : 1;
  }

  final BroadcastReceiver noisy = new BroadcastReceiver() {
    public void onReceive(Context c, Intent i) {
      pause();
    }
  };

  public IBinder onBind(Intent i) {
    return null;
  }

  public void onCreate() {
    instance = this;
    getSystemService(NotificationManager.class).createNotificationChannel(
      new NotificationChannel("player", "音樂播放", NotificationManager.IMPORTANCE_LOW)
    );
    audio = getSystemService(AudioManager.class);
    focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
      .setAudioAttributes(attributes())
      .setOnAudioFocusChangeListener(change -> {
        if (change == AudioManager.AUDIOFOCUS_GAIN) {
          if (resume) play();
        } else {
          // After a short loss (call, navigation prompt) stay a foreground service: Android 15
          // gives audio focus back only to apps in the foreground or running one.
          boolean was = playing, brief = change != AudioManager.AUDIOFOCUS_LOSS;
          pause(was && brief);
          resume = was && brief;
        }
      })
      .build();
    session = new MediaSession(this, "LML");
    session.setCallback(
      new MediaSession.Callback() {
        public void onPlay() {
          play();
        }

        public void onPause() {
          pause();
        }

        public void onSkipToNext() {
          step(1);
        }

        public void onSkipToPrevious() {
          step(-1);
        }

        public void onSeekTo(long pos) {
          seek((int) pos);
        }

        public void onStop() {
          pause();
          stopSelf();
        }
      }
    );
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(
      noisy,
      new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
      RECEIVER_NOT_EXPORTED
    );
    else registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
  }

  AudioAttributes attributes() {
    return new AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
      .build();
  }

  public int onStartCommand(Intent i, int flags, int start) {
    if (i == null) return START_NOT_STICKY;
    String a = i.getAction();
    if ("start".equals(a)) {
      shuffle = i.getBooleanExtra("shuffle", false);
      repeat = i.getIntExtra("repeat", 0);
      lib = Home.library;
      index = order.start(
        i.getStringArrayListExtra("queue"),
        i.getIntExtra("index", 0),
        shuffle,
        i.getStringArrayListExtra("order")
      );
      starting = true;
      load(i.getIntExtra("offset", 0), i.getBooleanExtra("paused", false));
    } else if (queue.isEmpty()) {
      getSystemService(NotificationManager.class).cancel(1);
      stopSelf();
    } else if ("toggle".equals(a)) toggle();
    else if ("next".equals(a)) step(1);
    else if ("prev".equals(a)) step(-1);
    return START_NOT_STICKY;
  }

  void load(int offset) {
    load(offset, false);
  }

  // Scales this player only; the phone's media volume stays as it is.
  void volume(float value) {
    if (player != null) player.setVolume(value, value);
  }

  void load(int offset, boolean paused) {
    if (player != null) player.release();
    ready = playing = resume = false;
    player = new MediaPlayer();
    volume(getSharedPreferences("local", 0).getFloat("volume", 1));
    session.setActive(true);
    update();
    try {
      player.setAudioAttributes(attributes());
      player.setDataSource(this, lib.song(id()));
      player.setOnPreparedListener(p -> {
        ready = true;
        if (offset > 0) p.seekTo(offset, MediaPlayer.SEEK_CLOSEST);
        if (!paused) play();
        else update();
      });
      player.setOnCompletionListener(p -> {
        if (repeat == 2) {
          p.seekTo(0);
          play();
        } else if (index + 1 == queue.size() && repeat == 0 && !order.extend(lib.playable(), id())) {
          pause();
          seek(0);
        } else step(1);
      });
      player.setOnErrorListener((p, w, e) -> {
        failed();
        return true;
      });
      player.prepareAsync();
    } catch (Exception e) {
      failed();
    }
  }

  void failed() {
    ready = playing = false;
    Toast.makeText(this, "音檔無法播放，請重新同步或確認格式", Toast.LENGTH_LONG).show();
    stopSelf();
  }

  void toggleShuffle() {
    if (queue.isEmpty()) return;
    shuffle = !shuffle;
    index = order.switchMode(id(), shuffle);
  }

  void playNext(String id) {
    if (queue.isEmpty() || id.equals(id()) || lib.song(id) == null) return;
    index = order.playNext(id, index);
  }

  void reorder(List<String> ids, int from, int to) {
    if (!queue.isEmpty()) index = order.reorder(ids, from, to, index);
  }

  void jump(String target) {
    int n = queue.indexOf(target);
    if (n < 0) return;
    index = n;
    load(0);
  }

  void step(int d) {
    if (queue.isEmpty()) return;

    index = Math.floorMod(index + d, queue.size());
    load(0);
  }

  void seek(int ms) {
    if (ready) {
      player.seekTo(ms, MediaPlayer.SEEK_CLOSEST);
      player.setOnSeekCompleteListener(mp -> {
        remember();
        update();
      });
      update();
    }
  }

  void toggle() {
    if (playing) pause();
    else play();
  }

  void play() {
    resume = false;
    if (!ready) return;
    if (MusicTab.live != null) MusicTab.live.quiet();
    // Become a foreground service before asking for focus. Taps on the notification, the lock
    // screen or a headset button are allowed to do this from the background.
    starting = true;
    update();
    if (audio.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
      player.start();
      playing = true;
      update();
    } else {
      Toast.makeText(this, "目前無法取得播放權限", Toast.LENGTH_SHORT).show();
      stopForeground(STOP_FOREGROUND_DETACH);
    }
  }

  void pause() {
    pause(false);
  }

  void pause(boolean stayForeground) {
    resume = false;
    if (!ready) return;
    if (playing) player.pause();
    playing = false;
    update();
    remember();
    if (!stayForeground) stopForeground(STOP_FOREGROUND_DETACH);
  }

  void remember() {
    if (ready) getSharedPreferences("local", 0)
      .edit()
      .putString("song", id())
      .putInt("offset", position())
      .apply();
  }

  Notification.Action button(String name, int icon, String text) {
    return new Notification.Action.Builder(
      icon,
      text,
      PendingIntent.getService(
        this,
        0,
        new Intent(this, Playback.class).setAction(name),
        PendingIntent.FLAG_IMMUTABLE
      )
    ).build();
  }

  void update() {
    String id = id();
    JSONObject t = lib == null || id == null ? null : lib.view.tracks.get(id);
    if (t == null && !starting) return;
    String title = t == null ? "" : t.optString("title"), artist = t == null ? "" : t.optString("artist");
    session.setMetadata(
      new MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_TITLE, title)
        .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
        .putLong(MediaMetadata.METADATA_KEY_DURATION, duration())
        .build()
    );
    int state = !ready
      ? PlaybackState.STATE_BUFFERING
      : playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
    session.setPlaybackState(
      new PlaybackState.Builder()
        .setState(state, position(), playing ? 1 : 0)
        .setActions(
          PlaybackState.ACTION_PLAY |
          PlaybackState.ACTION_PAUSE |
          PlaybackState.ACTION_SKIP_TO_NEXT |
          PlaybackState.ACTION_SKIP_TO_PREVIOUS |
          PlaybackState.ACTION_PLAY_PAUSE |
          PlaybackState.ACTION_SEEK_TO
        )
        .build()
    );
    Notification n = new Notification.Builder(this, "player")
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle(title)
      .setContentText(artist)
      .setContentIntent(
        PendingIntent.getActivity(this, 0, new Intent(this, Home.class), PendingIntent.FLAG_IMMUTABLE)
      )
      .setStyle(
        new Notification.MediaStyle()
          .setMediaSession(session.getSessionToken())
          .setShowActionsInCompactView(0, 1, 2)
      )
      .addAction(button("prev", android.R.drawable.ic_media_previous, "上一首"))
      .addAction(
        button(
          "toggle",
          playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
          playing ? "暫停" : "播放"
        )
      )
      .addAction(button("next", android.R.drawable.ic_media_next, "下一首"))
      .setOnlyAlertOnce(true)
      .build();
    if (playing || starting) try {
      startForeground(1, n);
      starting = false;
      return;
    } catch (IllegalStateException e) {
      starting = false;
    }
    getSystemService(NotificationManager.class).notify(1, n);
  }

  public void onDestroy() {
    remember();
    instance = null;
    unregisterReceiver(noisy);
    audio.abandonAudioFocusRequest(focus);
    session.release();
    if (player != null) player.release();
    super.onDestroy();
  }
}
