package local.lml.player;

import java.util.Arrays;

// Match the desktop AnalyserNode: 2048 mono samples, Blackman window, linear FFT.
final class Transform {

  static final int N = 2048;
  final double[] ring = new double[N], re = new double[N], im = new double[N], window = new double[N], cos =
    new double[N], sin = new double[N];
  final byte[] bands = new byte[N / 2];
  int count;

  Transform() {
    for (int i = 0; i < N; i++) {
      double a = (2 * Math.PI * i) / N;
      window[i] = .42 - .5 * Math.cos(a) + .08 * Math.cos(2 * a);
      cos[i] = Math.cos(a);
      sin[i] = -Math.sin(a);
    }
  }

  void reset() {
    count = 0;
    Arrays.fill(ring, 0);
  }

  void append(double sample) {
    ring[count++ & (N - 1)] = sample;
  }

  byte[] compute() {
    Arrays.fill(im, 0);
    for (int i = 0; i < N; i++) re[Integer.reverse(i) >>> 21] = ring[(count + i) & (N - 1)] * window[i];
    for (int half = 1; half < N; half *= 2) {
      int stride = N / (half * 2);
      for (int start = 0; start < N; start += 2 * half) for (int j = 0; j < half; j++) {
        int a = start + j, b = a + half, k = j * stride;
        double r = cos[k] * re[b] - sin[k] * im[b], s = cos[k] * im[b] + sin[k] * re[b];
        re[b] = re[a] - r;
        im[b] = im[a] - s;
        re[a] += r;
        im[a] += s;
      }
    }
    for (int i = 0; i < bands.length; i++) {
      double db = 10 * Math.log10((re[i] * re[i] + im[i] * im[i]) / (N * N) + 1e-14);
      bands[i] = (byte) Math.max(0, Math.min(255, Math.round(256 + 2 * db)));
    }
    return bands;
  }
}
