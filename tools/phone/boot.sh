# Starts a simulated iPhone 14 on the newest iOS here, and serves the app to it.
# WANT=26-2 asks for one iOS version. Apple's Shortcuts app has no actions in the 26.5 simulator.
xcodebuild -version | grep -q "Xcode 26" || sudo xcode-select -s "$(ls -d /Applications/Xcode_26*.app | sort -V | tail -1)"
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['isAvailable'] and r['platform']=='iOS' and '${WANT:-}' in r['identifier']][-1])")
ID=$(xcrun simctl create "Test iPhone 14" com.apple.CoreSimulator.SimDeviceType.iPhone-14 "$RT"); echo "ID=$ID" >> "$GITHUB_ENV"; echo "$RT"
open -a Simulator || true; xcrun simctl boot "$ID" || true; xcrun simctl bootstatus "$ID" >/dev/null
(cd web && nohup python3 -m http.server 8123 >/dev/null 2>&1 &)
