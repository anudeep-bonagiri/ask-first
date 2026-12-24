---
title: Ask First Detectors
colorFrom: yellow
colorTo: indigo
sdk: gradio
sdk_version: 6.34.0
python_version: '3.12'
app_file: app.py
pinned: false
---

Detector host for Ask First. Six open AI-text detectors score each paragraph.
They are often wrong, which is the point of the project. Never use a score as proof against a student.

One of the six is the detector part of GPTHero (https://github.com/blueturboguy07/gpthero, MIT), copied into `gpthero/` with its license.
It runs the Vanguard model (ShantanuT01/vanguard-ai-text-detector, MIT). Only the detector is here, not its rewriting tool.
The other five are the OpenAI GPT-2 detector, HC3, Fakespot, Desklib and TMR, all loaded from Hugging Face.

The app does not store or log the text it is sent.
