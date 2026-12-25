// AI detectors are known for calling the US Constitution AI-written. Do ours? Twelve famous texts, all written long
// before computers, all in the public domain, fetched from Project Gutenberg.
//   node --env-file=.env.local spike/famous.mjs       writes spike/out/famous.json
//
// Written down before the run (2026-12-24): this list, in this order. From each text the first three paragraphs of at
// least 40 words and 250 characters after the start line, or fewer if it has fewer. One run. Every detector at the
// cutoff the page uses, 0.5. Ask First flags a paragraph only when Vanguard, Desklib and TMR all do. All twelve are
// published, also the ones where Ask First is wrong. These texts are surely in the detectors' training data, so this
// shows how a detector can misfire. It is not an accuracy test.
import { writeFileSync } from "node:fs";
import { scoreParagraphs } from "../lib/detectors.ts";
import { AGREE, agreeScores, shown } from "../lib/core.ts";
const LIST = [
  ["The US Constitution", 1787, 5, "We the people of the United States"],
  ["The Declaration of Independence", 1776, 1, "When in the Course of human events"],
  ["Lincoln's Gettysburg Address", 1863, 4, "Four score and seven years ago"],
  ["Lincoln's second inaugural", 1865, 8, "Fellow countrymen"],
  ["John F. Kennedy's inaugural", 1961, 3, "We observe today"],
  ["The King James Bible, Genesis", 1611, 10, "In the beginning God created"],
  ["Pride and Prejudice", 1813, 1342, "It is a truth universally acknowledged"],
  ["A Tale of Two Cities", 1859, 98, "It was the best of times"],
  ["Moby-Dick", 1851, 2701, "Call me Ishmael"],
  ["Alice in Wonderland", 1865, 11, "Alice was beginning to get very tired"],
  ["Sherlock Holmes, A Scandal in Bohemia", 1891, 1661, "To Sherlock Holmes she is always"],
  ["Frankenstein", 1818, 84, "You will rejoice to hear"],
];
const flat = (t) => t.replace(/_/g, "").replace(/\s+/g, " ").trim();
const texts = await Promise.all(LIST.map(async ([name, year, id, start]) => {
  const r = await fetch(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`);
  const all = (await r.text()).replace(/\r/g, "");
  const at = all.toLowerCase().search(new RegExp(start.toLowerCase().split(" ").join("\\s+")));
  if (!r.ok || at < 0) return { name, year, id, paragraphs: [], problem: `start line not found (${r.status})` };
  const end = all.indexOf("*** END OF", at);
  const parts = all.slice(at, end < 0 ? undefined : end).split(/\n\s*\n/).map(flat).filter((p) => p.split(" ").length >= 40 && p.length >= 250);
  // The detectors read at most about 500 words, so a very long paragraph is cut there.
  return { name, year, id, paragraphs: parts.slice(0, 3).map((p) => p.split(" ").slice(0, 300).join(" ")) };
}));
for (const t of texts) if (!t.paragraphs.length) console.log("PROBLEM", t.name, t.problem ?? "no paragraph long enough");
if (process.argv.includes("--texts")) { for (const t of texts) console.log(t.name, t.paragraphs.length, "|", t.paragraphs.map((p) => p.slice(0, 60)).join(" || ")); process.exit(0); }
const flatList = texts.flatMap((t) => t.paragraphs);
const d = await scoreParagraphs(process.env.DETECTOR_URL.trim().replace(/\/$/, ""), flatList);
const ds = d.detectors.map(shown), trio = AGREE.map((id) => ds.find((x) => x.id === id).scores), ours = agreeScores(trio);
let i = 0; const rows = [];
for (const t of texts) {
  const n = t.paragraphs.length, cut = (s) => s.slice(i, i + n);
  const flags = Object.fromEntries(ds.map((x) => [x.name, cut(x.scores).map((s) => (s === null ? null : s >= d.threshold))]));
  rows.push({ name: t.name, year: t.year, gutenberg: t.id, paragraphs: n, starts: t.paragraphs.map((p) => p.slice(0, 80)), scores: Object.fromEntries(ds.map((x) => [x.name, cut(x.scores)])), detectorsThatFlagged: Object.entries(flags).filter(([, f]) => f.some(Boolean)).map(([k]) => k), askFirst: cut(ours).map((s) => (s === null ? null : s >= d.threshold)) });
  i += n;
}
writeFileSync(new URL("out/famous.json", import.meta.url), JSON.stringify({ when: new Date().toISOString(), threshold: d.threshold, rows }, null, 1));
for (const r of rows) console.log(r.name.padEnd(40), r.paragraphs, "| flagged by", r.detectorsThatFlagged.length, "of 6:", r.detectorsThatFlagged.join(", "), "| Ask First", r.askFirst.map((x) => (x === null ? "-" : x ? "FLAG" : "ok")).join(" "));
const per = (f) => rows.filter(f).length;
for (const x of ds) console.log(x.name.padEnd(34), "accused", per((r) => r.detectorsThatFlagged.includes(x.name)), "of", rows.length);
console.log("Ask First".padEnd(34), "accused", per((r) => r.askFirst.some(Boolean)), "of", rows.length);
