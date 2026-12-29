# The iPhone app

Blocks real apps with Apple's Screen Time APIs and shows the games from `web/` inside the app.

- `App/`: the app, and the bridge between the games and iOS
- `Shared/Gate.swift`: which apps are shut, which are open, and until when
- `ShieldLook/`: the screen over a blocked app. `ShieldTap/`: its buttons. `Relock/`: closes an app when time is up
- `project.yml`: makes the Xcode project with [XcodeGen](https://github.com/yonaskolb/XcodeGen)

On iOS 26.5 or later, "Play to open" goes straight to the app. Before that, iOS only lets us send a notification to tap.
Apple's Screen Time APIs never tell the app which apps were picked, so the games say "Your app".
Live duels are not connected in the iPhone app yet. The bot stands in.

## Putting it on an iPhone without a Mac

A signed development build works on iPhones registered in the Apple account, without Apple's approval of the blocking feature. TestFlight and the App Store do need that approval: https://developer.apple.com/contact/request/family-controls-distribution

One-time setup, by whoever holds the paid Apple Developer account:

1. Register the iPhone: https://developer.apple.com/account/resources/devices/list. The phone's identifier (UDID) shows in the Apple Devices app on Windows, by clicking the text under the phone's name.
2. Make an API key with Admin access: https://appstoreconnect.apple.com/access/integrations/api. The key file downloads only once.
3. Add these as repository secrets, under Settings, Secrets and variables, Actions:

| Secret | What goes in it |
| --- | --- |
| `APPLE_TEAM_ID` | Team ID, from https://developer.apple.com/account, Membership details |
| `APPLE_KEY_ID` | The key's ID |
| `APPLE_ISSUER_ID` | The Issuer ID above the list of keys |
| `APPLE_KEY_P8` | Everything in the downloaded `.p8` file |
| `DOWNLOAD_PASSWORD` | Any password you make up. It locks the finished download |

Never put these in a file, an issue or a chat.

For each build:

1. In the Actions tab, run "Build for our iPhones" and download `OpeningMove` when it is done.
2. Unzip it with the password. Plug in the iPhone and install it with `python -m pip install pymobiledevice3`, then `python -m pymobiledevice3 apps install OpeningMove.ipa`.
3. The first time, turn on Settings, Privacy & Security, Developer Mode on the iPhone.
