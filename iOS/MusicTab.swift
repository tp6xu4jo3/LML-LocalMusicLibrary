import UIKit
import UIKit.UIGestureRecognizerSubclass
import WebKit

// Holds LML's page and, below it, the music sites. Touches below the header go through to the site.
final class Pane: UIView {
    weak var tab: MusicTab?
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if let tab = tab, tab.takesTouch(point), let site = tab.shown?.view {
            return site.hitTest(convert(point, to: site), with: event)
        }
        return super.hitTest(point, with: event)
    }
}

// Tells when a finger leaves LML's page. It takes no touch and stands in no other gesture's way.
final class Lifted: UIGestureRecognizer {
    var then: (() -> Void)?
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { leave() }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { leave() }
    override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
    private func leave() {
        then?()
        state = .failed
    }
}

// The music sites. Each is a web view that slides in below LML's header and shows the site as it
// is: LML does not read its songs and does not control it, and the site gets no message handler and
// no access to the library. The sites lie under LML's own page, which turns transparent, so LML's
// windows open over them. One player is heard at a time, LML's own or a site's, whichever started
// last, and the sites stop when LML is left. Android does the same (MusicTab.java).
@MainActor
final class MusicTab: NSObject, WKNavigationDelegate, WKUIDelegate {
    final class Site {
        let id: String, url: URL
        var view: WKWebView?
        var place: NSLayoutConstraint?
        // Until ready LML's page shows a spinner in its place.
        var ready = false, failed = false, heard = false
        var loads = 0
        init(_ id: String, _ url: URL) {
            self.id = id
            self.url = url
        }
    }
    // True when all that plays on the page is silent, like a moving picture. A player that the site
    // keeps out of its page is not seen here and counts as heard.
    private static let silent =
        "(function(){var on=[].filter.call(document.querySelectorAll('video,audio'),function(m){return !m.paused&&!m.ended});" +
        "return on.length>0&&on.every(function(m){return m.muted||m.volume===0})})()"
    // StreetVoice signs in on its desktop page only, which fits itself to the phone.
    private static let desktop =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15"

    private let pane: Pane, page: WKWebView
    private let playing: () -> Bool
    // A site has started to play.
    private let started: () -> Void
    private var sites = [String: Site]()
    private(set) var shown: Site?
    // The site that started last.
    private weak var last: Site?
    private var open = false, covered = false, front = true, asking = false
    private var questions = 0
    // Header height in points, as the page measured it.
    private var top: CGFloat = 0
    // The short list of sites below the button: its touches stay with LML.
    private var hole = CGRect.null
    private var ticks = 0
    private var asked = Set<String>()

    init(pane: Pane, page: WKWebView, playing: @escaping () -> Bool, started: @escaping () -> Void) {
        self.pane = pane
        self.page = page
        self.playing = playing
        self.started = started
        super.init()
        pane.tab = self
        let lifted = Lifted()
        lifted.cancelsTouchesInView = false
        lifted.delaysTouchesEnded = false
        // A moment later, so that the page has been sent the touch itself first.
        lifted.then = { [weak self] in DispatchQueue.main.async { [weak self] in self?.touched() } }
        page.addGestureRecognizer(lifted)
    }
    private func tell(_ function: String, _ args: [Any], then: (() -> Void)? = nil) {
        guard let data = try? JSONSerialization.data(withJSONObject: args) else { return }
        page.evaluateJavaScript(function + "(..." + String(decoding: data, as: UTF8.self) + ")") { _, _ in then?() }
    }

    // ---- Addresses.
    // "music.example.com" and "www.example.com" are both example.com's.
    private static func domain(_ host: String) -> String {
        let parts = host.split(separator: ".").map(String.init), n = parts.count
        guard n > 2 else { return host }
        let two = parts[n - 1].count == 2 && ["com", "co", "net", "org", "gov", "edu", "ac", "ne", "or", "idv"].contains(parts[n - 2])
        return parts.suffix(two ? 3 : 2).joined(separator: ".")
    }
    // The site itself, and where people sign in to it.
    private static func own(_ site: Site, _ host: String?) -> Bool {
        guard let host = host?.lowercased(), let home = site.url.host?.lowercased() else { return false }
        func fits(_ pattern: String) -> Bool { host.range(of: "^(" + pattern + ")$", options: .regularExpression) != nil }
        return domain(host) == domain(home)
            || home == "music.youtube.com" && fits("(.+[.])?(youtube|google)[.]com")
            || fits("accounts[.]google[.][a-z.]+|accounts[.]youtube[.]com|(www|m)[.]facebook[.]com|appleid[.]apple[.]com|access[.]line[.]me")
    }

    // ---- The tab.
    func takesTouch(_ point: CGPoint) -> Bool {
        open && shown?.ready == true && !covered && !asking && point.y >= top && pane.bounds.contains(point) && !hole.contains(point)
    }
    // A finger left LML's page and may have opened a window there. The page can take a moment to say so;
    // until it has caught up the next touch is not given to the site.
    private func touched() {
        guard open else { return }
        questions += 1
        asking = true
        let question = questions
        page.evaluateJavaScript("0") { [weak self] _, _ in self?.answered(question) }
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            self?.answered(question)
        }
    }
    private func answered(_ question: Int) {
        if question == questions { asking = false }
    }
    // An LML window is open over the site, or closed again.
    func cover(_ on: Bool) {
        covered = on
        guard on else { return }
        // The short list, if there was one, has made way for the window.
        hole = .null
        shown?.view?.endEditing(true)
    }
    func keep(_ left: CGFloat, _ top: CGFloat, _ right: CGFloat, _ bottom: CGFloat) {
        hole = right > left && bottom > top ? CGRect(x: left, y: top, width: right - left, height: bottom - top) : .null
    }
    func show(_ id: String, _ address: String, _ height: CGFloat) {
        guard !id.isEmpty, let url = URL(string: address), url.scheme?.lowercased() == "https", url.host != nil else {
            tell("toast", ["網站網址需以 https:// 開頭"])
            return
        }
        top = max(0, height)
        if let kept = sites[id], kept.url != url { forget(id) }
        let old = open ? shown : nil, site = sites[id] ?? Site(id, url)
        sites[id] = site
        let change = old !== site
        open = true
        shown = site
        if site.view == nil { create(site) } else if site.failed { load(site) }
        for each in sites.values { each.place?.constant = top }
        guard change, let view = site.view else { return }
        old?.view?.endEditing(true)
        if view.isHidden {
            pane.layoutIfNeeded()
            view.transform = CGAffineTransform(translationX: pane.bounds.width, y: 0)
            view.isHidden = false
        }
        tell("musicReady", [site.ready])
        // Both halves start together, once the page has the news.
        tell("musicShown", [true, id]) { [weak self] in self?.settle() }
    }
    func hide() {
        guard open else { return }
        open = false
        hole = .null
        shown?.view?.endEditing(true)
        tell("musicShown", [false]) { [weak self] in self?.settle() }
    }
    // The chosen site slides in and every other one that is in place slides out. Goes by what is
    // wanted now, so a site that was passed over by a quick second choice is not left on the screen.
    private func settle() {
        let width = pane.bounds.width
        for site in sites.values {
            guard let view = site.view, !view.isHidden else { continue }
            let x = view.transform.tx
            if open && site === shown {
                if x != 0 { slide(site, 0) }
            } else if x == 0 {
                slide(site, open ? -width : width)
            } else {
                slide(site, x)
            }
        }
    }
    private func slide(_ site: Site, _ x: CGFloat) {
        guard let view = site.view else { return }
        let move = UIViewPropertyAnimator(duration: 0.34, controlPoint1: CGPoint(x: 0.33, y: 1),
                                          controlPoint2: CGPoint(x: 0.68, y: 1)) {
            view.transform = CGAffineTransform(translationX: x, y: 0)
        }
        // Hidden, not closed: the page stays as it was.
        move.addCompletion { [weak self] _ in
            guard let self = self else { return }
            if !self.open || self.shown !== site { view.isHidden = true }
        }
        move.startAnimation()
    }
    func back() {
        guard open else { return }
        if let view = shown?.view, view.canGoBack { view.goBack() } else { hide() }
    }

    // ---- Pages.
    private func load(_ site: Site) {
        site.loads += 1
        site.failed = false
        setReady(site, false)
        site.view?.load(URLRequest(url: site.url))
        // A page that never says it is done is shown as it stands.
        let load = site.loads
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 15_000_000_000)
            guard let self = self, site.view != nil, load == site.loads, !site.ready, !site.failed else { return }
            self.setReady(site, true)
        }
    }
    private func setReady(_ site: Site, _ on: Bool) {
        site.ready = on
        if site === shown { tell("musicReady", [on]) }
    }
    private func create(_ site: Site) {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let made = WKWebView(frame: .zero, configuration: config)
        if let host = site.url.host?.lowercased(), MusicTab.domain(host) == "streetvoice.com" { made.customUserAgent = MusicTab.desktop }
        made.backgroundColor = UIColor(white: 3 / 255, alpha: 1)
        made.isHidden = true
        made.navigationDelegate = self
        made.uiDelegate = self
        // A swipe from the edge goes back to the last page of the site.
        made.allowsBackForwardNavigationGestures = true
        made.translatesAutoresizingMaskIntoConstraints = false
        pane.insertSubview(made, at: 0)
        let below = made.topAnchor.constraint(equalTo: pane.topAnchor, constant: top)
        NSLayoutConstraint.activate([below, made.bottomAnchor.constraint(equalTo: pane.bottomAnchor),
                                     made.leftAnchor.constraint(equalTo: pane.leftAnchor),
                                     made.rightAnchor.constraint(equalTo: pane.rightAnchor)])
        site.place = below
        site.view = made
        // LML's page lets the site show through; the pane behind has the same colour.
        page.isOpaque = false
        page.backgroundColor = .clear
        page.scrollView.backgroundColor = .clear
        load(site)
    }
    func forget(_ id: String) {
        if let site = sites.removeValue(forKey: id) { drop(site) }
    }
    // The site's process ended, or it is no longer wanted: the next visit loads it afresh.
    private func drop(_ site: Site) {
        let old = site.view
        site.view = nil
        site.place = nil
        site.loads += 1
        site.heard = false
        site.failed = false
        setReady(site, false)
        if site === shown {
            shown = nil
            hole = .null
            if open {
                open = false
                tell("musicShown", [false]) { [weak self] in self?.settle() }
            }
        }
        old?.navigationDelegate = nil
        old?.uiDelegate = nil
        old?.removeFromSuperview()
    }
    // LML's own page starts over.
    func dropAll() {
        for site in sites.values { drop(site) }
        sites.removeAll()
        covered = false
    }

    // ---- Sound.
    // LML's own player starts: the sites stop, and may start again when asked to.
    func quiet() {
        for site in sites.values { site.view?.pauseAllMediaPlayback(completionHandler: nil) }
    }
    // LML is in front, or left. While it is left, the sites are stopped and cannot start. They are
    // paused first, so that none goes on by itself when LML is back.
    func visible(_ on: Bool) {
        front = on
        for site in sites.values {
            site.heard = false
            hold(site)
        }
    }
    private func hold(_ site: Site) {
        if !front { site.view?.pauseAllMediaPlayback(completionHandler: nil) }
        site.view?.setAllMediaPlaybackSuspended(!front, completionHandler: nil)
    }
    // Called on every tick while LML is in front.
    func watch() {
        ticks += 1
        guard front, ticks % 3 == 0 else { return }
        for site in sites.values { listen(site) }
    }
    private func listen(_ site: Site) {
        guard let view = site.view else { return }
        view.requestMediaPlaybackState { [weak self] state in
            guard let self = self, view === site.view else { return }
            guard state == .playing else {
                site.heard = false
                return
            }
            view.evaluateJavaScript(MusicTab.silent) { [weak self] value, _ in
                guard let self = self, self.front, view === site.view else { return }
                self.heard(site, value as? Bool != true)
            }
        }
    }
    // The one that started last goes on, the others stop.
    private func heard(_ site: Site, _ now: Bool) {
        let new = now && !site.heard
        site.heard = now
        if new {
            last = site
            for other in sites.values where other !== site { other.view?.pauseAllMediaPlayback(completionHandler: nil) }
            started()
        } else if now && (playing() || last !== site) {
            site.view?.pauseAllMediaPlayback(completionHandler: nil)
        }
    }

    // ---- The sites' icons. LML's page may not load anything from the network, so they are handed over.
    func icons(_ hosts: [String], _ fetch: Bool) {
        for host in hosts.prefix(40) where SitePictures.valid(host) {
            let kept = SitePictures.kept(host)
            if let kept = kept { tellIcon(host, kept) }
            let have = SitePictures.width(kept)
            // Each site is asked once.
            guard fetch, have < 96, asked.insert(host).inserted else { continue }
            Task { [weak self] in
                do {
                    if let found = try await SitePictures.find(host, have) { self?.tellIcon(host, found) }
                } catch {
                    // Without a network it is asked again next time; the site's name is shown until then.
                    self?.asked.remove(host)
                }
            }
        }
    }
    private func tellIcon(_ host: String, _ png: Data) {
        tell("siteIconKept", [host, "data:image/png;base64," + png.base64EncodedString()])
    }

    // ---- What the web views ask.
    private func owner(of view: WKWebView) -> Site? {
        sites.values.first { $0.view === view }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let site = owner(of: webView), let link = action.request.url, let scheme = link.scheme?.lowercased() else { return .cancel }
        // Frames inside the site may be empty or made by its scripts; no other apps, no plain http.
        if let frame = action.targetFrame, !frame.isMainFrame {
            return ["https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel
        }
        guard scheme == "https" else { return .cancel }
        // Links to other sites open in the usual browser.
        if action.targetFrame != nil, action.navigationType == .linkActivated, !MusicTab.own(site, link.host) {
            _ = await UIApplication.shared.open(link)
            return .cancel
        }
        return .allow
    }
    // The site may open a window only on a tap: its own pages stay in the tab.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let site = owner(of: webView), let link = action.request.url, link.scheme?.lowercased() == "https" else { return nil }
        if MusicTab.own(site, link.host) { webView.load(action.request) } else { UIApplication.shared.open(link) }
        return nil
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let site = owner(of: webView) else { return }
        if !front { hold(site) }
        if !site.ready { setReady(site, true) }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        stopped(webView, error)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        stopped(webView, error)
    }
    private func stopped(_ webView: WKWebView, _ error: Error) {
        let e = error as NSError
        // A newer page took over, or a link was opened elsewhere.
        if (e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled) || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        guard let site = owner(of: webView) else { return }
        let seen = open && site === shown
        if seen { tell("toast", ["無法開啟網站，請檢查網路連線"]) }
        // Nothing to show yet: back to LML, and the next visit tries again.
        if !site.ready {
            site.failed = true
            if seen { hide() }
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if let site = owner(of: webView) { drop(site) }
    }
}
