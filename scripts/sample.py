"""Build lib/sample.json: the sample case shown on the first screen.

Texts: the same public texts spike/run.py --public scored (Liang et al. 2023, MIT).
Scores: read from the recorded run in spike/out/public.txt. Nothing is scored or invented here.

  python3 scripts/sample.py
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "spike"))
from run import public_texts  # noqa: E402
from detectors import ALL  # noqa: E402

WARNING = {d["id"]: d["warning"] for d in ALL}

KEYS = ["learners", "college", "machine"]
texts = public_texts()
log = open(os.path.join(ROOT, "spike", "out", "public.txt")).read()

threshold = float(re.search(r"machine score is ([\d.]+) or more", log).group(1))
detectors = []
for name, model, license_, body in re.findall(r"\n(.+?)  \[(.+?)\]  license: (.+?)\n((?:  .*\n)+)", log):
    rows = re.findall(r"  flagged (\d+) of (\d+)  .*\n\s+((?:(?:\d\.\d\d|short) ?)+)", body)
    assert len(rows) == len(texts), (name, rows)
    scores = {}
    for key, (_, ps), (flagged, total, line) in zip(KEYS, texts, rows):
        s = [None if x == "short" else float(x) for x in line.split()]
        assert len(s) == len(ps) and sum(x is not None for x in s) == int(total), (name, key)
        scores[key] = {"flagged": int(flagged), "total": int(total), "scores": s}
    detectors.append({"name": name, "id": model, "license": license_.strip(), "warning": WARNING[model], **scores})
assert [d["id"] for d in detectors] == [d["id"] for d in ALL]

out = {
    "source": "spike/out/public.txt",
    "threshold": threshold,
    "detectors": detectors[:4],  # the four lanes of the chart
    "more": detectors[4:],  # only used by our own check, shown in the tables
    "paragraphs": {key: ps for key, (_, ps) in zip(KEYS, texts)},
}
path = os.path.join(ROOT, "lib", "sample.json")
json.dump(out, open(path, "w"), indent=1, ensure_ascii=False)
print("wrote", path, {k: len(v) for k, v in out["paragraphs"].items()})
