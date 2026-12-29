import DeviceActivity
import FamilyControls
import Foundation
import ManagedSettings

/// What the app and its three extensions share: which apps are blocked, which are open for now,
/// and which one the person last tried to open. Kept as files in the app group.
enum Gate {
    /// One blocked thing. Apple gives us opaque tokens, never app names.
    enum Door: Codable, Equatable {
        case app(ApplicationToken)
        case category(ActivityCategoryToken)
        case site(WebDomainToken)
    }
    struct Pass: Codable { var door: Door?; var until: Date }      // no door: everything is open

    static let store = ManagedSettingsStore(named: .init("openingmove"))

    // MARK: Saved state

    private static let folder: URL = {
        let group = Bundle.main.object(forInfoDictionaryKey: "OMAppGroup") as? String ?? ""
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
            ?? URL.applicationSupportDirectory                      // simulator builds without signing
    }()
    private static func read<T: Decodable>(_ name: String, _ type: T.Type) -> T? {
        guard let data = try? Data(contentsOf: folder.appending(path: name)) else { return nil }
        return try? PropertyListDecoder().decode(type, from: data)
    }
    private static func write<T: Encodable>(_ name: String, _ value: T) throws {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // The relock runs while the phone may be locked, so the file must stay readable then.
        try PropertyListEncoder().encode(value).write(to: folder.appending(path: name),
            options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static var selection: FamilyActivitySelection { read("selection.plist", FamilyActivitySelection.self) ?? .init() }
    static func save(selection: FamilyActivitySelection) throws { try write("selection.plist", selection) }
    static var passes: [Pass] { read("passes.plist", [Pass].self) ?? [] }
    static var knock: Door? { read("knock.plist", [Door].self)?.first }
    static func save(knock: Door?) throws { try write("knock.plist", knock.map { [$0] } ?? []) }
    static var count: Int { selection.applicationTokens.count + selection.categoryTokens.count + selection.webDomainTokens.count }

    // MARK: Opening and closing

    /// Put up exactly the shields that should be up right now. Safe to call at any time, from any process.
    static func reconcile(now: Date = .now) {
        let live = passes.filter { $0.until > now.addingTimeInterval(1) }
        if live.contains(where: { $0.door == nil }) {
            store.shield.applications = nil
            store.shield.applicationCategories = nil
            store.shield.webDomains = nil
            store.shield.webDomainCategories = nil
            return
        }
        var apps = selection.applicationTokens, sites = selection.webDomainTokens, groups = selection.categoryTokens
        var openApps = Set<ApplicationToken>(), openSites = Set<WebDomainToken>()
        for pass in live {
            switch pass.door {
            case .app(let token): apps.remove(token); openApps.insert(token)
            case .site(let token): sites.remove(token); openSites.insert(token)
            case .category(let token): groups.remove(token)
            case nil: break
            }
        }
        store.shield.applications = apps.isEmpty ? nil : apps
        store.shield.webDomains = sites.isEmpty ? nil : sites
        store.shield.applicationCategories = groups.isEmpty ? nil : .specific(groups, except: openApps)
        store.shield.webDomainCategories = groups.isEmpty ? nil : .specific(groups, except: openSites)
    }

    /// Open one door, or everything when `door` is nil. The relock is booked first: no relock, no opening.
    static func open(_ door: Door?, minutes: Int, now: Date = .now) throws {
        let until = Date(timeIntervalSince1970: (now.timeIntervalSince1970 + Double(minutes) * 60).rounded(.up))
        try bookRelock(at: until)
        try write("passes.plist", passes.filter { $0.until > now && $0.door != door } + [Pass(door: door, until: until)])
        reconcile(now: now)
    }

    static func closeAll() throws {
        try write("passes.plist", [Pass]())
        reconcile()
    }

    /// iOS wakes the Relock extension when a monitored interval starts, so start one at the deadline.
    /// Intervals must last at least 15 minutes. The end of it is a second chance.
    private static func bookRelock(at date: Date) throws {
        let center = DeviceActivityCenter(), calendar = Calendar.current
        let old = center.activities.filter { (Double($0.rawValue.dropFirst(6)) ?? 0) < Date.now.timeIntervalSince1970 - 1200 }
        if !old.isEmpty { center.stopMonitoring(old) }             // iOS allows 20 at a time
        let clock: Set<Calendar.Component> = [.hour, .minute, .second]
        try center.startMonitoring(.init("relock\(Int(date.timeIntervalSince1970))"), during: DeviceActivitySchedule(
            intervalStart: calendar.dateComponents(clock, from: date),
            intervalEnd: calendar.dateComponents(clock, from: date.addingTimeInterval(16 * 60)),
            repeats: false))
    }
}
