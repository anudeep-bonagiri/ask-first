# Ask First

For teachers: before you accuse a student of using AI, test the detector on their own writing and get five questions to ask.

This file describes only what runs today.

## What runs

- **Six open detectors, scored per paragraph.** `space/detectors.py` loads six open detectors and gives each paragraph a machine score from 0 to 1. A paragraph counts as flagged at 0.5 or more.
  - `openai-community/roberta-base-openai-detector` (MIT). Its own model card says not to use it for "grave allegations of academic misconduct".
  - `Hello-SimpleAI/chatgpt-detector-roberta` (no license stated on its card).
  - `fakespot-ai/roberta-base-ai-text-detection-v1` (Apache-2.0).
  - Vanguard, run through [GPTHero](https://github.com/blueturboguy07/gpthero) (MIT, December 2026). The page shows it under the name of the model it runs. Its detector code is copied unchanged into `space/gpthero/` with its license. It runs the open Vanguard model (`ShantanuT01/vanguard-ai-text-detector`, MIT) plus nine writing-style counts. It refuses text under 250 characters, and the page says "too short" instead of counting that as cleared. Its rewriting tool is not included.
  - [Desklib](https://huggingface.co/desklib/ai-text-detector-v1.01) (MIT).
  - [TMR](https://huggingface.co/Oxidane/tmr-ai-text-detector) (MIT).
- **Ask First's own check.** A paragraph counts as flagged by Ask First only when Vanguard, Desklib and TMR all flag it (`agreeScores` in `lib/core.ts`).
- **A fresh test, planned before it ran.** On 4,000 student essays I didn't choose the rule on, Ask First wrongly flags 49, and 14 of 1,187 by English learners. It catches 2,126 of 2,200 machine essays.
  - The page scores paragraphs. There it wrongly flags 1,245 of 15,737 real ones, so 910 of 3,907 real essays get at least one wrong flag. It catches 10,030 of 10,530 machine paragraphs.
  - It's weaker on newer models (550 of 600 essays from 2026) and on models trained to write like these students (354 of 500).
  - Before I scored anything, I left out 1,159 essays that Vanguard's training data or my earlier tests may hold. The plan, the data, the licenses and every count are in [docs/FRESH_TEST.md](docs/FRESH_TEST.md). `node spike/fresh_check.mjs` counts it all again.
- **Two earlier essay tests.** `spike/claims.py` works out these numbers (`spike/out/bench.txt`).
  - I compared 213 rules from nine open detectors on 658 essays from Liang et al. 2023 and picked one. It gets 609 right. The best single detector gets 581. It wrongly flags 39 of 306 real essays instead of 74, and misses 10 of 352 machine essays instead of 3.
  - It also flags 90 of the 91 real essays in that set that GPT-4 had polished, so it cannot tell a polished essay from a machine one.
  - Then I ran it on 1,028 essays from [GEDE](https://github.com/lukasgehring/Assessing-LLM-Text-Detection-in-Educational-Contexts) (CC BY-NC-SA 4.0; only scores are in this repo, not the essays). It catches all 514 by GPT-4o mini and Llama 3.3, and wrongly flags 1 of 514 real student essays. The best single detector wrongly flags 33. This set is easy: Desklib alone, at a stricter cutoff picked afterwards, gets all of them right. GEDE also draws on 402 argument essays that need their own download, and I did not score those.
  - The page scores paragraphs, so `spike/paragraphs.py` tests the same rule on paragraphs. The plan was committed before the run (`63755d9`). It cuts the 658 essays the way the page does and changes nothing. Ask First wrongly flags 79 of 713 real paragraphs and catches 496 of 515 machine ones. Vanguard alone wrongly flags 162 of the same 713. The 53 paragraphs Vanguard refuses as too short are not counted. These are the essays the rule was chosen on. The fresh test above is the one on new writing.
  - Limits: the sets are public, so a detector may have seen some of them in training. No paid detector was tested.
- **Twelve famous old texts.** `spike/famous.mjs` runs the US Constitution, Lincoln, Jane Austen and nine others through the same six detectors. The list was committed before the run (`c8ca484`). Five of the six flag at least one passage of the Constitution. OpenAI's 2019 GPT-2 detector accuses 6 of the 12, the worst detector 9, Ask First 1 (Genesis). The detectors have surely seen these texts in training, so this shows how they misfire. It is not an accuracy test.
- **A recorded run on public essays.** `spike/run.py --public` scores real essays by English learners and a GPT-3.5 essay from Liang et al. 2023 (`spike/data/all_data.json`, MIT). The output of the last run is in `spike/out/public.txt` and in `docs/PROOF.md`.
- **A detector host.** `spike/server.py` serves the same six detectors over HTTP (`POST /score`).
- **The first screen.** Real paragraphs from the recorded run, face down on a scale at the scores four of the detectors gave them. Drag the bar and let go, or press "See who wrote them", and the slips turn over: the big line counts how many of the paragraphs called machine-written were written by people. Every count is worked out from the recorded scores.
- **Your own texts.** Below that, a teacher pastes the flagged essay, writing they watched the student do, and the assignment prompt. It opens with how often the detectors flagged the writing the teacher watched, then shows a table of flagged counts per detector, a list of what was left out, and a one-page print plan.
- **Messy pastes.** Lines broken by a PDF are joined again, a name or a class at the top is left out, and a long essay goes to the detectors 50 paragraphs at a time. Text that is not English, or the same text in both boxes, gets no score and a reason.
- **The quote check.** Every question must quote a sentence that is in the essay word for word, or code drops it and lists it on screen. Questions about files or timestamps, and questions that accuse, are dropped too.

## What it depends on, and what is not done

- Scoring runs on a free Hugging Face Space (`space/`), set with `DETECTOR_URL`. It sleeps when nobody uses it, and the first check after that took about 40 seconds. If the Space is asleep, the page says so once you start to paste. If it does not answer, or `DETECTOR_URL` is not set, the page says there are no scores and shows none.
- The Claude control essay and the essay questions need `ANTHROPIC_API_KEY`. Without it the page says Claude is switched off, and the plan shows only the fixed first question.
- No teacher has used it with a real student yet, and no paid detector was tested.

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

It never says guilty or not guilty, never grades an answer, and stores nothing. The text you paste does go to the detector host on Hugging Face and to Anthropic, and the form says so. The result line is about the detectors, not the student.
