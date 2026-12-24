"""Detector host. POST /score {"paragraphs": [...]} returns each detector's machine score per paragraph.
GET /health says if the models are loaded. Stores nothing and logs no text."""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detectors import DETECTORS, THRESHOLD, Loaded

MAX_PARAGRAPHS = 60
MAX_CHARS = 6000
loaded = Loaded()


class Handler(BaseHTTPRequestHandler):
    def send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self.send(200, {"ok": True, "detectors": [d["id"] for d in DETECTORS]})
        self.send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/score":
            return self.send(404, {"error": "not found"})
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))))
            ps = data["paragraphs"]
            assert isinstance(ps, list) and ps and all(isinstance(p, str) and p.strip() for p in ps)
        except Exception:
            return self.send(400, {"error": "send {\"paragraphs\": [non-empty strings]}"})
        if len(ps) > MAX_PARAGRAPHS or any(len(p) > MAX_CHARS for p in ps):
            return self.send(413, {"error": f"at most {MAX_PARAGRAPHS} paragraphs of {MAX_CHARS} characters"})
        t0 = time.time()
        scores = loaded.score(ps)
        self.send(
            200,
            {
                "threshold": THRESHOLD,
                "seconds": round(time.time() - t0, 2),
                "detectors": [
                    {k: d[k] for k in ("id", "name", "license", "warning")} | {"scores": scores[d["id"]]}
                    for d in DETECTORS
                ],
            },
        )

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "7860"))
    print(f"detector host ready on port {port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1" if not os.environ.get("HOST") else os.environ["HOST"], port), Handler).serve_forever()
