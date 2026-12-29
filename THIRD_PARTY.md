# Third-party parts

Shipped in the app:

| Part | Used for | Licence |
| --- | --- | --- |
| [chess.js](https://github.com/jhlywa/chess.js) 1.4.0 | Rules, legal moves, checkmate and draws | BSD-2-Clause |
| [cm-chessboard](https://github.com/shaack/cm-chessboard) 8.15.8 | The board, touch input, promotion | MIT |
| Chess pieces in cm-chessboard's `standard.svg`, by Cburnett and Rfc1394, adapted by shaack, recoloured by us when the page loads | Piece pictures | CC BY-SA 3.0, credit required |
| [js-chess-engine](https://github.com/josefjadrny/js-chess-engine) 2.4.6 | The bullet bot (bundled into one file with esbuild) | MIT |
| [MQTT.js](https://github.com/mqttjs/MQTT.js) 5.18.1 | Live duels: carries moves between the two players | MIT |
| [Lichess puzzle database](https://database.lichess.org/) | Puzzles and positions | CC0 |

The current puzzles are a sample of the Lichess database, 800 per Elo range. We took the puzzle data (not the GPL code) from the public repository jupiutrera/open-chess, which had already kept only popular puzzles.

Used only by developer tools, never shipped:

| Part | Used for | Licence |
| --- | --- | --- |
| [Stockfish](https://github.com/nmrugg/stockfish.js) 19.0.1 | Scoring moves ahead of time | GPL-3.0 |

Keep GPL code such as Stockfish or Lichess's chessground out of the app itself. It would oblige us to release the whole app under the GPL, which is widely seen as conflicting with App Store terms.

Move accuracy uses the formula Lichess publishes at https://lichess.org/page/accuracy.
