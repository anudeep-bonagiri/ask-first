"""The larger test, step 2: every number the page claims, worked out from spike/out/scores.json. No models, a few seconds.

  python3 spike/claims.py     writes spike/out/bench.json and spike/out/bench.txt

First set, used to choose the rule: Liang et al. 2023. "Human" is the three sets of real essays. "Machine" is the four
sets GPT-3.5 wrote. The 91 real essays that GPT-4 polished are a mix and are left out of both. Second set, scored once
after the rule was chosen: GEDE, student essays against essays by GPT-4o-mini and Llama 3.3 70B. "Ask First" is our
rule: an essay is flagged only when GPTHero, Desklib and TMR all flag it."""
import itertools
import json
import math
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, "out", "scores.json")))
CUT, SETS, S = D["threshold"], D["sets"], D["scores"]
D2 = json.load(open(os.path.join(HERE, "out", "second.json")))
TRIED = json.load(open(os.path.join(HERE, "out", "tried.json")))["scores"]  # looked at and not used
GH, DL, TMR = "blueturboguy07/gpthero", "desklib/ai-text-detector-v1.01", "Oxidane/tmr-ai-text-detector"
OURS = (GH, DL, TMR)
human = [i for i, s in enumerate(SETS) if "_real_" in s]
machine = [i for i, s in enumerate(SETS) if "gpt3" in s]
learners = [i for i, s in enumerate(SETS) if s == "TOEFL_real_91"]
assert not any(x is None for v in S.values() for x in v), "a detector refused an essay: the totals below would not match"
flags = {k: [x >= CUT for x in v] for k, v in (S | TRIED).items()}
needs = lambda f, ids, n: [sum(col) >= n for col in zip(*(f[k] for k in ids))]  # flagged when at least n of these flag it
flags["ask-first"] = needs(flags, OURS, 3)
human2 = [i for i, s in enumerate(D2["sets"]) if s == "human"]
machine2 = [i for i, s in enumerate(D2["sets"]) if s == "machine"]
learners2 = [i for i in human2 if D2["l1"][i] and not D2["l1"][i].startswith("English")]
assert set(D2["scores"]) == set(S) and not any(x is None for v in D2["scores"].values() for x in v)
flags2 = {k: [x >= CUT for x in v] for k, v in D2["scores"].items()}
flags2["ask-first"] = needs(flags2, OURS, 3)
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
for k in ["ask-first", GH, DL, TMR, "fakespot-ai/roberta-base-ai-text-detection-v1", "Hello-SimpleAI/chatgpt-detector-roberta", "openai-community/roberta-base-openai-detector"]:
    f = flags[k]
    r = {"id": k, "name": names[k], "machine": count(f, machine), "human": count(f, human), "learners": count(f, learners)}
    r["right"] = r["machine"]["flagged"] + r["human"]["total"] - r["human"]["flagged"]
    r["total"] = len(machine) + len(human)
    g = flags2[k]
    q = r["second"] = {"machine": count(g, machine2), "human": count(g, human2), "learners": count(g, learners2)}
    q["right"], q["total"] = q["machine"]["flagged"] + len(human2) - q["human"]["flagged"], len(machine2) + len(human2)
    if k != "ask-first":
        q["p"] = {"human": paired(flags2["ask-first"], g, human2), "machine": paired(flags2["ask-first"], g, machine2)}
        r["p"] = {"human": paired(flags["ask-first"], f, human), "learners": paired(flags["ask-first"], f, learners),
                  "machine": paired(flags["ask-first"], f, machine)}
    rows.append(r)

# Was the rule only picked because it fits these essays? Pick the best rule on a random half, score it on the other half.
ids = [k for k in flags if k != "ask-first"]
rules = {(c, n): needs(flags, c, n) for size in (1, 2, 3) for c in itertools.combinations(ids, size) for n in {size, 2 if size == 3 else size}}
rng, wins, held = random.Random(7), 0, []
for _ in range(200):
    h, m = rng.sample(human, len(human)), rng.sample(machine, len(machine))
    a, b = len(h) // 2, len(m) // 2
    best = max(rules, key=lambda c: balanced(rules[c], h[:a], m[:b]))
    wins += set(best[0]) == set(OURS) and best[1] == 3
    held.append(balanced(rules[best], h[a:], m[b:]))
split = {"runs": 200, "rules": len(rules), "tried": len(ids), "same_rule": wins, "held_out_balanced": round(sum(held) / len(held), 3), "all_essays_balanced": round(balanced(flags["ask-first"], human, machine), 3)}

polished = [i for i in range(len(SETS)) if i not in set(human) | set(machine)]
out = {"source": "Liang et al. 2023, spike/data/all_data.json", "threshold": CUT, "essays": len(SETS), "second_source": "GEDE, scores in spike/out/second.json", "detectors": rows, "split": split, "polished": count(flags["ask-first"], polished)}
json.dump(out, open(os.path.join(HERE, "out", "bench.json"), "w"), indent=1)
L = [f"{len(SETS)} essays, cutoff {CUT}. In brackets: 95% interval in percent."]
for r in rows:
    f = lambda k: f"{r[k]['flagged']} of {r[k]['total']} {r[k]['interval']}"
    L.append(f"{r['name']}: machine essays caught {f('machine')}; real essays flagged {f('human')}; English learners flagged {f('learners')}; right {r['right']} of {r['total']}")
    q = r["second"]
    f = lambda k: f"{q[k]['flagged']} of {q[k]['total']} {q[k]['interval']}"
    L.append(f"   Second set, never used to choose: machine caught {f('machine')}; real flagged {f('human')}; not native English {f('learners')}; right {q['right']} of {q['total']}")
    if "p" in r:
        L.append("   Ask First against it, chance the gap is luck: " + ", ".join(f"{k} {v:.2g}" for k, v in r["p"].items()) + "; second set: " + ", ".join(f"{k} {v:.2g}" for k, v in q["p"].items()))
L.append(f"Half-and-half check, {split['rules']} rules from {split['tried']} detectors, {split['runs']} random splits: the same rule was picked {wins} times; balanced accuracy on the unseen half {split['held_out_balanced']}, on all essays {split['all_essays_balanced']}")
L.append(f"Real essays that GPT-4 polished, flagged by Ask First: {out['polished']['flagged']} of {out['polished']['total']}")
open(os.path.join(HERE, "out", "bench.txt"), "w").write("\n".join(L) + "\n")
print("\n".join(L))
