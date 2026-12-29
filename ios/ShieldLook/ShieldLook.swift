import ManagedSettings
import ManagedSettingsUI
import UIKit

/// The screen iOS shows over a blocked app.
final class ShieldLook: ShieldConfigurationDataSource {
    private func look(_ name: String?) -> ShieldConfiguration {
        let ink = UIColor(red: 0.18, green: 0.1, blue: 0.06, alpha: 1), sun = UIColor(red: 0.92, green: 0.85, blue: 0.72, alpha: 1)
        return ShieldConfiguration(
            backgroundBlurStyle: nil,
            backgroundColor: UIColor(red: 0.36, green: 0.21, blue: 0.1, alpha: 1),
            icon: UIImage(systemName: "lock.fill")?.withTintColor(sun, renderingMode: .alwaysOriginal),
            title: .init(text: "\(name ?? "This app") is closed", color: .white),
            subtitle: .init(text: "Win a game of chess to open it.", color: .white),
            primaryButtonLabel: .init(text: "Play to open", color: ink),
            primaryButtonBackgroundColor: sun,
            secondaryButtonLabel: .init(text: "Stay out", color: .white))
    }
    override func configuration(shielding application: Application) -> ShieldConfiguration { look(application.localizedDisplayName) }
    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration { look(application.localizedDisplayName) }
    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration { look(webDomain.domain) }
    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration { look(webDomain.domain) }
}
