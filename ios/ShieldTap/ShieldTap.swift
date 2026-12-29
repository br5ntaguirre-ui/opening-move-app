import ManagedSettings
import UserNotifications

/// The buttons on that screen.
final class ShieldTap: ShieldActionDelegate {
    override func handle(action: ShieldAction, for application: ApplicationToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        tap(action, .app(application), completionHandler)
    }
    override func handle(action: ShieldAction, for webDomain: WebDomainToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        tap(action, .site(webDomain), completionHandler)
    }
    override func handle(action: ShieldAction, for category: ActivityCategoryToken, completionHandler: @escaping (ShieldActionResponse) -> Void) {
        tap(action, .category(category), completionHandler)
    }

    private func tap(_ action: ShieldAction, _ door: Gate.Door, _ done: @escaping (ShieldActionResponse) -> Void) {
        guard action == .primaryButtonPressed else { return done(.close) }
        try? Gate.save(knock: door)
        if #available(iOS 26.5, *) { return done(.openParentalControlsApp) }
        // Before iOS 26.5 a shield can't open its app, so a notification does it.
        let note = UNMutableNotificationContent()
        note.title = "Your game is ready"
        note.body = "Tap to play for a way in."
        note.sound = .default
        UNUserNotificationCenter.current().add(.init(identifier: "knock", content: note, trigger: nil)) { _ in done(.close) }
    }
}
