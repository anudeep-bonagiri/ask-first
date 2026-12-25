// The fresh test, step 5: count again, written another way. It uses the page's own functions (lib/core.ts) on the packed scores
// and stops with an error if any total differs from spike/out/fresh.json.
//   node spike/fresh_check.mjs
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { agreeScores, countFlags } from "../lib/core.ts";
const file = (f) => readFileSync(new URL(`out/${f}`, import.meta.url));
const picked = JSON.parse(file("fresh-picked.json")), said = JSON.parse(file("fresh.json"));
const { columns, rows } = JSON.parse(gunzipSync(file("fresh-scores.json.gz")));
const column = (rs, name) => rs.map((r) => r[columns.indexOf(name)]);
const rule = { "ask-first": (rs) => agreeScores(["tmr", "vanguard", "desklib"].map((d) => column(rs, d))) };
for (const d of columns.slice(2)) rule[d] = (rs) => column(rs, d);

const has = (n, col) => picked.texts[n][picked.columns.indexOf(col)];
const inGroup = {
  human: (n) => has(n, "sample") === true,
  learners: (n) => has(n, "learner") === true,
  not_learners: (n) => has(n, "sample") === true && !has(n, "learner"),
  machine: (n) => /^machine-20/.test(has(n, "kind")),
  machine_2026: (n) => has(n, "kind").endsWith("2026"),
  machine_2023: (n) => has(n, "kind").endsWith("2023"),
  styled: (n) => has(n, "kind").endsWith("styled"),
};
let compared = 0;
const same = (what, a, b) => {
  compared++;
  if (a.flagged !== b.flagged || a.total !== b.total) throw new Error(`${what}: ${JSON.stringify(a)} here, ${JSON.stringify(b)} in fresh.json`);
};
for (const [g, test] of Object.entries(inGroup)) {
  const mine = rows.filter((r) => test(r[0]));
  const whole = mine.filter((r) => r[1] === -1), parts = mine.filter((r) => r[1] !== -1);
  if (whole.length !== said.groups[g].texts) throw new Error(`${g}: ${whole.length} texts here`);
  const byEssay = Map.groupBy(parts, (r) => r[0]);
  for (const [name, scores] of Object.entries(rule)) {
    same(`${g} essays ${name}`, countFlags(scores(whole), said.threshold), said.groups[g].essays[name]);
    same(`${g} paragraphs ${name}`, countFlags(scores(parts), said.threshold), said.groups[g].paragraphs[name]);
    const each = [...byEssay.values()].map((rs) => countFlags(scores(rs), said.threshold)).filter((c) => c.total);
    same(`${g} any ${name}`, { flagged: each.filter((c) => c.flagged).length, total: each.length }, said.groups[g].any_paragraph[name]);
  }
}
console.log(`Counted again: ${compared} totals, all the same as spike/out/fresh.json.`);
