"""The fresh test, step 1: pick the texts. No scores here. The plan is docs/FRESH_TEST.md.

  python spike/fresh_pick.py FOLDER     FOLDER holds the downloads listed in the plan. Needs pandas and pyarrow.

Writes FOLDER/fresh-raw.json (the texts, never committed) and spike/out/fresh-picked.json (ids and counts only)."""
import csv
import hashlib
import json
import os
import random
import re
import sqlite3
import sys
from collections import Counter, defaultdict

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
IN = sys.argv[1]
SEED, HUMANS, PER_MODEL, STYLED = 20261225, 4000, 200, 500
RUN, SHARE = 12, 0.10  # an essay is left out when 10% of its 12-word runs are in one text a detector or an earlier test has used
csv.field_size_limit(10**9)
at = lambda *p: os.path.join(IN, *p)
rows = lambda f: list(csv.DictReader(open(f, newline="", encoding="utf-8-sig")))
tag = lambda t: hashlib.sha256(t.encode()).hexdigest()[:12]


def runs(text):
    w = re.findall(r"[a-z]+", (text or "").lower())
    return {hash(tuple(w[i:i + RUN])) for i in range(len(w) - RUN + 1)}


# Real essays: PERSUADE 2.0, all of it.
P = [r for f in ("train", "validation", "test") for r in rows(at("persuade", f + ".csv"))]
P.sort(key=lambda r: (r["essay_id_comp"], tag(r["full_text"])))
mine, where = [runs(r["full_text"]) for r in P], defaultdict(list)
for i, s in enumerate(mine):
    for h in s:
        where[h].append(i)


def seen_in(texts):
    """Which PERSUADE essays are, whole or in part, inside one of these texts."""
    out = set()
    for t in texts:
        for i, k in Counter(i for h in runs(t) for i in where.get(h, ())).items():
            if k >= SHARE * len(mine[i]):
                out.add(i)
    return out


dactyl = pd.concat([pd.read_parquet(at("dactyl", f + ".parquet"), columns=["text", "domain"]) for f in ("train", "validation", "test")])
used = {
    "ELLIPSE, which Vanguard was trained on": seen_in(
        [r["full_text"] for f in ("train.csv", "ELLIPSE_Final_github_test.csv") for r in rows(at("ellipse", f))]
        + [r["Text"] for r in rows(at("ellipse", "ellipsis_raw_rater_scores_anon_all_essay.csv"))]),
    "DACTYL student essays, which Vanguard was trained on": seen_in(dactyl.text[dactyl.domain == "student_essays"]),
    "GEDE, our second test": seen_in(t for (t,) in sqlite3.connect(at("gede", "database.db")).execute("select answer from answers where is_human")),
    "Liang et al. 2023, where the rule was chosen": seen_in(r["text"] for r in json.load(open(os.path.join(HERE, "data", "all_data.json")))),
}
out = set().union(*used.values())
free = [i for i in range(len(P)) if i not in out]
learner = lambda i: P[i]["ell_status"] == "Yes"
rng = random.Random(SEED)
sample = set(rng.sample(free, HUMANS))
picked = [
    {"id": f"{P[i]['essay_id_comp']}-{tag(P[i]['full_text'])}", "kind": "human", "sample": i in sample, "learner": learner(i), "from": "PERSUADE 2.0", "prompt": P[i]["prompt_name"], "text": P[i]["full_text"]}
    for i in free if i in sample or learner(i)
]

# Machine essays by this year's models: all 600 of them.
for r in rows(at("tells", "ai_essays.csv")):
    picked.append({"id": r["id"], "kind": "machine-2026", "from": r["model"], "prompt": r["prompt_name"], "text": r["text"]})

# Machine essays by the models of 2023: 200 from each of eight. The two Claude sets are out, their page states no license.
FAMILY = {"chat_gpt_moth": "ChatGPT", "radek_500": "ChatGPT", "radekgpt4": "GPT-4", "kingki19_palm": "PaLM", "palm-text-bison1": "PaLM", "llama2_chat": "Llama 2 chat",
          "NousResearch/Llama-2-7b-chat-hf": "Llama 2 chat", "llama_70b_v1": "Llama 2 70B", "falcon_180b_v1": "Falcon 180B", "mistral7binstruct_v1": "Mistral 7B",
          "mistral7binstruct_v2": "Mistral 7B", "mistralai/Mistral-7B-Instruct-v0.1": "Mistral 7B", "cohere-command": "Cohere Command"}
D = pd.read_parquet(at("daigt", "v2.parquet"), columns=["text", "label", "prompt_name", "source"])
D = D[(D.label == 1) & D.source.isin(list(FAMILY))].drop_duplicates("text")
for fam in sorted(set(FAMILY.values())):
    d = sorted(D[D.source.map(FAMILY) == fam].itertuples(), key=lambda r: tag(r.text))
    for r in rng.sample(d, min(PER_MODEL, len(d))):
        picked.append({"id": f"{r.source}-{tag(r.text)}", "kind": "machine-2023", "from": fam, "prompt": r.prompt_name, "text": r.text})

# Kept apart: Llama models trained on PERSUADE itself, so they write like these students.
M = sorted(pd.read_csv(at("magic.csv")).drop_duplicates("text").itertuples(), key=lambda r: tag(r.text))
for r in rng.sample(M, STYLED):
    picked.append({"id": f"{r.source}-{tag(r.text)}", "kind": "machine-styled", "from": "Llama trained on PERSUADE", "prompt": r.prompt_name, "text": r.text})

assert len({p["id"] for p in picked}) == len(picked)
json.dump(picked, open(at("fresh-raw.json"), "w"))
count = {
    "corpus": len(P), "learners_in_corpus": sum(map(learner, range(len(P)))),
    "left_out": {k: {"essays": len(v), "learners": sum(map(learner, v))} for k, v in used.items()}, "left_out_in_all": len(out), "learners_left_out_in_all": sum(map(learner, out)),
    "human_sample": sum(p.get("sample", False) for p in picked), "learners": sum(p.get("learner", False) for p in picked),
    "learners_in_sample": sum(p.get("learner", False) and p["sample"] for p in picked), "by_source": dict(Counter(p["from"] for p in picked if p["kind"] != "human")),
}
files = {f: hashlib.sha256(open(at(f), "rb").read()).hexdigest() for f in ("persuade/train.csv", "persuade/validation.csv", "persuade/test.csv", "tells/ai_essays.csv", "daigt/v2.parquet", "magic.csv")}
COLS = ["id", "kind", "from", "sample", "learner"]
with open(os.path.join(HERE, "out", "fresh-picked.json"), "w") as f:
    f.write(json.dumps({"seed": SEED, "counts": count, "files_sha256": files, "columns": COLS}, indent=1)[:-2] + ',\n "texts": [\n')
    f.write(",\n".join(json.dumps([p.get(c, False) for c in COLS], separators=(",", ":")) for p in picked) + "\n]}\n")
print(json.dumps(count, indent=1), len(picked), "texts")
