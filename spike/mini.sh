#!/bin/sh
# Runs the no-key spike in a throwaway venv, then starts the detector host and calls it once.
# Everything (venv, model files) stays inside spike/ so nothing is left on the machine that runs it.
set -eo pipefail
cd "$(dirname "$0")/.."
export HF_HOME="$PWD/spike/.hf" PIP_CACHE_DIR="$PWD/spike/.pip" HF_HUB_DISABLE_TELEMETRY=1 TOKENIZERS_PARALLELISM=false
mkdir -p spike/out
python3 -m venv spike/.venv
spike/.venv/bin/pip -q install -r spike/requirements.txt
spike/.venv/bin/python -c "import torch, transformers, platform; print('python', platform.python_version(), 'torch', torch.__version__, 'transformers', transformers.__version__)"
spike/.venv/bin/python spike/run.py --public 2>&1 | grep -v Warning | tee spike/out/public.txt
echo "--- detector host: one real request ---" | tee spike/out/server.txt
PORT=7861 spike/.venv/bin/python spike/server.py > spike/out/server.log 2>&1 &
pid=$!
trap 'kill $pid 2>/dev/null' EXIT
for i in $(seq 1 90); do curl -s -m 2 localhost:7861/health > /dev/null 2>&1 && break; sleep 1; done
curl -s -m 60 localhost:7861/health | tee -a spike/out/server.txt; echo | tee -a spike/out/server.txt
curl -s -m 120 -X POST localhost:7861/score -H 'content-type: application/json' \
  -d '{"paragraphs":["I prefer to cook at home. First of all, it is cheaper and safer than the restaurant. Because I can buy the things needed for cooking, and I can make sure that they are clean and fresh. Second, making a good dinner helps me obtain a sense of achievement."]}' | tee -a spike/out/server.txt
echo | tee -a spike/out/server.txt
ps -o rss= -p $pid | awk '{printf "detector host memory: %.0f MB\n", $1/1024}' | tee -a spike/out/server.txt
