# Fresh test: the rule on student writing it was not chosen on

Written and committed on December 25, 2026, before any of these texts was scored. The results are at the bottom. Everything above them is the plan as it was committed.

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

## Results

Scored once, on December 25, 2026, after the plan above was public (`b08a81b`). `spike/fresh_count.py` counts, and `spike/fresh_check.mjs` counts again with the page's own functions. All 147 totals are the same.

**On whole essays the rule does better than on the old set. On what a teacher sees, it still gets about one real essay in four partly wrong.**

- Real essays wrongly flagged: **49 of 4,000** (1.2%, 95% interval 0.9 to 1.6%). The old set gave 39 of 306.
- Real paragraphs wrongly flagged: **1,245 of 15,737** (7.9%, 7.5 to 8.3%). The old set gave 79 of 713.
- Real essays with at least one paragraph wrongly flagged: **910 of 3,907** (23.3%, 22.0 to 24.6%). The other 93 have no paragraph long enough for Vanguard.
- English learners wrongly flagged: **14 of 1,187** (1.2%, 0.7 to 2.0%). The students not marked as learners: 47 of 3,788.
- Machine essays caught: **2,126 of 2,200** (96.6%, 95.8 to 97.3%). The old set gave 342 of 352.
- Machine paragraphs caught: **10,030 of 10,530** (95.3%, 94.8 to 95.6%). The old set gave 496 of 515.

Of the four things that would make us look bad, one happened. It catches a slightly smaller share of machine writing than on the old set, and the four models of 2026 are the reason for whole essays: 550 of 600, against 1,576 of 1,600 for the models of 2023.

### Whole essays

| | Real essays wrongly flagged | English learners wrongly flagged | Machine caught |
|---|---|---|---|
| **Ask First** | 49 of 4,000 | 14 of 1,187 | 2,126 of 2,200 |
| Vanguard | 1,446 of 4,000 | 321 of 1,187 | 2,189 of 2,200 |
| Desklib | 202 of 4,000 | 101 of 1,187 | 2,196 of 2,200 |
| TMR | 1,990 of 4,000 | 305 of 1,187 | 2,136 of 2,200 |
| Fakespot | 298 of 4,000 | 30 of 1,187 | 2,171 of 2,200 |
| HC3 | 570 of 4,000 | 184 of 1,187 | 1,620 of 2,200 |
| OpenAI 2019 | 120 of 4,000 | 19 of 1,187 | 1,235 of 2,200 |

Right in total, of 6,200 essays: Ask First 6,077, Desklib 5,994, Fakespot 5,873, OpenAI 2019 5,115, HC3 5,050, Vanguard 4,743, TMR 4,146.

### Paragraphs

| | Real paragraphs wrongly flagged | English learners' paragraphs wrongly flagged | Machine paragraphs caught |
|---|---|---|---|
| **Ask First** | 1,245 of 15,737 | 185 of 3,872 | 10,030 of 10,530 |
| Vanguard | 2,103 of 15,737 | 389 of 3,872 | 10,249 of 10,530 |
| Desklib | 7,833 of 17,659 | 2,170 of 4,432 | 11,645 of 11,726 |
| TMR | 11,732 of 17,659 | 2,372 of 4,432 | 11,526 of 11,726 |
| Fakespot | 5,509 of 17,659 | 737 of 4,432 | 11,526 of 11,726 |
| HC3 | 7,511 of 17,659 | 1,426 of 4,432 | 10,049 of 11,726 |
| OpenAI 2019 | 3,268 of 17,659 | 617 of 4,432 | 7,231 of 11,726 |

Vanguard refuses paragraphs under 250 characters, so it and Ask First have smaller totals. The refused ones: 1,922 real, 560 by English learners, 1,196 machine.

### At least one flagged paragraph

| | Real essays wrongly flagged | English learners wrongly flagged | Machine caught |
|---|---|---|---|
| **Ask First** | 910 of 3,907 | 146 of 1,175 | 2,183 of 2,195 |
| Vanguard | 1,350 of 3,907 | 288 of 1,175 | 2,189 of 2,195 |
| Desklib | 3,372 of 3,977 | 998 of 1,186 | 2,199 of 2,199 |
| TMR | 3,598 of 3,977 | 942 of 1,186 | 2,197 of 2,199 |
| Fakespot | 2,295 of 3,977 | 453 of 1,186 | 2,197 of 2,199 |
| HC3 | 2,795 of 3,977 | 683 of 1,186 | 2,176 of 2,199 |
| OpenAI 2019 | 1,992 of 3,977 | 448 of 1,186 | 1,891 of 2,199 |

Fakespot's rows are not a fair test, because it was probably trained on some of these essays.

### Each model, Ask First only

| Written by | Essays caught | Paragraphs caught |
|---|---|---|
| Claude Sonnet 5.5 | 131 of 150 | 771 of 877 |
| GPT-5.4 mini | 150 of 150 | 780 of 782 |
| Claude Haiku 5.5 | 133 of 150 | 792 of 846 |
| Gemini 3.8 Flash | 136 of 150 | 716 of 757 |
| ChatGPT | 195 of 200 | 606 of 642 |
| Cohere Command | 198 of 200 | 781 of 822 |
| Falcon 180B | 198 of 200 | 845 of 864 |
| GPT-4 | 189 of 200 | 1,131 of 1,238 |
| Llama 2 70B | 200 of 200 | 886 of 920 |
| Llama 2 chat | 200 of 200 | 831 of 834 |
| Mistral 7B | 196 of 200 | 931 of 961 |
| PaLM | 200 of 200 | 960 of 987 |
| Llama trained on PERSUADE | 354 of 500 | 1,222 of 1,851 |

The last row is the group kept apart. The rule misses 146 of those 500 essays.

## What changed during the run

- The first try was too slow and was stopped before it wrote any score. The same models then ran in bigger batches, with texts of a like length together. `spike/fresh_same.py` shows this changes no flag on the 1,281 old paragraphs. On 300 of the new whole essays, 100 of them the longest, the page's unchanged code gave the same scores.
- The rule, the cutoff, the sample and the counting did not change.
