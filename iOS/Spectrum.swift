import AVFoundation
import Foundation

// A foreground-only decoder follows the player's clock, as on Android, so playback stays on
// AVAudioPlayer. Frames match the desktop AnalyserNode: "rate:" + base64 of 1024 bands.
final class Spectrum {
    let url: URL
    private let lock = NSLock()
    private let deliver: (String) -> Void
    private var zero: TimeInterval
    private var closed = false, scheduled = false, latest = ""

    init(url: URL, position: TimeInterval, deliver: @escaping (String) -> Void) {
        self.url = url
        self.deliver = deliver
        zero = ProcessInfo.processInfo.systemUptime - position
        let worker = Thread { self.run() }
        worker.name = "LML spectrum"
        worker.qualityOfService = .userInteractive
        worker.start()
    }

    var position: TimeInterval {
        lock.lock(); defer { lock.unlock() }
        return ProcessInfo.processInfo.systemUptime - zero
    }
    func sync(_ position: TimeInterval) {
        lock.lock(); defer { lock.unlock() }
        zero = ProcessInfo.processInfo.systemUptime - position
    }
    func close() {
        lock.lock(); defer { lock.unlock() }
        closed = true
    }
    private var isClosed: Bool {
        lock.lock(); defer { lock.unlock() }
        return closed
    }

    private func run() {
        guard let file = try? AVAudioFile(forReading: url) else { return }
        let format = file.processingFormat, rate = format.sampleRate, channels = Int(format.channelCount)
        guard rate > 0, channels > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4096) else { return }
        let start = position - 0.115
        if start > 0 { file.framePosition = min(file.length, AVAudioFramePosition(start * rate)) }
        let hop = max(1, Int(rate) / 60), label = String(Int(rate.rounded())) + ":"
        var fft = Transform()
        while !isClosed {
            let first = file.framePosition
            guard (try? file.read(into: buffer)) != nil, buffer.frameLength > 0, let data = buffer.floatChannelData else { return }
            for i in 0..<Int(buffer.frameLength) {
                var sum: Float = 0
                for c in 0..<channels { sum += data[c][i] }
                fft.append(Double(sum) / Double(channels))
                if fft.count % hop != 0 { continue }
                let delay = Double(first + AVAudioFramePosition(i)) / rate - position
                if delay < -0.035 { continue }
                if delay > 0 { Thread.sleep(forTimeInterval: delay) }
                if isClosed { return }
                publish(label + fft.compute().base64EncodedString())
            }
        }
    }

    // Hand only the newest frame to the main thread; older ones are dropped if it is busy.
    private func publish(_ frame: String) {
        lock.lock()
        latest = frame
        let schedule = !scheduled
        scheduled = true
        lock.unlock()
        guard schedule else { return }
        DispatchQueue.main.async {
            self.lock.lock()
            let frame = self.closed ? "" : self.latest
            self.scheduled = false
            self.lock.unlock()
            if !frame.isEmpty { self.deliver(frame) }
        }
    }
}

// Same transform as Android's Transform.java: 2048 mono samples, Blackman window, linear FFT.
private struct Transform {
    static let n = 2048
    private static let window = (0..<n).map { i -> Double in
        let a = 2 * Double.pi * Double(i) / Double(n)
        return 0.42 - 0.5 * cos(a) + 0.08 * cos(2 * a)
    }
    private static let cosine = (0..<n).map { cos(2 * Double.pi * Double($0) / Double(n)) }
    private static let sine = (0..<n).map { -sin(2 * Double.pi * Double($0) / Double(n)) }
    private static let reversed = (0..<n).map { i -> Int in
        var r = 0, v = i
        for _ in 0..<11 { r = (r << 1) | (v & 1); v >>= 1 }
        return r
    }
    private var ring = [Double](repeating: 0, count: n), re = [Double](repeating: 0, count: n), im = [Double](repeating: 0, count: n)
    private(set) var count = 0

    mutating func append(_ sample: Double) {
        ring[count & (Transform.n - 1)] = sample
        count += 1
    }

    mutating func compute() -> Data {
        let n = Transform.n
        for i in 0..<n {
            re[Transform.reversed[i]] = ring[(count + i) & (n - 1)] * Transform.window[i]
            im[i] = 0
        }
        var half = 1
        while half < n {
            let stride = n / (half * 2)
            for start in Swift.stride(from: 0, to: n, by: 2 * half) {
                for j in 0..<half {
                    let a = start + j, b = a + half, k = j * stride
                    let r = Transform.cosine[k] * re[b] - Transform.sine[k] * im[b]
                    let s = Transform.cosine[k] * im[b] + Transform.sine[k] * re[b]
                    re[b] = re[a] - r
                    im[b] = im[a] - s
                    re[a] += r
                    im[a] += s
                }
            }
            half *= 2
        }
        var bands = [UInt8](repeating: 0, count: n / 2)
        for i in 0..<bands.count {
            let db = 10 * log10((re[i] * re[i] + im[i] * im[i]) / Double(n * n) + 1e-14)
            bands[i] = UInt8(max(0, min(255, (256 + 2 * db).rounded())))
        }
        return Data(bands)
    }
}
