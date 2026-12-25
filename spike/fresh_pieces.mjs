// The fresh test, step 2: cut every picked text the way the page cuts a pasted essay.
//   node spike/fresh_pieces.mjs FOLDER     reads FOLDER/fresh-raw.json, writes FOLDER/fresh-texts.json for spike/fresh_five.py and spike/fresh_vanguard.py
// Each row is one thing to score: a whole essay (piece -1) or one paragraph of it (piece 0, 1, 2 ...).
import { readFileSync, writeFileSync } from "node:fs";
import { splitParagraphs } from "../lib/core.ts";
const at = (f) => `${process.argv[2]}/${f}`;
const picked = JSON.parse(readFileSync(at("fresh-raw.json"), "utf8"));
const rows = picked.flatMap((p) => [{ id: p.id, piece: -1, text: p.text }, ...splitParagraphs(p.text).kept.map((text, piece) => ({ id: p.id, piece, text }))]);
writeFileSync(at("fresh-texts.json"), JSON.stringify(rows));
const none = picked.filter((p) => !splitParagraphs(p.text).kept.length).length;
console.log(picked.length, "essays,", rows.length - picked.length, "paragraphs,", none, "essays with no paragraph of 30 words");
