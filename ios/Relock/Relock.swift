import DeviceActivity
import Foundation

/// iOS runs this at the end of a pass, even when our app is closed.
final class Relock: DeviceActivityMonitor {
    override func intervalDidStart(for activity: DeviceActivityName) { Gate.reconcile() }
    override func intervalDidEnd(for activity: DeviceActivityName) { Gate.reconcile() }
}
