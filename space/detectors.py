"""Three open AI-text detectors. Each returns the chance a paragraph is machine-written, 0 to 1."""
import re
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

    def score(self, paragraphs):
        """Returns {detector id: [machine score per paragraph]}."""
        out = {}
        texts = [clean_text(p) for p in paragraphs]
        for spec, tok, model, ai_index in self.models:
            scores = []
            for i in range(0, len(texts), 8):
                batch = tok(texts[i : i + 8], truncation=True, max_length=512, padding=True, return_tensors="pt").to(self.device)
                probs = self.torch.softmax(model(**batch).logits, dim=-1)[:, ai_index]
                scores += [round(float(x), 4) for x in probs]
            out[spec["id"]] = scores
        return out
