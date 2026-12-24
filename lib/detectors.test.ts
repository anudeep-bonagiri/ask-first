import test from "node:test";
import assert from "node:assert/strict";
import { BATCH, isSpace, readStream, scoreParagraphs } from "./detectors.ts";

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

test("a long essay goes in several calls and the scores come back in order", async () => {
  const real = globalThis.fetch;
  const sizes: number[] = [];
  globalThis.fetch = (async (_: string, init: RequestInit) => {
    const { paragraphs } = JSON.parse(String(init.body));
    sizes.push(paragraphs.length);
    return Response.json({ threshold: 0.5, seconds: 1, detectors: [{ id: "a", scores: paragraphs.map(Number) }, { id: "b", scores: paragraphs.map(() => null) }] });
  }) as typeof fetch;
  try {
    const r = await scoreParagraphs("http://127.0.0.1:1", Array.from({ length: 130 }, (_, i) => String(i)));
    assert.deepEqual(sizes, [BATCH, BATCH, 30]);
    assert.deepEqual(r.detectors[0].scores, Array.from({ length: 130 }, (_, i) => i));
    assert.equal(r.detectors[1].scores.length, 130);
    assert.equal(r.seconds, 3);
  } finally {
    globalThis.fetch = real;
  }
});
