# Proof it runs live

Newest last. Each entry is a real run of the sponsor's tech in this project.
- `hack prove -- <command>` runs the command with .env.local loaded and records what it printed.
- `hack prove --saw "what you saw"` records a run only a person can do: a camera on your face, a phone, a device.

## 2026-12-23 21:47 PASS command: `hack mini --back spike/out -- sh spike/mini.sh`
Commit: no commit yet
Exit 0 in 138 s
```
mini: sent 1 MB, running on macmini
python 3.15.2 torch 2.16.0 transformers 4.57.6
Some weights of the model checkpoint at openai-community/roberta-base-openai-detector were not used when initializing RobertaForSequenceClassification: ['roberta.pooler.dense.bias', 'roberta.pooler.dense.weight']
- This IS expected if you are initializing RobertaForSequenceClassification from the checkpoint of a model trained on another task or with another architecture (e.g. initializing a BertForSequenceClassification model from a BertForPreTraining model).
- This IS NOT expected if you are initializing RobertaForSequenceClassification from the checkpoint of a model that you expect to be exactly identical (initializing a BertForSequenceClassification model from a BertForSequenceClassification model).
Claude control essay: skipped, --public run. Needs ANTHROPIC_API_KEY.
Loaded 3 detectors in 76.3s: {'openai-community/roberta-base-openai-detector': 18.03, 'Hello-SimpleAI/chatgpt-detector-roberta': 22.98, 'fakespot-ai/roberta-base-ai-text-detection-v1': 32.38}
A paragraph is flagged when the machine score is 0.5 or more. Paragraphs under 30 words are left out.
[2 lines left out]
  flagged 4 of 8  Human: 8 real TOEFL essays, 8 English learners (first 8 in file)
      0.84 0.01 0.03 1.00 0.69 0.04 0.78 0.03
  flagged 1 of 6  Human: 1 real college essay, cut into pieces (first in file)
      0.00 0.00 0.58 0.00 0.00 0.43
  flagged 3 of 5  Machine: 1 GPT-3.5 college essay (first in file with 5+ paragraphs)
      0.62 0.62 1.00 0.00 0.03
HC3 ChatGPT detector (2023)  [Hello-SimpleAI/chatgpt-detector-roberta]  license: none stated on the model card
  score range over 19 paragraphs: 0.0008 to 0.9957; largest change between two runs: 0.0000
  flagged 3 of 8  Human: 8 real TOEFL essays, 8 English learners (first 8 in file)
      0.91 0.19 0.01 0.02 0.02 0.96 0.96 0.02
  flagged 2 of 6  Human: 1 real college essay, cut into pieces (first in file)
      0.01 0.07 0.90 0.68 0.00 0.05
  flagged 4 of 5  Machine: 1 GPT-3.5 college essay (first in file with 5+ paragraphs)
      0.95 1.00 0.97 0.00 0.98
Fakespot AI text detector (2025)  [fakespot-ai/roberta-base-ai-text-detection-v1]  license: Apache-2.0
  score range over 19 paragraphs: 0.0086 to 0.9999; largest change between two runs: 0.0000
  flagged 4 of 8  Human: 8 real TOEFL essays, 8 English learners (first 8 in file)
      0.82 0.22 0.13 0.58 0.59 0.12 0.48 0.76
  flagged 3 of 6  Human: 1 real college essay, cut into pieces (first in file)
      0.66 0.79 0.12 1.00 0.01 0.15
  flagged 5 of 5  Machine: 1 GPT-3.5 college essay (first in file with 5+ paragraphs)
      0.99 1.00 1.00 1.00 1.00
Timing: 19 paragraphs x 3 detectors. First pass 9.6s, second pass 2.0s. Vercel limit is 300s.
Kill checks passed: 3 detectors loaded, scores differ by paragraph, same scores on a second run, warm run under 300s.
This says nothing yet about a hosted run. Laptop-class hardware only.
--- detector host: one real request ---
{"ok": true, "detectors": ["openai-community/roberta-base-openai-detector", "Hello-SimpleAI/chatgpt-detector-roberta", "fakespot-ai/roberta-base-ai-text-detection-v1"]}
{"threshold": 0.5, "seconds": 0.16, "detectors": [{"id": "openai-community/roberta-base-openai-detector", "name": "OpenAI GPT-2 detector (2019)", "license": "MIT", "warning": "Its own model card: it is strongly suggested not to use it as a ChatGPT detector for the purposes of making grave allegations of academic misconduct.", "scores": [0.984]}, {"id": "Hello-SimpleAI/chatgpt-detector-roberta", "name": "HC3 ChatGPT detector (2023)", "license": "none stated on the model card", "warning": "Trained on question-and-answer text from early ChatGPT, not on student essays.", "scores": [0.7316]}, {"id": "fakespot-ai/roberta-base-ai-text-detection-v1", "name": "Fakespot AI text detector (2025)", "license": "Apache-2.0", "warning": "Its own model card: accuracy and performance generally improve with longer text inputs.", "scores": [0.9736]}]}
detector host memory: 1475 MB
mini: command finished with exit 0 in 127 s
mini: 3 files back and matched: spike/out
mini: temp folder deleted and checked, nothing left on macmini
--- stderr
[notice] A new release of pip is available: 26.2.2 -> 26.3.1
[notice] To update, run: /private/tmp/hackmini.U4MXDn/p/spike/.venv/bin/python3.15 -m pip install --upgrade pip
```

## 2026-12-24 00:23 PASS command: `node scripts/live.mjs`
Commit: b961b05
Exit 0 in 10 s
```
[
  'OpenAI GPT-2 detector (2019)',
  'HC3 ChatGPT detector (2023)',
  'Fakespot AI text detector (2025)',
  'GPTHero (2026)'
] secs 9.476 hardware cpu 9.14 worst diff 0.0050 same refusals true
```

## 2026-12-24 01:52 PASS command: `node scripts/full.mjs http://localhost:3212`
Commit: 3b9241a
Exit 0 in 40 s
```
status 200 seconds 40.4 model claude-haiku-5-5
control essay written, 3 paragraphs scored
OpenAI GPT-2 detector (2019) essay 3 of 3 | watched 3 of 5 | control 1 of 3
HC3 ChatGPT detector (2023)  essay 3 of 3 | watched 1 of 5 | control 2 of 3
Fakespot AI text detector (2025) essay 3 of 3 | watched 3 of 5 | control 3 of 3
GPTHero (2026)               essay 3 of 3 | watched 2 of 5 | control 2 of 2
Desklib AI text detector (2025) essay 3 of 3 | watched 1 of 5 | control 3 of 3
TMR AI text detector (2026)  essay 3 of 3 | watched 4 of 5 | control 3 of 3
Ask First                    essay 3 of 3 | watched 1 of 5 | control 2 of 2
result line: {
  kind: 'mixed',
  line: '2 of 6 detectors cannot tell this student from a machine.',
  detail: "On writing you watched this student do, TMR AI text detector (2026) flagged 4 of 5 paragraphs. A detector counts as able to tell when it flags the machine essay at a rate at least 25 points above the student's watched writing. Cannot tell: OpenAI GPT-2 detector (2019), TMR AI text detector (2026)."
}
questions kept 5 dropped 3 every quote word for word in the essay true
 - What did gratitude look like for you before this moment, and what made it hard to reach for?
 - Why did you choose a lunch invitation as the example, rather than a bigger gesture?
 - What did this lunch mean to you that the outside observer would likely miss?
 - How much of the tough time did you want the reader to know about, and why did you keep it general?
 - When you wrote isolated, did you mean you had no one around, or that you felt unseen by the people who were there?
```
