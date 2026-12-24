"""Six open AI-text detectors. Each returns the chance a paragraph is machine-written, 0 to 1.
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
DESKLIB = {
    "id": "desklib/ai-text-detector-v1.01",
    "name": "Desklib AI text detector (2025)",
    "license": "MIT",
    "warning": "Trained on the public RAID data, not on student essays.",
}
TMR = {
    "id": "Oxidane/tmr-ai-text-detector",
    "name": "TMR AI text detector (2026)",
    "license": "MIT",
    "ai_label": "ai",
    "warning": "Its own model card: may have higher false positive rates on casual conversation, short text, or domains not seen during training.",
}
ALL = DETECTORS + [GPTHERO, DESKLIB, TMR]


def clean_text(t):
    """Light cleanup the Fakespot card asks for: flatten whitespace."""
    t = unescape(t)
    t = re.sub(r"[\n\t\r]", " ", t).replace(" ,", ",")
    return re.sub(" +", " ", t).strip()


def load_desklib():
    """Desklib's model is a DeBERTa with mean pooling and one output, built the way its model card shows."""
    import torch
    from transformers import AutoConfig, AutoModel, AutoTokenizer, PreTrainedModel

    class Desklib(PreTrainedModel):
        config_class = AutoConfig
        _tied_weights_keys = []
        all_tied_weights_keys = {}

        def __init__(self, config):
            super().__init__(config)
            self.model = AutoModel.from_config(config)
            self.classifier = torch.nn.Linear(config.hidden_size, 1)

        def forward(self, input_ids, attention_mask, **_):
            hidden = self.model(input_ids, attention_mask=attention_mask)[0]
            mask = attention_mask.unsqueeze(-1).to(hidden.dtype)
            return self.classifier((hidden * mask).sum(1) / mask.sum(1))

    model, info = Desklib.from_pretrained(DESKLIB["id"], output_loading_info=True)
    if info["missing_keys"]:
        raise RuntimeError(f"Desklib weights did not load: {list(info['missing_keys'])[:3]}")
    return AutoTokenizer.from_pretrained(DESKLIB["id"]), model.float().eval()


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
        for spec in DETECTORS + [TMR]:
            t0 = time.time()
            tok = AutoTokenizer.from_pretrained(spec["id"])
            model = AutoModelForSequenceClassification.from_pretrained(spec["id"]).eval()
            labels = {v: int(k) for k, v in model.config.id2label.items()}
            if spec["ai_label"] not in labels:
                raise RuntimeError(f"{spec['id']}: label {spec['ai_label']} not in {labels}")
            self.models.append((spec, tok, model, labels[spec["ai_label"]]))
            self.load_seconds[spec["id"]] = round(time.time() - t0, 2)
        t0 = time.time()
        self.desk_tok, self.desk = load_desklib()
        self.load_seconds[DESKLIB["id"]] = round(time.time() - t0, 2)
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
        """Moves every model."""
        self.desk = self.desk.to(device)
        self.models = [(s, t, m.to(device), i) for s, t, m, i in self.models]
        st = self.gh_model._state
        st["model"], st["device"] = st["model"].to(device), device
        self.device = device

    def gpu_copy(self):
        """A second set of the models on the GPU. The first set stays on the CPU as the fallback."""
        g = copy.copy(self)
        g.models = [(s, t, copy.deepcopy(m).to("cuda"), i) for s, t, m, i in self.models]
        g.desk = copy.deepcopy(self.desk).to("cuda")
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
        desk = []
        for i in range(0, len(texts), 8):
            batch = self.desk_tok(texts[i : i + 8], truncation=True, max_length=768, padding=True, return_tensors="pt").to(self.device)
            with self.torch.inference_mode():
                desk += [round(float(x), 4) for x in self.torch.sigmoid(self.desk(batch["input_ids"], batch["attention_mask"]))[:, 0]]
        out[DESKLIB["id"]] = desk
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
