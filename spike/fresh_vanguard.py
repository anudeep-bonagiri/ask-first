"""Vanguard's score for many texts at once. The engine's own functions, called in its own order, minus the sentence-level
passes, which never reach the document score this project uses (see detect() in the engine: ai_probability comes from the
document logit and the style counts only).

  python spike/fresh_vanguard.py texts.json scores.json [slow]     writes scores-vanguard.json; "slow" also runs the unchanged
                                                                   engine on 400 of the texts and compares"""
import json
import random
import sys
import time

from detectors import Loaded

src, out = sys.argv[1], sys.argv[2].replace(".json", "-vanguard.json")
T = [t if isinstance(t, str) else t["text"] for t in json.load(open(src))]
L = Loaded()
st = L.gh_model._state
st["model"], st["device"] = st["model"].to("cuda"), "cuda"
L.models, L.desk = [], None
from litmus_engine import combiner, config, detect, model, segment  # noqa: E402  on the path once Loaded has run

t0, plans, wanted = time.time(), [], {}
for t in T:
    try:
        detect.validate(t)
    except detect.DetectError as e:
        assert e.code == "text_too_short", e.code
        plans.append(None)
        continue
    seg = t.replace("\r", " ")
    sents = segment.sentences(seg, segment.paragraphs(seg))
    plans.append((seg, sents, model.count_tokens([s.text for s in sents])))
    # Ask doc_logit which windows it wants, without scoring them yet.
    detect.doc_logit(*plans[-1], detect.Scorer(lambda ws: [wanted.setdefault(w, 0.0) for w in ws]))
windows = list(wanted)
print(f"{len(T)} texts, {sum(p is None for p in plans)} refused, {len(windows)} windows, {time.time() - t0:.0f} s", flush=True)
logit = {}
for i in range(0, len(windows), 4096):
    logit.update(zip(windows[i:i + 4096], model.score_logits(windows[i:i + 4096])))
    print("windows", len(logit), f"{time.time() - t0:.0f} s", flush=True)
known = lambda ws: [logit[w] for w in ws]
got = [None if p is None else round(combiner.calibrate(combiner.score(t, detect.doc_logit(*p, detect.Scorer(known))[0])), 4) for t, p in zip(T, plans)]
json.dump(got, open(out, "w"))
print(f"done in {time.time() - t0:.0f} s", flush=True)
if "slow" in sys.argv:
    ids = random.Random(3).sample(range(len(T)), 400)
    d = [(got[i], L.gpthero(T[i])) for i in ids]
    assert all((a is None) == (b is None) for a, b in d)
    print(f"unchanged engine on {len(d)} of the same texts: biggest difference {max(abs(a - b) for a, b in d if a is not None):.4f}, flags changed {sum((a >= .5) != (b >= .5) for a, b in d if a is not None)}", flush=True)
