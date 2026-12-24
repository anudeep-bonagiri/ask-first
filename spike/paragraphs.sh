#!/bin/sh
# The paragraph test in a throwaway venv. Everything stays inside spike/, so nothing is left on the machine that runs it.
set -e
cd "$(dirname "$0")/.."
export HF_HOME="$PWD/spike/.hf" PIP_CACHE_DIR="$PWD/spike/.pip" HF_HUB_DISABLE_TELEMETRY=1 TOKENIZERS_PARALLELISM=false
python3 -m venv spike/.venv
spike/.venv/bin/pip -q install -r spike/requirements.txt
spike/.venv/bin/python spike/paragraphs.py
