"""The larger test: all 749 essays of Liang et al. 2023 (MIT), whole essays, four detectors, one cutoff.

  python spike/bench.py     writes spike/out/bench.json and prints the table

"Human" is the three sets of real essays. "Machine" is the four sets GPT-3.5 wrote. The 91 real essays that
GPT-4 polished are a mix, so they are reported on their own and left out of both totals."""
import json
import os
import time

from detectors import ALL, THRESHOLD, Loaded

HERE = os.path.dirname(os.path.abspath(__file__))


def auc(human, machine):
    wins = sum((m > h) + 0.5 * (m == h) for h in human for m in machine)
    return round(wins / (len(human) * len(machine)), 3)


data = json.load(open(os.path.join(HERE, "data", "all_data.json")))
loaded = Loaded()
if loaded.torch.backends.mps.is_available():
    loaded.to("mps")
t0 = time.time()
scores = loaded.score([r["text"] for r in data])
sets = sorted({r["domain"] for r in data})
kind = lambda d: "human" if "_real_" in d else "machine" if "gpt3" in d else "mixed"
out = {"source": "Liang et al. 2023, spike/data/all_data.json", "threshold": THRESHOLD, "essays": len(data), "detectors": []}
for d in ALL:
    by = {s: [x for x, r in zip(scores[d["id"]], data) if r["domain"] == s] for s in sets}
    refused = sum(x is None for v in by.values() for x in v)
    by = {s: [x for x in v if x is not None] for s, v in by.items()}
    pool = {k: [x for s in sets if kind(s) == k for x in by[s]] for k in ("human", "machine")}
    count = lambda v: {"flagged": sum(x >= THRESHOLD for x in v), "total": len(v)}
    row = {"id": d["id"], "name": d["name"], "human": count(pool["human"]), "machine": count(pool["machine"]),
           "learners": count(by["TOEFL_real_91"]), "auc": auc(**pool), "refused": refused, "sets": {s: count(v) for s, v in by.items()}}
    out["detectors"].append(row)
    f = lambda k: f"{row[k]['flagged']} of {row[k]['total']}"
    print(f"{d['name']}: machine essays caught {f('machine')}; real essays flagged {f('human')}; real English-learner essays flagged {f('learners')}; AUC {row['auc']}; refused {refused}")
json.dump(out, open(os.path.join(HERE, "out", "bench.json"), "w"), indent=1)
print(f"{len(data)} essays in {time.time() - t0:.0f} s")
