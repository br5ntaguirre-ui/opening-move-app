"""Sort Lichess puzzles (CC0, database.lichess.org) into Elo ranges.

usage: python3 -I build_puzzles.py OUT_DIR file [file ...]
A file is either the official Lichess CSV, or JSON rows of [id, fen, moves, rating, themes]
that were already filtered for popularity, as in github.com/jupiutrera/open-chess (public/data/puzzles).
Writes OUT_DIR/puzzles.json: rows of [id, range, rating, fen, moves].
"""
import csv, json, random, sys
from collections import defaultdict

RANGES = [0, 1000, 1400, 1800, 2200, 2800]   # keep in step with RANGES in web/app.js; harder than 2800 is left out
PER_RANGE = 800

def rows_of(path):
    """id, rating, fen, moves of well tested puzzles: settled rating, liked."""
    with open(path, newline="") as f:
        if path.endswith(".json"):
            for id, fen, moves, rating, _ in json.load(f):
                yield id, rating, fen, moves
            return
        for r in csv.DictReader(f):
            if r.get("PuzzleId") and float(r["RatingDeviation"]) <= 130 and float(r["Popularity"]) >= 50:
                yield r["PuzzleId"], int(float(r["Rating"])), r["FEN"], r["Moves"]

out, files = sys.argv[1], sys.argv[2:]
seen, buckets = set(), defaultdict(list)
for path in files:
    for id, rating, fen, moves in rows_of(path):
        if id in seen or rating >= RANGES[-1] or len(moves.split()) not in (2, 4, 6, 8, 10):   # 1 to 5 moves to find
            continue
        seen.add(id)
        n = next(i for i in range(5) if rating < RANGES[i + 1])
        buckets[n].append([id, n, rating, fen, moves])
random.seed(7)
rows = []
for n in sorted(buckets):
    random.shuffle(buckets[n])
    rows += buckets[n][:PER_RANGE]
    print(f"range {n}: {len(buckets[n])} found, {min(len(buckets[n]), PER_RANGE)} kept")
with open(f"{out}/puzzles.json", "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n")
