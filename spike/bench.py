"""The larger test, step 1: score all 749 essays of Liang et al. 2023 (MIT), whole essays, with four detectors.

  python spike/bench.py     writes spike/out/scores.json, then runs spike/claims.py on it
"""
import json
import os
import time

from detectors import ALL, THRESHOLD, Loaded

HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, "data", "all_data.json")))
loaded = Loaded()
if loaded.torch.backends.mps.is_available():
    loaded.to("mps")
t0 = time.time()
scores = loaded.score([r["text"] for r in data])
json.dump({"threshold": THRESHOLD, "sets": [r["domain"] for r in data], "names": {d["id"]: d["name"] for d in ALL}, "scores": scores},
          open(os.path.join(HERE, "out", "scores.json"), "w"))
print(f"scored {len(data)} essays in {time.time() - t0:.0f} s")
import claims  # noqa: E402,F401  step 2
