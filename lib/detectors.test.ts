import test from "node:test";
import assert from "node:assert/strict";
import { isSpace, readStream } from "./detectors.ts";

test("only Hugging Face addresses use the Space call", () => {
  assert.equal(isSpace("https://someone-ask-first.hf.space"), true);
  assert.equal(isSpace("http://127.0.0.1:7860"), false);
  assert.equal(isSpace("https://hf.space.example.com"), false);
});

test("reads the scores after heartbeats", () => {
  const r = readStream('event: heartbeat\ndata: null\n\nevent: complete\ndata: [{"threshold": 0.5, "seconds": 1, "detectors": []}]\n\n');
  assert.equal(r.threshold, 0.5);
});

test("an error or an early end never looks like a score", () => {
  assert.throws(() => readStream("event: error\ndata: null\n\n"), /Space failed/);
  assert.throws(() => readStream('event: error\ndata: {"error": "quota exceeded"}\n\n'), /quota exceeded/);
  assert.throws(() => readStream("event: heartbeat\ndata: null\n\n"), /closed before/);
});
