"""The fresh test, step 4: count. No models. The plan is docs/FRESH_TEST.md.

  python3 spike/fresh_count.py FOLDER     packs FOLDER/scores-NAME.json, one per detector, into spike/out/fresh-scores.json.gz (scores and ids, no essays), then counts
  python3 spike/fresh_count.py            only counts, from the files in this repo. Writes spike/out/fresh.json"""
import gzip
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
PACKED = os.path.join(OUT, "fresh-scores.json.gz")
CUT = 0.5
NAMES = {"ask-first": "Ask First", "vanguard": "Vanguard", "desklib": "Desklib", "tmr": "TMR", "fakespot": "Fakespot", "hc3": "HC3", "openai": "OpenAI 2019"}
D = json.load(open(os.path.join(OUT, "fresh-picked.json")))
TEXTS = [dict(zip(D["columns"], t)) for t in D["texts"]]

if len(sys.argv) > 1:
    number = {t["id"]: i for i, t in enumerate(TEXTS)}
    order = [k for k in NAMES if k != "ask-first"]
    scores = {k: json.load(open(os.path.join(sys.argv[1], f"scores-{k}.json"))) for k in order}
    cut = json.load(open(os.path.join(sys.argv[1], "fresh-texts.json")))
    assert all(len(scores[k]) == len(cut) for k in order)
    rows = [[number[c["id"]], c["piece"], *(scores[k][i] for k in order)] for i, c in enumerate(cut)]
    with gzip.GzipFile(PACKED, "wb", mtime=0) as f:
        f.write(json.dumps({"columns": ["text", "piece", *order], "rows": rows}, separators=(",", ":")).encode())

P = json.load(gzip.open(PACKED))
order = P["columns"][2:]
essays, paragraphs = {}, {}  # text number -> {rule: score}, and -> [{rule: score}, ...]
for n, piece, *s in P["rows"]:
    row = dict(zip(order, s))
    trio = [row["vanguard"], row["desklib"], row["tmr"]]
    row["ask-first"] = None if None in trio else min(trio)
    if piece < 0:
        essays[n] = row
    else:
        paragraphs.setdefault(n, []).append(row)
assert set(essays) == set(range(len(TEXTS)))


def tally(values):
    """values: one score, or None for a refusal, per text."""
    given = [v for v in values if v is not None]
    k, n = sum(v >= CUT for v in given), len(given)
    r = {"flagged": k, "total": n, "refused": len(values) - n}
    if n:  # 95% Wilson interval, in percent
        z, p = 1.96, k / n
        d, mid = 1 + z * z / n, p + z * z / 2 / n
        half = z * math.sqrt(p * (1 - p) / n + z * z / 4 / n / n)
        r["interval"] = [round(100 * (mid - half) / d, 1), round(100 * (mid + half) / d, 1)]
    return r


def group(ids):
    """The three ways to count, for our rule and each detector alone."""
    return {
        "texts": len(ids),
        "essays": {k: tally([essays[i][k] for i in ids]) for k in NAMES},
        "paragraphs": {k: tally([p[k] for i in ids for p in paragraphs.get(i, [])]) for k in NAMES},
        "any_paragraph": {k: tally([max((p[k] for p in paragraphs.get(i, []) if p[k] is not None), default=None) for i in ids]) for k in NAMES},
    }


pick = lambda f: [i for i, t in enumerate(TEXTS) if f(t)]
groups = {
    "human": pick(lambda t: t["kind"] == "human" and t["sample"]),
    "learners": pick(lambda t: t["kind"] == "human" and t["learner"]),
    "not_learners": pick(lambda t: t["kind"] == "human" and t["sample"] and not t["learner"]),
    "machine": pick(lambda t: t["kind"] in ("machine-2026", "machine-2023")),
    "machine_2026": pick(lambda t: t["kind"] == "machine-2026"),
    "machine_2023": pick(lambda t: t["kind"] == "machine-2023"),
    "styled": pick(lambda t: t["kind"] == "machine-styled"),
}
G = {g: group(ids) for g, ids in groups.items()}
makers = dict.fromkeys(TEXTS[i]["from"] for i in groups["machine"] + groups["styled"])
by_model = {m: {lv: {k: group(pick(lambda t: t["from"] == m))[lv][k] for k in ("ask-first",)}["ask-first"] for lv in ("essays", "paragraphs")} for m in makers}
right = {lv: {k: G["machine"][lv][k]["flagged"] + G["human"][lv][k]["total"] - G["human"][lv][k]["flagged"] for k in NAMES} for lv in ("essays", "paragraphs")}
of = {lv: {k: G["machine"][lv][k]["total"] + G["human"][lv][k]["total"] for k in NAMES} for lv in ("essays", "paragraphs")}
json.dump({"plan": "docs/FRESH_TEST.md", "threshold": CUT, "names": NAMES, "groups": G, "right": right, "right_of": of, "by_model": by_model}, open(os.path.join(OUT, "fresh.json"), "w"), indent=1)

for g in G:
    print(f"\n{g}: {G[g]['texts']} texts")
    for lv in ("essays", "paragraphs", "any_paragraph"):
        print("  " + lv + ": " + "; ".join(f"{NAMES[k]} {r['flagged']} of {r['total']}" + (f" ({r['refused']} refused)" if r["refused"] else "") for k, r in G[g][lv].items()))
    print("  Ask First intervals:", {lv: G[g][lv]["ask-first"].get("interval") for lv in ("essays", "paragraphs", "any_paragraph")})
print("\nright:", {lv: {NAMES[k]: f"{right[lv][k]} of {of[lv][k]}" for k in NAMES} for lv in right})
print("by model, Ask First:", {m: f"{v['essays']['flagged']} of {v['essays']['total']}, paragraphs {v['paragraphs']['flagged']} of {v['paragraphs']['total']}" for m, v in by_model.items()})
