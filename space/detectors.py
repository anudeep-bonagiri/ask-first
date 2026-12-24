"""Four open AI-text detectors. Each returns the chance a paragraph is machine-written, 0 to 1.
GPTHero refuses texts under 250 characters or 40 words, so its score there is None."""
import copy
import os
import re
import sys
import time
from html import unescape

THRESHOLD = 0.5  # a paragraph counts as flagged when the detector's machine score is at or above this

DETECTORS = [
    {
        "id": "openai-community/roberta-base-openai-detector",
        "name": "OpenAI GPT-2 detector (2019)",
        "license": "MIT",
        "ai_label": "Fake",
        "warning": "Its own model card: it is strongly suggested not to use it as a ChatGPT detector "
        "for the purposes of making grave allegations of academic misconduct.",
    },
    {
        "id": "Hello-SimpleAI/chatgpt-detector-roberta",
        "name": "HC3 ChatGPT detector (2023)",
        "license": "none stated on the model card",
        "ai_label": "ChatGPT",
        "warning": "Trained on question-and-answer text from early ChatGPT, not on student essays.",
    },
    {
        "id": "fakespot-ai/roberta-base-ai-text-detection-v1",
        "name": "Fakespot AI text detector (2025)",
        "license": "Apache-2.0",
        "ai_label": "AI",
        "warning": "Its own model card: accuracy and performance generally improve with longer text inputs.",
    },
]
GPTHERO = {
    "id": "blueturboguy07/gpthero",
    "name": "GPTHero (2026)",
    "license": "MIT",
    "warning": "Its own readme: do not use one result as the only evidence against a person.",
}
ALL = DETECTORS + [GPTHERO]


def clean_text(t):
    """Light cleanup the Fakespot card asks for: flatten whitespace."""
    t = unescape(t)
    t = re.sub(r"[\n\t\r]", " ", t).replace(" ,", ",")
    return re.sub(" +", " ", t).strip()


class Loaded:
    def __init__(self):
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        self.torch = torch
        self.device = "cpu"
        torch.set_grad_enabled(False)
        self.models = []
        self.gh_own = None
        self.load_seconds = {}
        for spec in DETECTORS:
            t0 = time.time()
            tok = AutoTokenizer.from_pretrained(spec["id"])
            model = AutoModelForSequenceClassification.from_pretrained(spec["id"]).eval()
            labels = {v: int(k) for k, v in model.config.id2label.items()}
            if spec["ai_label"] not in labels:
                raise RuntimeError(f"{spec['id']}: label {spec['ai_label']} not in {labels}")
            self.models.append((spec, tok, model, labels[spec["ai_label"]]))
            self.load_seconds[spec["id"]] = round(time.time() - t0, 2)
        t0 = time.time()
        os.environ["LITMUS_BACKEND"], os.environ["LITMUS_DEVICE"] = "torch", "cpu"
        os.environ.setdefault("LITMUS_MODEL_CACHE", os.path.join(os.environ.get("HF_HOME") or os.path.expanduser("~/.cache/huggingface"), "hub"))
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "gpthero"))
        from litmus_engine import detect, model

        self.gh, self.gh_model = detect, model
        model.ensure_loaded()
        torch.set_grad_enabled(False)
        self.load_seconds[GPTHERO["id"]] = round(time.time() - t0, 2)

    def to(self, device):
        """Moves all four models."""
        self.models = [(s, t, m.to(device), i) for s, t, m, i in self.models]
        st = self.gh_model._state
        st["model"], st["device"] = st["model"].to(device), device
        self.device = device

    def gpu_copy(self):
        """A second set of the four models on the GPU. The first set stays on the CPU as the fallback."""
        g = copy.copy(self)
        g.models = [(s, t, copy.deepcopy(m).to("cuda"), i) for s, t, m, i in self.models]
        g.device = "cuda"
        g.gh_own = copy.deepcopy(self.gh_model._state["model"]).to("cuda")
        return g

    def score(self, paragraphs):
        """Returns {detector id: [machine score per paragraph]}."""
        out = {}
        if self.gh_own is not None:  # only inside the GPU worker, which is its own process
            self.gh_model._state.update(model=self.gh_own, device=self.device)
        texts = [clean_text(p) for p in paragraphs]
        for spec, tok, model, ai_index in self.models:
            scores = []
            for i in range(0, len(texts), 8):
                batch = tok(texts[i : i + 8], truncation=True, max_length=512, padding=True, return_tensors="pt").to(self.device)
                with self.torch.inference_mode():  # the setting is per thread, and web requests run on their own
                    probs = self.torch.softmax(model(**batch).logits, dim=-1)[:, ai_index]
                scores += [round(float(x), 4) for x in probs]
            out[spec["id"]] = scores
        out[GPTHERO["id"]] = [self.gpthero(p) for p in paragraphs]
        return out

    def gpthero(self, text):
        """GPTHero's own engine, unchanged: its model, its style check, its calibration."""
        try:
            d = self.gh.detect(text, {"sentences": False, "paragraphs": False, "stats": False})
            return round(d["document"]["ai_probability"], 4)
        except self.gh.DetectError as e:
            if e.code == "text_too_short":
                return None
            raise
