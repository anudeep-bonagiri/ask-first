"""The fresh test, step 3: score every text with the page's own detector code (space/detectors.py), on one GPU.

  python spike/fresh_score.py texts.json scores.json     texts.json is a list of strings, or of {"text": ...}

The Vanguard engine takes one text at a time, so it runs in several processes and the other five models run in one more.
That only spreads the work. Every score comes from the same functions the page's detector host calls."""
import json
import os
import subprocess
import sys
import time

from detectors import ALL, Loaded

SHORT = dict(zip([d["id"] for d in ALL], ["openai", "hc3", "fakespot", "vanguard", "desklib", "tmr"], strict=True))
WORKERS = int(os.environ.get("WORKERS", "6"))
src, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
T = [t if isinstance(t, str) else t["text"] for t in json.load(open(src))]

if len(sys.argv) == 3:
    t0 = time.time()
    parts = ["five"] + [str(k) for k in range(WORKERS)]
    ps = [subprocess.Popen([sys.executable, __file__, src, out, p]) for p in parts]
    if any([p.wait() for p in ps]):
        sys.exit("a worker failed")
    scores = json.load(open(out + ".five"))
    scores["vanguard"] = [None] * len(T)
    for k in range(WORKERS):
        scores["vanguard"][k::WORKERS] = json.load(open(f"{out}.{k}"))
    assert set(scores) == set(SHORT.values()) and all(len(v) == len(T) for v in scores.values())
    json.dump(scores, open(out, "w"))
    for p in parts:
        os.remove(f"{out}.{p}")
    print(f"scored {len(T)} texts with {len(scores)} detectors in {time.time() - t0:.0f} s", flush=True)
    sys.exit()

part, L = sys.argv[3], Loaded()
if part == "five":
    L.to("cuda")
    L.gpthero = lambda p: None  # scored by the other workers
    got = {}
    for i in range(0, len(T), 1000):
        for k, v in L.score(T[i:i + 1000]).items():
            got.setdefault(SHORT[k], []).extend(v)
        print("five models:", min(i + 1000, len(T)), "of", len(T), flush=True)
    del got["vanguard"]
else:
    st = L.gh_model._state
    st["model"], st["device"] = st["model"].to("cuda"), "cuda"
    L.models, L.desk = [], None
    got = []
    for i, t in enumerate(T[int(part)::WORKERS]):
        got.append(L.gpthero(t))
        if i % 500 == 499 and part == "0":
            print("vanguard worker 0:", i + 1, "of", len(T[0::WORKERS]), flush=True)
json.dump(got, open(f"{out}.{part}", "w"))
