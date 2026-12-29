import FamilyControls
import SwiftUI
import UserNotifications

@main
struct OpeningMoveApp: App {
    @StateObject private var bridge = Bridge()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            GameView(bridge: bridge)
                .ignoresSafeArea()
                .background(Color(red: 0.92, green: 0.85, blue: 0.72))
                .familyActivityPicker(isPresented: $bridge.picking, selection: $bridge.selection)
                .onChange(of: bridge.picking) { _, open in if !open { bridge.picked() } }
                .onChange(of: phase) { _, now in
                    if now == .active { Gate.reconcile(); bridge.tellPage() }
                }
                .preferredColorScheme(.light)
        }
    }
}
