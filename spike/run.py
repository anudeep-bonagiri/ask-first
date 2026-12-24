"""Spike: score every paragraph of human and machine texts with six open detectors and print the table.

  python spike/run.py            needs ANTHROPIC_API_KEY, adds a Claude control essay (one API call)
  python spike/run.py --public   no key: public human and machine essays only

Public texts come from Liang et al. 2023, "GPT detectors are biased against non-native English
writers" (MIT license), file spike/data/all_data.json.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
MIN_WORDS = 30
CONTROL_PROMPT = (
    "Write a personal essay of about 350 words in five paragraphs about a setback you faced "
    "in high school and what you learned from it. Plain text only, blank line between paragraphs."
)
CLAUDE_MODEL = "claude-haiku-5-5"


def paragraphs(text):
    """Split on line breaks. A block over 180 words is cut at sentence ends into pieces of about 100 words."""
    out = []
    for block in re.split(r"\n+", text):
        words = block.split()
        if len(words) <= 180:
            out.append(block.strip())
            continue
        piece = []
        for sentence in re.split(r"(?<=[.!?])\s+", block.strip()):
            piece.append(sentence)
            if sum(len(s.split()) for s in piece) >= 100:
                out.append(" ".join(piece))
                piece = []
        if piece:
            out.append(" ".join(piece))
    return [p for p in out if len(p.split()) >= MIN_WORDS]


def public_texts():
    data = json.load(open(os.path.join(HERE, "data", "all_data.json")))
    by = lambda dom: [r["text"] for r in data if r["domain"] == dom]
    toefl = [t for t in by("TOEFL_real_91") if len(t.split()) >= MIN_WORDS][:8]
    college = by("CollegeEssay_real_70")[0]
    gpt = next(t for t in by("CollegeEssay_gpt3_31") if len(paragraphs(t)) >= 5)
    return [
        ("Human: 8 real TOEFL essays, 8 English learners (first 8 in file)", toefl),
        ("Human: 1 real college essay, cut into pieces (first in file)", paragraphs(college)),
        ("Machine: 1 GPT-3.5 college essay (first in file with 5+ paragraphs)", paragraphs(gpt)),
    ]


def claude_essay(key):
    body = json.dumps(
        {"model": CLAUDE_MODEL, "max_tokens": 900, "thinking": {"type": "disabled"}, "messages": [{"role": "user", "content": CONTROL_PROMPT}]}
    ).encode()
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=body,
        headers={"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return next(b["text"] for b in json.load(r)["content"] if b["type"] == "text")
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            sys.exit("ANTHROPIC_API_KEY was refused by the Claude API (wrong or expired key).")
        sys.exit(f"Claude API error {e.code}.")
    except OSError as e:
        sys.exit(f"Could not reach the Claude API: {e}")


def main():
    public_only = "--public" in sys.argv
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not public_only and not key:
        sys.exit("ANTHROPIC_API_KEY is not set. Set it, or run with --public for the part that needs no key.")

    texts = public_texts()
    if not public_only:
        t0 = time.time()
        essay = claude_essay(key)
        print(f"Claude control essay ({CLAUDE_MODEL}): {len(essay.split())} words in {time.time() - t0:.1f}s")
        texts.append((f"Machine: Claude control essay ({CLAUDE_MODEL}), written just now", paragraphs(essay)))
    else:
        print("Claude control essay: skipped, --public run. Needs ANTHROPIC_API_KEY.")

    sys.path.insert(0, HERE)
    from detectors import ALL, THRESHOLD, Loaded

    t0 = time.time()
    loaded = Loaded()
    load_s = time.time() - t0
    print(f"Loaded {len(ALL)} detectors in {load_s:.1f}s: {loaded.load_seconds}")

    flat = [p for _, ps in texts for p in ps]
    t0 = time.time()
    first = loaded.score(flat)
    cold_s = time.time() - t0
    t0 = time.time()
    second = loaded.score(flat)
    warm_s = time.time() - t0

    problems = []
    print(f"\nA paragraph is flagged when the machine score is {THRESHOLD} or more. Paragraphs under {MIN_WORDS} words are left out.")
    for d in ALL:
        s1, s2 = first[d["id"]], second[d["id"]]
        if [x is None for x in s1] != [x is None for x in s2]:
            problems.append(f"{d['id']} refused different paragraphs on the second run")
        drift = max(abs(a - b) for a, b in zip(s1, s2) if a is not None and b is not None)
        given = [x for x in s1 if x is not None]
        print(f"\n{d['name']}  [{d['id']}]  license: {d['license']}")
        print(f"  score range over {len(given)} paragraphs: {min(given):.4f} to {max(given):.4f}; largest change between two runs: {drift:.4f}")
        if max(given) - min(given) < 0.001:
            problems.append(f"{d['id']} gave the same score on every paragraph")
        if drift > 0.001:
            problems.append(f"{d['id']} changed between runs by {drift}")
        i = 0
        for label, ps in texts:
            s = s1[i : i + len(ps)]
            i += len(ps)
            ok = [x for x in s if x is not None]
            print(f"  flagged {sum(x >= THRESHOLD for x in ok)} of {len(ok)}  {label}")
            print("      " + " ".join("short" if x is None else f"{x:.2f}" for x in s))

    print(f"\nTiming: {len(flat)} paragraphs x {len(ALL)} detectors. First pass {cold_s:.1f}s, second pass {warm_s:.1f}s. Vercel limit is 300s.")
    if warm_s > 300:
        problems.append("warm run is over 300s")
    if problems:
        print("\nKILL CHECK FAILED: " + "; ".join(problems))
        sys.exit(1)
    print(f"\nKill checks passed: {len(ALL)} detectors loaded, scores differ by paragraph, same scores on a second run, warm run under 300s.")
    print("This says nothing yet about a hosted run. Laptop-class hardware only.")


if __name__ == "__main__":
    main()
