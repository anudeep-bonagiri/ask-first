"""The larger test, step 2: every number the page claims, worked out from spike/out/scores.json. No models, a few seconds.

  python3 spike/claims.py     writes spike/out/bench.json and spike/out/bench.txt

"Human" is the three sets of real essays. "Machine" is the four sets GPT-3.5 wrote. The 91 real essays that GPT-4
polished are a mix and are left out of both. "Ask First" is our rule: an essay is flagged only when GPTHero and
Fakespot both flag it."""
import itertools
import json
import math
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, "out", "scores.json")))
CUT, SETS, S = D["threshold"], D["sets"], D["scores"]
GH, FS = "blueturboguy07/gpthero", "fakespot-ai/roberta-base-ai-text-detection-v1"
human = [i for i, s in enumerate(SETS) if "_real_" in s]
machine = [i for i, s in enumerate(SETS) if "gpt3" in s]
learners = [i for i, s in enumerate(SETS) if s == "TOEFL_real_91"]
assert not any(x is None for v in S.values() for x in v), "a detector refused an essay: the totals below would not match"
flags = {k: [x >= CUT for x in v] for k, v in S.items()}
rule = lambda ids: [all(flags[k][i] for k in ids) for i in range(len(SETS))]
flags["ask-first"] = rule([GH, FS])
names = D["names"] | {"ask-first": "Ask First"}


def interval(k, n, z=1.96):
    """95% Wilson interval, in percent."""
    p, d = k / n, 1 + z * z / n
    mid, half = (p + z * z / 2 / n) / d, z * math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d
    return [round(100 * (mid - half)), round(100 * (mid + half))]


def count(f, I):
    k = sum(f[i] for i in I)
    return {"flagged": k, "total": len(I), "interval": interval(k, len(I))}


def paired(a, b, I):
    """Exact McNemar test on the same essays: could a gap this size be luck?"""
    x, y = sum(a[i] and not b[i] for i in I), sum(b[i] and not a[i] for i in I)
    n = x + y
    return min(1.0, 2 * sum(math.comb(n, k) for k in range(min(x, y) + 1)) / 2**n) if n else 1.0


def balanced(f, H, M):
    return (sum(f[i] for i in M) / len(M) + 1 - sum(f[i] for i in H) / len(H)) / 2


rows = []
for k in ["ask-first", GH, FS, "Hello-SimpleAI/chatgpt-detector-roberta", "openai-community/roberta-base-openai-detector"]:
    f = flags[k]
    r = {"id": k, "name": names[k], "machine": count(f, machine), "human": count(f, human), "learners": count(f, learners)}
    r["right"] = r["machine"]["flagged"] + r["human"]["total"] - r["human"]["flagged"]
    r["total"] = len(machine) + len(human)
    if k != "ask-first":
        r["p"] = {"human": paired(flags["ask-first"], f, human), "learners": paired(flags["ask-first"], f, learners),
                  "machine": paired(flags["ask-first"], f, machine)}
    rows.append(r)

# Was the rule only picked because it fits these essays? Pick the best rule on a random half, score it on the other half.
ids = list(S)
rules = {c: rule(c) for n in range(1, 5) for c in itertools.combinations(ids, n)}
rng, wins, held = random.Random(7), 0, []
for _ in range(200):
    h, m = rng.sample(human, len(human)), rng.sample(machine, len(machine))
    a, b = len(h) // 2, len(m) // 2
    best = max(rules, key=lambda c: balanced(rules[c], h[:a], m[:b]))
    wins += set(best) == {GH, FS}
    held.append(balanced(rules[best], h[a:], m[b:]))
split = {"runs": 200, "same_rule": wins, "held_out_balanced": round(sum(held) / len(held), 3), "all_essays_balanced": round(balanced(flags["ask-first"], human, machine), 3)}

out = {"source": "Liang et al. 2023, spike/data/all_data.json", "threshold": CUT, "essays": len(SETS), "detectors": rows, "split": split}
json.dump(out, open(os.path.join(HERE, "out", "bench.json"), "w"), indent=1)
L = [f"{len(SETS)} essays, cutoff {CUT}. In brackets: 95% interval in percent."]
for r in rows:
    f = lambda k: f"{r[k]['flagged']} of {r[k]['total']} {r[k]['interval']}"
    L.append(f"{r['name']}: machine essays caught {f('machine')}; real essays flagged {f('human')}; English learners flagged {f('learners')}; right {r['right']} of {r['total']}")
    if "p" in r:
        L.append("   Ask First against it, chance the gap is luck: " + ", ".join(f"{k} {v:.2g}" for k, v in r["p"].items()))
L.append(f"Half-and-half check, {split['runs']} random splits: the same rule was picked {wins} times; balanced accuracy on the unseen half {split['held_out_balanced']}, on all essays {split['all_essays_balanced']}")
open(os.path.join(HERE, "out", "bench.txt"), "w").write("\n".join(L) + "\n")
print("\n".join(L))
