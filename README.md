# Opening Move

Play chess before a distracting app opens. You pick the apps to block and your Elo range. To get in, you win one of three games:

- **Three puzzles**: solve 3 puzzles with 3 lives on each.
- **Sharpshooter**: 7 positions, 25 seconds each. The more accurate the move, the more points. Reach your target to pass.
- **Bullet duel**: a 1-minute game against someone else who wants in, or a bot. The winner gets in.

A weekly mercy pass opens everything for an hour. Tickets, earned by clean wins, open one app without a game.

The names "Opening Move" and "Sharpshooter" are working names.

## Use it on an iPhone, for free

1. Put this repository on GitHub Pages: make it public, then Settings, Pages, Deploy from a branch, `main`, `/ (root)`.
2. Open the page in Safari on the iPhone, finish the setup, and follow "Connect your iPhone". It uses Apple's Shortcuts app, so there is no developer account and nothing to install.

How it works: a Shortcuts automation runs when a blocked app opens. If the pass saved on the phone has run out, it opens this page and tells it which app you tapped (iOS 18.2 or later; before that the page asks). After a win you choose: continue to that app, or close it. Continuing saves a new pass and opens the app.

What this route cannot do:

- It nudges, it does not lock. You can swipe back or switch the automation off.
- It only acts when an app is opened, so it will not close an app when the time runs out.
- One win opens all the blocked apps, not just one.
- Use Safari, not a Home Screen icon: the two do not share saved data.

It has not been tried on a real iPhone yet.

An earlier iPhone app used Apple's Screen Time APIs for real blocking. It needs a paid Apple Developer account, so we set it aside. It is in this repository's history: `git checkout 6efd0eb -- ios .github/workflows/ios.yml .github/workflows/install-build.yml`.

## Live duels

Two people who are both at the duel screen are paired and play a real one-minute game. "Invite someone to play" shares a link that leads there.

Moves travel through two free public MQTT servers, broker.emqx.io and broker.hivemq.com, with MQTT.js (see `web/room.js`). Nobody signs up for anything. What that means:

- Those servers are meant for testing and promise nothing. Before a real launch, run your own MQTT server and change `SERVERS`.
- Anyone can read what goes through them. We only send a random id, made new for each visit, and the chess moves.
- There is no referee: a tampered copy of the page could cheat.

## Run it

```
cd web
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

- `web/app.js`: screens, rules, passes and the three games. The settings most worth changing are at the top.
- `web/link.js`: the free link to the iPhone through Shortcuts.
- `web/match.js`: pairs two waiting players and carries their game.
- `web/room.js`: the connection between players, through public servers.
- `web/data/`: puzzles by Elo range, and positions with every legal move scored.
- `web/lib/`: the open source chess libraries, unchanged apart from packaging.
- `tools/build_puzzles.py`: sorts Lichess puzzle CSV files into the Elo ranges.
- `tools/score_positions.mjs`: scores moves with Stockfish. Developer tool, not part of the app.
- `tools/check.mjs`: checks that every puzzle and scored move is legal.

See [THIRD_PARTY.md](THIRD_PARTY.md) for the licences of the parts we use.
