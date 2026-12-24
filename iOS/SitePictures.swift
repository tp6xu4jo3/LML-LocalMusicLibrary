import UIKit
import ImageIO

// The music sites' own icons, kept in the app's files. LML's page may not load anything from the
// network, so the app fetches them for it, without cookies. Android does the same (SitePictures.java).
enum SitePictures {
    private static let session: URLSession = {
        let quiet = URLSessionConfiguration.ephemeral
        quiet.httpShouldSetCookies = false
        quiet.httpCookieAcceptPolicy = .never
        quiet.timeoutIntervalForRequest = 15
        quiet.httpAdditionalHeaders = ["User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"]
        return URLSession(configuration: quiet)
    }()

    static func valid(_ host: String) -> Bool {
        host.count < 200 && host.range(of: "^[a-z0-9-]+([.][a-z0-9-]+)+$", options: .regularExpression) != nil
    }
    private static func file(_ host: String) -> URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("icons").appendingPathComponent(host + ".png")
    }
    static func kept(_ host: String) -> Data? {
        try? Data(contentsOf: file(host))
    }
    static func width(_ data: Data?) -> Int {
        data.flatMap(picture)?.width ?? 0
    }
    // The largest picture in the file: an .ico holds several.
    private static func picture(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return (0..<CGImageSourceGetCount(source)).compactMap { CGImageSourceCreateImageAtIndex(source, $0, nil) }
            .max { $0.width < $1.width }
    }

    private static func get(_ url: URL, _ largest: Int) async throws -> (data: Data, type: String, from: URL) {
        guard url.scheme == "https" else { throw URLError(.unsupportedURL) }
        let (data, response) = try await session.data(from: url)
        guard let answer = response as? HTTPURLResponse, answer.statusCode == 200, data.count <= largest,
              let from = answer.url, from.scheme == "https" else { throw URLError(.badServerResponse) }
        return (data, answer.mimeType?.lowercased() ?? "", from)
    }
    private static func matches(_ pattern: String, _ text: String) -> [[String]] {
        guard let search = try? NSRegularExpression(pattern: pattern) else { return [] }
        return search.matches(in: text, range: NSRange(text.startIndex..., in: text)).map { found in
            (0..<found.numberOfRanges).map { i in Range(found.range(at: i), in: text).map { String(text[$0]) } ?? "" }
        }
    }
    private static func attribute(_ tag: String, _ name: String) -> String {
        let found = matches("\\b" + name + "=(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", tag).first ?? []
        return (found.dropFirst().first { !$0.isEmpty } ?? "").replacingOccurrences(of: "&amp;", with: "&")
    }

    // Round or square, each site's own picture as it made it. These two name only small ones, or one
    // on a black square, on their pages.
    private static func known(_ host: String) -> URL? {
        switch host {
        case "open.spotify.com": return URL(string: "https://storage.googleapis.com/pr-newsroom-wp/1/2023/05/Spotify_Primary_Logo_RGB_Green.png")
        case "streetvoice.com", "www.streetvoice.com": return URL(string: "https://akstatic.streetvoice.com/asset/images/sv-icon@2x.png")
        default: return nil
        }
    }
    // The largest picture a site offers: the icons its page names, and those of its installable app.
    private static func largest(_ host: String) async throws -> URL {
        guard let home = URL(string: "https://" + host + "/") else { throw URLError(.badURL) }
        var best = home.appendingPathComponent("favicon.ico"), width = 0
        func offer(_ from: URL, _ address: String, _ sizes: String) {
            let wide = matches("(\\d{1,5})x", sizes).first.flatMap { Int($0[1]) } ?? 1
            guard !address.isEmpty, wide > width, wide <= 512, let url = URL(string: address, relativeTo: from)?.absoluteURL else { return }
            best = url
            width = wide
        }
        var app = ""
        let html = String(decoding: try await get(home, 8_000_000).data, as: UTF8.self)
        for link in matches("<link[^>]+>", html).map({ $0[0] }) {
            let rel = attribute(link, "rel"), href = attribute(link, "href"), sizes = attribute(link, "sizes")
            if rel == "manifest" { app = href }
            else if rel.contains("icon") && !rel.contains("mask") && !href.contains(".svg") {
                offer(home, href, rel.contains("apple") && sizes.isEmpty ? "180x" : sizes)
            }
        }
        // Without the app's list the page's own icons are enough.
        if !app.isEmpty, let address = URL(string: app, relativeTo: home)?.absoluteURL, let listed = try? await get(address, 1_000_000),
           let manifest = (try? JSONSerialization.jsonObject(with: listed.data)) as? [String: Any],
           let icons = manifest["icons"] as? [[String: Any]] {
            for icon in icons where icon["purpose"] as? String != "maskable" {
                let src = icon["src"] as? String ?? ""
                if !src.contains(".svg") { offer(listed.from, src, icon["sizes"] as? String ?? "") }
            }
        }
        return best
    }

    // A better icon than the one here (have: its width), kept for the next time. Never cut or
    // recoloured, only made smaller as a whole.
    static func find(_ host: String, _ have: Int) async throws -> Data? {
        let from: URL
        if let chosen = known(host) { from = chosen } else { from = try await largest(host) }
        let answer = try await get(from, 500_000)
        guard answer.type.hasPrefix("image/"), !answer.type.contains("svg"),
              let image = picture(answer.data), image.width > have else { return nil }
        let scale = min(1, 256 / CGFloat(max(image.width, image.height)))
        let wide = max(1, Int((CGFloat(image.width) * scale).rounded())), high = max(1, Int((CGFloat(image.height) * scale).rounded()))
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let canvas = CGContext(data: nil, width: wide, height: high, bitsPerComponent: 8, bytesPerRow: 0, space: space,
                                     bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        canvas.interpolationQuality = .high
        canvas.draw(image, in: CGRect(x: 0, y: 0, width: wide, height: high))
        guard let small = canvas.makeImage(), let png = UIImage(cgImage: small).pngData() else { return nil }
        let target = file(host)
        try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try png.write(to: target, options: .atomic)
        return png
    }
}
