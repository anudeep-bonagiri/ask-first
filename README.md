# Ask First

For teachers: before you accuse a student of using AI, test the detector on their own writing and get five questions to ask.

This file describes only what runs today.

## What runs

- **Four open detectors, scored per paragraph.** `space/detectors.py` loads four open detectors and gives each paragraph a machine score from 0 to 1. A paragraph counts as flagged at 0.5 or more.
  - `openai-community/roberta-base-openai-detector` (MIT). Its own model card says not to use it for "grave allegations of academic misconduct".
  - `Hello-SimpleAI/chatgpt-detector-roberta` (no license stated on its card).
  - `fakespot-ai/roberta-base-ai-text-detection-v1` (Apache-2.0).
  - [GPTHero](https://github.com/blueturboguy07/gpthero) (MIT, December 2026). Its detector code is copied unchanged into `space/gpthero/` with its license. It runs the open Vanguard model (`ShantanuT01/vanguard-ai-text-detector`, MIT) plus nine writing-style counts. It refuses text under 250 characters, and the page says "too short" instead of counting that as cleared. We did not build this detector. Its rewriting tool is not included.
- **A 749-essay test of all four.** `spike/bench.py` scores every essay in the Liang et al. 2023 data. Results are in `spike/out/bench.txt` and on the page. The machine essays are from GPT-3.5, so it says nothing about newer models.
- **A recorded run on public essays.** `spike/run.py --public` scores real essays by English learners and a GPT-3.5 essay from Liang et al. 2023 (`spike/data/all_data.json`, MIT). The output of the last run is in `spike/out/public.txt` and in `docs/PROOF.md`.
- **A detector host.** `spike/server.py` serves the same four detectors over HTTP (`POST /score`).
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
