// The paragraph test, step 1: cut the 658 essays of the first set the way the page cuts a pasted essay.
//   node spike/pieces.mjs     writes spike/out/pieces.json (which essay each piece came from) for spike/paragraphs.py
import { readFileSync, writeFileSync } from "node:fs";
import { splitParagraphs } from "../lib/core.ts";
const all = JSON.parse(readFileSync(new URL("data/all_data.json", import.meta.url), "utf8"));
const out = all.flatMap((r, essay) => (r.domain.includes("_real_") || r.domain.includes("gpt3") ? splitParagraphs(r.text).kept.map((text) => ({ essay, set: r.domain, text })) : []));
writeFileSync(new URL("out/pieces.json", import.meta.url), JSON.stringify(out));
const n = (f) => out.filter(f).length;
console.log(out.length, "pieces from", new Set(out.map((p) => p.essay)).size, "essays. real", n((p) => p.set.includes("_real_")), "machine", n((p) => p.set.includes("gpt3")));
