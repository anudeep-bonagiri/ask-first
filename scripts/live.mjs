import { scoreParagraphs } from "../lib/detectors.ts";
import { readFileSync } from "node:fs";
const s = JSON.parse(readFileSync(new URL("../lib/sample.json", import.meta.url), "utf8"));
const ps = Object.values(s.paragraphs).flat(); const t = Date.now();
const r = await scoreParagraphs("https://abonagiri-ask-first-detectors.hf.space", ps);
let w = 0, nul = true;
r.detectors.forEach((d, i) => { const rec = ["learners", "college", "machine"].flatMap((k) => [...s.detectors, ...s.more][i][k].scores); d.scores.forEach((x, j) => { if ((x === null) !== (rec[j] === null)) nul = false; else if (x !== null) w = Math.max(w, Math.abs(x - rec[j])); }); });
console.log(r.detectors.map((d) => d.name), "secs", (Date.now() - t) / 1000, "hardware", r.hardware, r.seconds, "worst diff", w.toFixed(4), "same refusals", nul);
