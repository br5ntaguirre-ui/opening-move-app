import SwiftUI
import UniformTypeIdentifiers
import WebKit

/// The chess games are the same web pages as the preview, shipped inside the app.
struct GameView: UIViewRepresentable {
    let bridge: Bridge

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalPages(), forURLScheme: LocalPages.scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "gate")
        let page = WKWebView(frame: .zero, configuration: config)
        page.isOpaque = false
        page.backgroundColor = .clear
        page.scrollView.bounces = false
        page.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        page.isInspectable = true
        #endif
        bridge.page = page
        page.load(URLRequest(url: URL(string: "\(LocalPages.scheme)://game/index.html")!))
        return page
    }
    func updateUIView(_ page: WKWebView, context: Context) {}
}

/// Serves the bundled web folder, and nothing else.
final class LocalPages: NSObject, WKURLSchemeHandler {
    static let scheme = "openingmove"
    private let root = Bundle.main.bundleURL.standardizedFileURL.path(percentEncoded: false) + "web/"

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let file = URL(filePath: root + url.path(percentEncoded: false)).standardizedFileURL
        guard file.path(percentEncoded: false).hasPrefix(root), let data = try? Data(contentsOf: file) else {
            print("not in the app:", url)
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        let known = ["js": "text/javascript", "json": "application/json", "svg": "image/svg+xml"]
        let type = known[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "text/plain"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": "\(type); charset=utf-8", "Content-Length": "\(data.count)"])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
