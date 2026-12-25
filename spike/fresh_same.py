"""Port check: scores made here against the saved ones, on all 1,281 old paragraphs.   python spike/fresh_same.py scores.json name ..."""
import json, os, sys
from detectors import ALL
SHORT = dict(zip([d["id"] for d in ALL], ["openai", "hc3", "fakespot", "vanguard", "desklib", "tmr"]))
here = os.path.dirname(os.path.abspath(__file__))
f = os.path.join(here, "old-scores.json")
old = json.load(open(f if os.path.exists(f) else os.path.join(here, "out", "paragraph-scores.json")))["scores"]
for k, name in SHORT.items():
    if name in sys.argv[2:]:
        a, b = json.load(open(sys.argv[1].replace(".json", f"-{name}.json"))), old[k]
        assert len(a) == len(b) and [x is None for x in a] == [x is None for x in b]
        pairs = [(x, y) for x, y in zip(a, b) if x is not None]
        print(f"{name}: compared {len(pairs)}, biggest difference {max(abs(x - y) for x, y in pairs):.4f}, flags changed {sum((x >= .5) != (y >= .5) for x, y in pairs)}", flush=True)
