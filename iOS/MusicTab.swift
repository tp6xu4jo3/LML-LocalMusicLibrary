import UIKit
import WebKit

// Holds LML's page and, below it, the YouTube Music tab. Touches below the header go through to the site.
final class Pane: UIView {
    weak var tab: MusicTab?
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if let tab = tab, tab.takesTouch(point), let site = tab.view {
            return site.hitTest(convert(point, to: site), with: event)
        }
        return super.hitTest(point, with: event)
    }
}

// The YouTube Music tab: a second web view that slides in below LML's header. It is a plain web page
// to LML. It gets no message handler and no access to the library. It lies under LML's own page, which
// turns transparent, so LML's windows open over it. Android does the same (MusicTab.java).
@MainActor
final class MusicTab: NSObject, WKNavigationDelegate, WKUIDelegate {
    static let home = URL(string: "https://music.youtube.com/")!
    static let sounding =
        "[].some.call(document.querySelectorAll('video,audio'),function(m){return !m.paused&&!m.ended&&!m.muted})"
    static let pause = "document.querySelectorAll('video,audio').forEach(function(m){m.pause()});true"
    // The site draws its page by script long after it has loaded, so words on the page mean it is there.
    static let drawn = "location.protocol=='https:'&&!!document.body&&document.body.innerText.trim().length>80"

    private let pane: Pane, page: WKWebView
    private let message: (String) -> Void
    private let playing: () -> Bool
    // The site has started to play.
    private let started: () -> Void
    private(set) var view: WKWebView?
    private var place: NSLayoutConstraint?
    private var open = false, covered = false, failed = false, ready = false, heard = false
    // Header height in points, as the page measured it.
    private var top: CGFloat = 0
    private var ticks = 0, loads = 0

    init(pane: Pane, page: WKWebView, message: @escaping (String) -> Void,
         playing: @escaping () -> Bool, started: @escaping () -> Void) {
        self.pane = pane
        self.page = page
        self.message = message
        self.playing = playing
        self.started = started
        super.init()
        pane.tab = self
    }
    func takesTouch(_ point: CGPoint) -> Bool {
        open && ready && !covered && point.y >= top && pane.bounds.contains(point)
    }
    // An LML window is open over the site, or closed again.
    func cover(_ on: Bool) {
        covered = on
        if on { view?.endEditing(true) }
    }
    func show(_ on: Bool, _ height: CGFloat) {
        top = max(0, height)
        let change = on != open
        open = on
        if on && view == nil { create() }
        place?.constant = top
        guard change, let site = view else { return }
        if on && failed { load() }
        if !on { site.endEditing(true) }
        if on && site.isHidden {
            pane.layoutIfNeeded()
            site.transform = CGAffineTransform(translationX: pane.bounds.width, y: 0)
            site.isHidden = false
        }
        // Both halves start together, once the page has the news.
        page.evaluateJavaScript("musicReady(\(ready));musicShown(\(on))") { [weak self] _, _ in self?.slide(on) }
    }
    private func slide(_ on: Bool) {
        guard on == open, let site = view else { return }
        let move = UIViewPropertyAnimator(duration: 0.34, controlPoint1: CGPoint(x: 0.33, y: 1),
                                          controlPoint2: CGPoint(x: 0.68, y: 1)) {
            site.transform = on ? .identity : CGAffineTransform(translationX: self.pane.bounds.width, y: 0)
        }
        // Hidden, not closed: the page stays as it was.
        move.addCompletion { [weak self] _ in
            if self?.open == false { site.isHidden = true }
        }
        move.startAnimation()
    }
    // LML's page shows a spinner over the site until it is drawn.
    private func load() {
        guard let site = view else { return }
        loads += 1
        failed = false
        setReady(false)
        site.load(URLRequest(url: MusicTab.home))
        check(site, loads, 0)
    }
    private func check(_ site: WKWebView, _ load: Int, _ tries: Int) {
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 150_000_000)
            guard let self = self, self.waits(site, load) else { return }
            site.evaluateJavaScript(MusicTab.drawn) { [weak self] value, _ in
                guard let self = self, self.waits(site, load) else { return }
                if value as? Bool == true || tries >= 100 { self.setReady(true) }
                else { self.check(site, load, tries + 1) }
            }
        }
    }
    private func waits(_ site: WKWebView, _ load: Int) -> Bool {
        site === view && load == loads && !ready && !failed
    }
    private func setReady(_ on: Bool) {
        ready = on
        page.evaluateJavaScript("musicReady(\(on))")
    }
    private func create() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let made = WKWebView(frame: .zero, configuration: config)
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
        place = below
        view = made
        // LML's page lets the site show through; the pane behind has the same colour.
        page.isOpaque = false
        page.backgroundColor = .clear
        page.scrollView.backgroundColor = .clear
        load()
    }
    // The site's process ended, or LML's own page starts over: the next visit loads the site afresh.
    func drop() {
        let old = view
        view = nil
        place = nil
        heard = false
        failed = false
        covered = false
        setReady(false)
        if open {
            open = false
            page.evaluateJavaScript("musicShown(false)")
        }
        old?.navigationDelegate = nil
        old?.uiDelegate = nil
        old?.removeFromSuperview()
    }
    func back() {
        guard open else { return }
        if let site = view, site.canGoBack { site.goBack() } else { show(false, top) }
    }
    func quiet() {
        view?.evaluateJavaScript(MusicTab.pause)
    }
    // Only one of the two players is heard at a time: the one that started last. Called on every tick.
    func watch() {
        guard let site = view else { return }
        ticks += 1
        guard ticks % 3 == 0 else { return }
        site.evaluateJavaScript(MusicTab.sounding) { [weak self] value, _ in
            guard let self = self, site === self.view else { return }
            let now = value as? Bool == true, new = now && !self.heard
            self.heard = now
            if new {
                self.started()
            } else if now && self.playing() {
                self.heard = false
                self.quiet()
            }
        }
    }

    private static func own(_ host: String?) -> Bool {
        host?.range(of: "^((.+[.])?(youtube|google)[.]com|accounts[.]google[.][a-z.]+)$", options: .regularExpression) != nil
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let link = action.request.url, let scheme = link.scheme?.lowercased() else { return .cancel }
        // Frames inside the site may be empty or made by its scripts; no other apps, no plain http.
        if let frame = action.targetFrame, !frame.isMainFrame {
            return ["https", "about", "blob", "data"].contains(scheme) ? .allow : .cancel
        }
        guard scheme == "https" else { return .cancel }
        // Links to other sites open in the usual browser.
        if action.targetFrame != nil, action.navigationType == .linkActivated, !MusicTab.own(link.host) {
            _ = await UIApplication.shared.open(link)
            return .cancel
        }
        return .allow
    }
    // The site may open a window only on a tap: its own pages stay in the tab.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let link = action.request.url, link.scheme?.lowercased() == "https" else { return nil }
        if MusicTab.own(link.host) { webView.load(action.request) } else { UIApplication.shared.open(link) }
        return nil
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        stopped(error)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        stopped(error)
    }
    private func stopped(_ error: Error) {
        let e = error as NSError
        // A newer page took over, or a link was opened elsewhere.
        if (e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled) || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        if open { message("無法開啟 YouTube Music，請檢查網路連線") }
        // Nothing to show yet: back to LML, and the next visit tries again.
        if !ready {
            failed = true
            show(false, top)
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === view { drop() }
    }
}
