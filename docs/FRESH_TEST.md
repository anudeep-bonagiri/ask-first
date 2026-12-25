# Fresh test: the rule on student writing it was not chosen on

Written and committed on December 25, 2026, before any of these texts was scored. The results go at the bottom, whatever they are.

## Why

The rule was picked on 658 essays from Liang et al. 2023. The numbers on the page (39 of 306 real essays wrongly flagged, 79 of 713 real paragraphs) come from the same essays. This test uses other essays.

## What stays the same

- **The rule:** a text is flagged only when Vanguard, Desklib and TMR all give it 0.5 or more.
- **The cutoff:** 0.5 for every detector.
- **The code:** the page's own detector code (`space/detectors.py`) and the page's own way of cutting an essay (`splitParagraphs` in `lib/core.ts`). Paragraphs under 30 words are left out.
- Nothing gets changed after the scores are in.

## The real essays

[PERSUADE 2.0](https://github.com/scrosseye/persuade_corpus_2.0) (CC BY 4.0): 25,996 essays by US students in grades 6 to 12. Its first part was published for a Kaggle contest in December 2021, before ChatGPT came out in November 2022. The set says which writers are English learners.

I checked what each detector was trained on.

| Detector | Trained on, as its makers say | Is this set fair to it? |
|---|---|---|
| Vanguard (in our rule) | DACTYL, LLMTrace and MAGA-Bench. DACTYL holds the ELLIPSE essays by English learners. | Only after a cut. 1,048 of the 2,244 English learner essays in PERSUADE are also in ELLIPSE. I leave them out. |
| Desklib (in our rule) | RAID | Yes. RAID has no student essays. |
| TMR (in our rule) | RAID | Yes |
| Fakespot | 14 sets. One is `dmitva/human_ai_generated_text`. | **No.** I looked at about 1% of that file and found 309 PERSUADE essays in it. Its numbers get a note. |
| HC3 detector | HC3, questions and answers | Yes |
| OpenAI 2019 | GPT-2 output and web text | Yes |

The open tool that runs Vanguard was also tuned on student essays from a set it doesn't name. I can't rule out that some are PERSUADE.

**Left out before sampling:** any essay that shares 10% or more of its 12-word runs with one text in ELLIPSE, in the published DACTYL student essays, in GEDE (our second test) or in Liang et al. That takes out 1,159 essays, 1,057 of them by English learners.

**Scored:**
- **4,000 essays** picked at random from the 24,837 left (seed 20261225). This is the "all students" number.
- **All 1,187 English learner essays** left. 212 of them are also in the 4,000. This is the "English learners" number.

## The machine essays

All of them answer the same 15 PERSUADE assignments.

- **600 by four models of 2026:** Claude Sonnet 5.5, Claude Haiku 5.5, GPT-5.4 mini and Gemini 3.8 Flash, 150 each. Every essay in [this set](https://huggingface.co/datasets/dropslop/ai-tells-student-essays) (CC BY 4.0, December 2026).
- **1,600 by eight models of 2023:** 200 each from ChatGPT, GPT-4, PaLM, Llama 2 chat, Llama 2 70B, Falcon 180B, Mistral 7B and Cohere Command. Picked at random (same seed) from [DAIGT V2](https://www.kaggle.com/datasets/thedrcat/daigt-v2-train-dataset), which gathers sets under MIT, CC0 and the models' own terms. Its two Claude sets are left out, because their page states no license.
- **500 kept apart:** essays by Llama models trained on PERSUADE itself, so they write like these students ([DAIGT V4](https://www.kaggle.com/datasets/thedrcat/daigt-v4-train-dataset), MIT). I expect the rule to miss many. They get their own line and are not in the total.

`spike/fresh_pick.py` does the picking. `spike/out/fresh-picked.json` lists every picked text by id, with the checksum of each file it came from. The essays are not in this repo.

## What gets counted

Exact counts for our rule and for each of the six detectors alone.

- **Whole essays:** wrongly flagged, of the 4,000 and of the 1,187. Caught, of the 2,200 machine essays.
- **Paragraphs:** the same three, for every paragraph the page would score.
- **Essays with at least one flagged paragraph,** because that is what a teacher would see.

A mistake is a real text flagged, or a machine text not flagged. When a detector refuses a text as too short, it is not counted either way, and the number refused is given. A 95% interval goes with each main number.

A second script, written another way, has to give the same totals.

## What would make us look bad

- Real essays wrongly flagged more often than 39 of 306 (12.7%), or real paragraphs more often than 79 of 713 (11.1%).
- English learners flagged more often than the other students.
- Fewer machine essays caught than 342 of 352 (97.2%), or fewer paragraphs than 496 of 515 (96.3%).
- One detector alone getting more texts right than our rule.

If the fresh numbers are worse than the old ones, the page, the README and the story lead with the fresh ones.

## The check before the run

The texts are scored on a rented GPU, not on the page's detector host. So I first scored the 1,281 old paragraphs there and compared. On 8 of them Desklib was off by more than 0.01, once enough to change a flag. The cause was an older version of the `transformers` library, which reads "…" as one mark and not as three dots. The live page's host gives the saved scores on those 8. With version 5.27.1 the GPU does too: across all 1,281 paragraphs and six detectors no flag changes, and the biggest difference is 0.0026. The fresh test uses 5.27.1.

## Limits known before the run

- These are US school essays in grades 6 to 12. They are not college essays or exam essays.
- The corpus replaces names and has lost some characters.
- Nobody can be sure a public text was never in a detector's training. I checked what the makers list, and the parts of it I could open.
