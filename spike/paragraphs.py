"""The paragraph test, step 2: the page scores paragraphs, so test the rule on paragraphs, not only on whole essays.

  node spike/pieces.mjs                  cuts the first set the way the page cuts a pasted essay
  python spike/paragraphs.py             scores every piece once, writes spike/out/paragraph-scores.json
  python spike/paragraphs.py --count     only the counting, no models: writes spike/out/paragraphs.json

Written down before the run: the rule, the cutoff and the detectors do not change, whatever comes out. The same essays
chose the rule as whole essays, so this is not a test on new writing. It only asks what is lost by cutting them up."""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
TRIO = ("blueturboguy07/gpthero", "desklib/ai-text-detector-v1.01", "Oxidane/tmr-ai-text-detector")
P = json.load(open(os.path.join(OUT, "pieces.json")))

if "--count" not in sys.argv:
    from detectors import ALL, THRESHOLD, Loaded

    loaded = Loaded()
    if loaded.torch.backends.mps.is_available():
        loaded.to("mps")
    t0 = time.time()
    scores = loaded.score([p["text"] for p in P])
    json.dump({"threshold": THRESHOLD, "essay": [p["essay"] for p in P], "sets": [p["set"] for p in P], "names": {d["id"]: d["name"] for d in ALL}, "scores": scores},
              open(os.path.join(OUT, "paragraph-scores.json"), "w"))
    print(f"scored {len(P)} paragraphs in {time.time() - t0:.0f} s")

D = json.load(open(os.path.join(OUT, "paragraph-scores.json")))
CUT, S, SETS = D["threshold"], dict(D["scores"]), D["sets"]
S["ask-first"] = [None if None in t else min(t) for t in zip(*(S[k] for k in TRIO))]
groups = {"human": [i for i, s in enumerate(SETS) if "_real_" in s], "machine": [i for i, s in enumerate(SETS) if "gpt3" in s], "learners": [i for i, s in enumerate(SETS) if s == "TOEFL_real_91"]}
rows = []
for k, v in S.items():
    r = {"id": k, "name": (D["names"] | {"ask-first": "Ask First"})[k]}
    for g, ids in groups.items():
        given = [v[i] for i in ids if v[i] is not None]
        r[g] = {"flagged": sum(x >= CUT for x in given), "total": len(given), "refused": len(ids) - len(given)}
    rows.append(r)
rows.sort(key=lambda r: r["id"] != "ask-first")
json.dump({"source": "Liang et al. 2023, cut by lib/core.ts splitParagraphs", "threshold": CUT, "pieces": len(SETS), "essays": len(set(D["essay"])), "detectors": rows}, open(os.path.join(OUT, "paragraphs.json"), "w"), indent=1)
for r in rows:
    print(f"{r['name']}: " + "; ".join(f"{g} flagged {r[g]['flagged']} of {r[g]['total']} ({r[g]['refused']} refused)" for g in groups))
