package local.lml.player;

import android.content.Context;
import android.media.*;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;
import java.nio.*;

// A foreground-only decoder follows the service clock without opening an audio input.
final class Spectrum implements Runnable {

  final Context context;
  final Uri uri;
  private volatile boolean closed;
  volatile String frame = "";
  private volatile long zero;
  private final Thread worker;

  Spectrum(Context context, Uri uri, int position) {
    this.context = context.getApplicationContext();
    this.uri = uri;
    sync(position);
    worker = new Thread(this, "LML spectrum");
    worker.start();
  }

  void sync(int position) {
    zero = SystemClock.elapsedRealtime() - position;
  }

  long position() {
    return SystemClock.elapsedRealtime() - zero;
  }

  void close() {
    closed = true;
    worker.interrupt();
    frame = "";
  }

  public void run() {
    MediaExtractor in = new MediaExtractor();
    MediaCodec decoder = null;
    try {
      in.setDataSource(context, uri, null);
      int index = 0;
      while (
        index < in.getTrackCount() &&
        !in.getTrackFormat(index).getString(MediaFormat.KEY_MIME).startsWith("audio/")
      ) index++;
      MediaFormat f = in.getTrackFormat(index);
      in.selectTrack(index);
      decoder = MediaCodec.createDecoderByType(f.getString(MediaFormat.KEY_MIME));
      decoder.configure(f, null, null, 0);
      decoder.start();
      int rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE), channels = f.getInteger(
        MediaFormat.KEY_CHANNEL_COUNT
      );
      int encoding = AudioFormat.ENCODING_PCM_16BIT;
      MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
      boolean eos = false;
      long start = position();
      if (start > 115) in.seekTo((start - 115) * 1000, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
      Transform fft = new Transform();
      while (!closed) {
        if (!eos) {
          int slot = decoder.dequeueInputBuffer(1500);
          if (slot >= 0) {
            ByteBuffer buf = decoder.getInputBuffer(slot);
            int size = in.readSampleData(buf, 0);
            eos = size < 0;
            decoder.queueInputBuffer(
              slot,
              0,
              Math.max(0, size),
              eos ? 0 : in.getSampleTime(),
              eos ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0
            );
            if (!eos) in.advance();
          }
        }
        int out = decoder.dequeueOutputBuffer(info, 2500);
        if (out == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          MediaFormat fmt = decoder.getOutputFormat();
          rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE);
          channels = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
          encoding = fmt.getInteger(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
        }
        if (out < 0) continue;
        if (info.size > 0) {
          ByteBuffer b = decoder.getOutputBuffer(out).order(ByteOrder.LITTLE_ENDIAN);
          b.position(info.offset);
          b.limit(info.offset + info.size);
          int width = encoding == AudioFormat.ENCODING_PCM_FLOAT ? 4 : 2;
          int samples = info.size / (channels * width);
          for (int i = 0; i < samples && !closed; i++) {
            double sum = 0;
            for (int c = 0; c < channels; c++) sum += width == 4 ? b.getFloat() : b.getShort() / 32768.0;
            fft.append(sum / channels);
            if (fft.count % Math.max(1, rate / 60) != 0) continue;
            long last = info.presentationTimeUs / 1000 + (i * 1000L) / rate;
            long delay = last - position();
            if (delay < -35) continue;
            if (delay > 0) Thread.sleep(delay);
            if (!closed) frame = rate + ":" + Base64.encodeToString(fft.compute(), Base64.NO_WRAP);
          }
        }
        decoder.releaseOutputBuffer(out, false);
        if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
      }
    } catch (InterruptedException ignored) {} catch (Exception e) {
      android.util.Log.w("LML", "Spectrum unavailable", e);
    } finally {
      frame = "";
      if (decoder != null) decoder.release();
      in.release();
    }
  }
}
