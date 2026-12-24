# Ask First

For teachers: before you accuse a student of using AI, test the detector on their own writing and get five questions to ask.

This file describes only what runs today.

## What runs

- **Six open detectors, scored per paragraph.** `space/detectors.py` loads six open detectors and gives each paragraph a machine score from 0 to 1. A paragraph counts as flagged at 0.5 or more.
  - `openai-community/roberta-base-openai-detector` (MIT). Its own model card says not to use it for "grave allegations of academic misconduct".
  - `Hello-SimpleAI/chatgpt-detector-roberta` (no license stated on its card).
  - `fakespot-ai/roberta-base-ai-text-detection-v1` (Apache-2.0).
  - [GPTHero](https://github.com/blueturboguy07/gpthero) (MIT, December 2026). Its detector code is copied unchanged into `space/gpthero/` with its license. It runs the open Vanguard model (`ShantanuT01/vanguard-ai-text-detector`, MIT) plus nine writing-style counts. It refuses text under 250 characters, and the page says "too short" instead of counting that as cleared. Its rewriting tool is not included.
  - [Desklib](https://huggingface.co/desklib/ai-text-detector-v1.01) (MIT).
  - [TMR](https://huggingface.co/Oxidane/tmr-ai-text-detector) (MIT).
- **Ask First's own check.** A paragraph counts as flagged by Ask First only when GPTHero, Desklib and TMR all flag it (`agreeScores` in `lib/core.ts`).
- **Two essay tests.** `spike/claims.py` works out every number the page claims (`spike/out/bench.txt`).
  - We compared 213 rules from nine open detectors on 658 essays from Liang et al. 2023 and picked one. It gets 609 right. The best single detector gets 581. It wrongly flags 39 of 306 real essays instead of 74, and misses 10 of 352 machine essays instead of 3.
  - Then we ran it once on 1,028 essays it had never seen, from [GEDE](https://github.com/lukasgehring/Assessing-LLM-Text-Detection-in-Educational-Contexts). It gets 1,027 right: it catches all 514 by GPT-4o mini and Llama 3.3, and wrongly flags 1 of 514 real student essays. The best single detector wrongly flags 33 while catching all 514. We keep only the scores in this repo, not the essays.
  - Limits: whole essays, not paragraphs. Both sets are public, so a detector may have seen some of them in training. No paid detector was tested.
- **A recorded run on public essays.** `spike/run.py --public` scores real essays by English learners and a GPT-3.5 essay from Liang et al. 2023 (`spike/data/all_data.json`, MIT). The output of the last run is in `spike/out/public.txt` and in `docs/PROOF.md`.
- **A detector host.** `spike/server.py` serves the same six detectors over HTTP (`POST /score`).
- **One screen.** A Next.js page where a teacher pastes the flagged essay, writing they watched the student do, and the assignment prompt. It shows a table of flagged counts per detector, one plain result line built from those counts, a list of what was left out, and a one-page print plan.
- **The quote check.** Every question must quote a sentence that is in the essay word for word, or code drops it and lists it on screen. Questions about files or timestamps, and questions that accuse, are dropped too.

## What is not connected yet

- Scoring runs on a free Hugging Face Space (`space/`), set with `DETECTOR_URL`. It sleeps when nobody uses it, and the first check after that took about 40 seconds. Without `DETECTOR_URL` the screen says "not connected" and shows no scores.
- The Claude control essay and the essay questions need `ANTHROPIC_API_KEY`. Until then the screen says "not connected" and the plan shows only the fixed first question.

## Run it

```sh
npm install
npm test          # core logic
npm run dev       # the screen, on http://localhost:3000
```

Detectors (downloads about 3 GB of models on first run):

```sh
python3 -m venv spike/.venv && spike/.venv/bin/pip install -r spike/requirements.txt
spike/.venv/bin/python spike/run.py --public   # prints the table, needs no key
npm run detectors                              # detector host on port 7860
DETECTOR_URL=http://localhost:7860 npm run dev
```

## What it never does

It never says guilty or not guilty, never grades an answer, and stores nothing. The result line is about the detectors, not the student.
