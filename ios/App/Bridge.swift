import FamilyControls
import SwiftUI
import UserNotifications
import WebKit

/// Lets the chess page (web/native.js) ask iOS to pick, open and close apps.
@MainActor
final class Bridge: NSObject, ObservableObject, WKScriptMessageHandlerWithReply {
    @Published var picking = false
    @Published var selection = Gate.selection
    weak var page: WKWebView?
    private var waiting: CheckedContinuation<Void, Never>?

    private var status: [String: Any] {
        ["allowed": AuthorizationCenter.shared.authorizationStatus == .approved, "count": Gate.count, "knock": Gate.knock != nil]
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == LocalPages.scheme,
              let ask = message.body as? [String: Any], let what = ask["do"] as? String else { return (nil, "bad request") }
        let minutes = min(max(ask["minutes"] as? Int ?? 15, 1), 60)
        do {
            switch what {
            case "status": break
            case "pick":
                if AuthorizationCenter.shared.authorizationStatus != .approved {
                    try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                }
                if #unavailable(iOS 26.5) {
                    _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
                }
                guard waiting == nil else { break }
                selection = Gate.selection
                picking = true
                await withCheckedContinuation { waiting = $0 }
            case "open":
                guard let door = Gate.knock else { return (nil, "Open a blocked app first, then tap Play to open.") }
                try Gate.open(door, minutes: minutes)
                try Gate.save(knock: nil)
            case "mercy":
                try Gate.open(nil, minutes: minutes)
                try Gate.save(knock: nil)
            case "forget": try Gate.save(knock: nil)
            case "close": try Gate.closeAll()
            default: return (nil, "unknown request")
            }
            return (status, nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    func picked() {
        do { try Gate.save(selection: selection); Gate.reconcile() } catch { print("could not save the selection:", error) }
        waiting?.resume(); waiting = nil
    }

    func tellPage() {
        guard let data = try? JSONSerialization.data(withJSONObject: status), let json = String(data: data, encoding: .utf8) else { return }
        page?.evaluateJavaScript("window.gateChanged?.(\(json))")
    }
}
