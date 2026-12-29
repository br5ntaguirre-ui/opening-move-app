import XCTest

// Works Apple's own Shortcuts app in the simulator, following the steps in web/link.js.
final class ShortcutsCheck: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.apple.shortcuts")
    override func setUp() { continueAfterFailure = true }

    func snap(_ name: String) {
        let full = XCUIScreen.main.screenshot().image, size = CGSize(width: 260, height: 563)
        let f = UIGraphicsImageRendererFormat(); f.scale = 1
        let small = UIGraphicsImageRenderer(size: size, format: f).image { _ in full.draw(in: CGRect(origin: .zero, size: size)) }
        print("IMG \(name) \(small.jpegData(compressionQuality: 0.5)!.base64EncodedString())")
        print("DUMP \(name)")
        for line in app.debugDescription.split(separator: "\n") where line.contains("label: '") || line.contains("value: ") || line.contains("placeholder") {
            let t = line.trimmingCharacters(in: .whitespaces)
            if t.contains("scroll bar") || t.hasPrefix("Key,") || t.hasPrefix("→") { continue }
            print("  | " + t.replacingOccurrences(of: #"0x[0-9a-f]+, "#, with: "", options: .regularExpression).prefix(170))
        }
    }
    @discardableResult func tap(_ label: String, _ wait: Double = 4) -> Bool {
        let any = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", label, label))
        guard any.firstMatch.waitForExistence(timeout: wait) else { print("NOTE no \(label)"); return false }
        let hit = any.allElementsBoundByIndex.last { $0.isHittable } ?? any.firstMatch
        hit.tap(); sleep(1); return true
    }
    func find(_ action: String) {
        let f = app.searchFields.firstMatch
        guard f.waitForExistence(timeout: 4) else { print("NOTE no search field"); return }
        f.tap(); sleep(1)
        tap("Continue", 1)                                   // the keyboard's own first-time tip
        if app.buttons["Clear text"].exists { app.buttons["Clear text"].firstMatch.tap() }
        f.typeText(action); sleep(2)
    }
    func add(_ action: String, _ n: String) { find(action); snap(n + "-search"); tap(action); sleep(2); snap(n + "-added") }

    // The simulator's Shortcuts app lacks most actions (Save File, Format Date, Open URLs), so the whole chain needs a real iPhone.
    // What can be checked: which actions there are, and that an automation for "app is opened, run immediately" can be made.
    func testActions() {
        app.launch(); sleep(5)
        tap("Create Shortcut"); sleep(3)
        for a in ["If", "Text", "URL", "Open", "File", "Date", "Get"] { find(a); snap("find-" + a) }
    }
    func testAutomation() {
        app.launch(); sleep(5)
        tap("Automation"); tap("New Automation"); sleep(2)
        find("App"); tap("App"); sleep(1); tap("Choose"); sleep(2); tap("Maps"); tap("Done"); tap("Run Immediately"); tap("Next"); sleep(2)
        tap("Create New Shortcut"); sleep(2); add("If", "auto"); tap("Done"); sleep(2); snap("auto-saved")
    }
}
