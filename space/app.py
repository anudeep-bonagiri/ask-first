"""Ask First detector host, as a Gradio Space on ZeroGPU.

One API call, "score": a JSON string {"paragraphs": [...]} in, each detector's machine score per
paragraph out. The app stores nothing and logs no text."""
import json
import time

try:
    import spaces  # must be imported before torch on ZeroGPU
except ImportError:  # any other machine
    spaces = None

import gradio as gr

from detectors import ALL, THRESHOLD, Loaded

MAX_PARAGRAPHS = 60
MAX_CHARS = 6000
loaded = Loaded()
on_gpu = loaded.gpu_copy() if spaces else None


def run_gpu(paragraphs):
    return on_gpu.score(paragraphs)


if spaces:
    run_gpu = spaces.GPU(duration=15)(run_gpu)


def run(paragraphs):
    """GPU first. When the visitor's free GPU time is used up, the same models run on the CPU: slower, same scores."""
    if spaces:
        try:
            return run_gpu(paragraphs), "gpu"
        except Exception as e:
            print("GPU not available, using the CPU:", type(e).__name__)  # never the text
    return loaded.score(paragraphs), "cpu"


def score(payload):
    try:
        ps = json.loads(payload)["paragraphs"]
        ok = isinstance(ps, list) and ps and all(isinstance(p, str) and p.strip() for p in ps)
    except Exception:
        ok = False
    if not ok:
        raise gr.Error('Send {"paragraphs": [non-empty strings]}')
    if len(ps) > MAX_PARAGRAPHS or any(len(p) > MAX_CHARS for p in ps):
        raise gr.Error(f"At most {MAX_PARAGRAPHS} paragraphs of {MAX_CHARS} characters")
    t0 = time.time()
    scores, hardware = run(ps)
    return {
        "threshold": THRESHOLD,
        "hardware": hardware,
        "seconds": round(time.time() - t0, 2),
        "detectors": [
            {k: d[k] for k in ("id", "name", "license", "warning")} | {"scores": scores[d["id"]]}
            for d in ALL
        ],
    }


with gr.Blocks(title="Ask First detectors") as demo:
    gr.Markdown(
        "# Ask First detectors\nScores each paragraph with four open AI-text detectors. "
        "They are often wrong. Never use a score as proof against a student."
    )
    box = gr.Textbox(label="Request", value='{"paragraphs": ["Paste one paragraph here."]}', lines=5)
    out = gr.JSON(label="Scores")
    gr.Button("Score").click(score, box, out, api_name="score")

if __name__ == "__main__":
    demo.queue(max_size=20).launch()
