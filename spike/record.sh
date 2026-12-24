#!/bin/sh
# Re-records what the page shows. With no argument: everything. "space": only the check of the Space's code and the 749-essay test.
set -e
cd "$(dirname "$0")/.."
export HF_HOME="$PWD/spike/.hf" PIP_CACHE_DIR="$PWD/spike/.pip" HF_HUB_DISABLE_TELEMETRY=1 TOKENIZERS_PARALLELISM=false PYTORCH_ENABLE_MPS_FALLBACK=1
if [ "$1" != "space" ]; then
  sh spike/mini.sh
  python3 scripts/sample.py
fi
# The Space's own package versions, kept apart from the spike's.
python3 -m venv spike/.venv-space
PY="$PWD/spike/.venv-space/bin/python"
"$PY" -m pip -q install torch gradio -r space/requirements.txt
(cd space && "$PY" check.py > ../spike/out/space-check.txt 2>&1) || { tail -5 spike/out/space-check.txt; exit 1; }
tail -4 spike/out/space-check.txt
"$PY" spike/bench.py > spike/out/bench.txt 2> spike/out/bench.err || { tail -5 spike/out/bench.err; exit 1; }
rm spike/out/bench.err
cat spike/out/bench.txt
