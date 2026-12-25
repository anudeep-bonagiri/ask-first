"""The five plain models on many texts. Same models, same cleaning, same limits as score() in space/detectors.py. Only the
batches differ: texts of a like length go together, many at a time. spike/fresh_same.py checks that this changes nothing.

  python spike/fresh_five.py texts.json scores.json [name ...]     writes scores-NAME.json for each named detector"""
import json
import sys
import time

from detectors import ALL, Loaded, _mod

SHORT = dict(zip([d["id"] for d in ALL], ["openai", "hc3", "fakespot", "vanguard", "desklib", "tmr"], strict=True))
src, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]
T = [_mod.clean_text(t if isinstance(t, str) else t["text"]) for t in json.load(open(src))]
L = Loaded()
torch = L.torch
L.gh_model._state["model"] = None
jobs = [(SHORT[s["id"]], tok, m, 512, lambda b, m=m, ai=ai: torch.softmax(m(**b).logits, dim=-1)[:, ai]) for s, tok, m, ai in L.models]
jobs.append(("desklib", L.desk_tok, L.desk, 768, lambda b, m=L.desk: torch.sigmoid(m(b["input_ids"], b["attention_mask"]))[:, 0]))
for name, tok, model, most, run in jobs:
    if name not in names:
        continue
    model.to("cuda")
    t0, long = time.time(), [min(len(x), most) for x in tok(T, truncation=True, max_length=most)["input_ids"]]
    order, got, i = sorted(range(len(T)), key=lambda k: long[k]), [None] * len(T), 0
    while i < len(order):
        j = i + 1
        while j < len(order) and j - i < 128 and long[order[j]] * (j - i + 1) <= 12288:
            j += 1
        batch = tok([T[k] for k in order[i:j]], truncation=True, max_length=most, padding=True, return_tensors="pt").to("cuda")
        with torch.inference_mode():
            for k, x in zip(order[i:j], run(batch).tolist()):
                got[k] = round(x, 4)
        if i // 8000 != j // 8000:
            print(name, j, "of", len(T), f"{time.time() - t0:.0f} s", flush=True)
        i = j
    json.dump(got, open(out.replace(".json", f"-{name}.json"), "w"))
    print(name, "done", f"{time.time() - t0:.0f} s", flush=True)
    model.to("cpu")
    torch.cuda.empty_cache()
