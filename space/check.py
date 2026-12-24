"""Runs the Space's own app with the real models and compares it with the recorded run in lib/sample.json."""
import json
import os
import sys

import app

d = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib", "sample.json")))
worst, n = 0.0, 0
for part, ps in d["paragraphs"].items():
    got = app.score(json.dumps({"paragraphs": ps}))
    print(f"{part}: {len(ps)} paragraphs in {got['seconds']} s")
    for det in got["detectors"]:
        rec = next(x for x in d["detectors"] + d["more"] if x["id"] == det["id"])[part]["scores"]
        assert [x is None for x in rec] == [x is None for x in det["scores"]], det["id"]
        n += len(rec)
        worst = max([worst] + [abs(a - b) for a, b in zip(rec, det["scores"]) if a is not None and b is not None])
print(f"compared {n} scores with the recorded run, biggest difference {worst:.4f}")
sys.exit(0 if n and worst < 0.011 else 1)
