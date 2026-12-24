// One whole check, the way the page does it: node scripts/full.mjs [http://localhost:PORT]
// Public essays only. The flagged essay is machine text, the watched writing is by real English learners (Liang et al. 2023).
import { readFileSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:3212";
const p = JSON.parse(readFileSync(new URL("../lib/sample.json", import.meta.url), "utf8")).paragraphs;
const essay = p.machine.slice(0, 3).join("\n\n"), watched = p.learners.slice(0, 5).join("\n\n");
const t = Date.now();
const res = await fetch(base + "/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ essay, watched, prompt: "Write about a time you were grateful." }) });
const r = await res.json();
console.log("status", res.status, "seconds", ((Date.now() - t) / 1000).toFixed(1), "model", r.model);
console.log("control essay", r.control?.connected ? `written, ${r.paragraphs.control.length} paragraphs scored` : r.control?.why);
if (!r.detectors?.connected) { console.log("detectors", r.detectors?.why ?? r.error); process.exit(1); }
const f = (x) => (x ? `${x.flagged} of ${x.scored ?? x.total}` : "none");
for (const d of [...r.detectors.value.rows, r.detectors.value.askFirst].filter(Boolean)) console.log(d.name.padEnd(28), "essay", f(d.essay), "| watched", f(d.watched), "| control", f(d.control));
console.log("result line:", r.verdict);
if (!r.questions?.connected) { console.log("questions", r.questions?.why); process.exit(1); }
const { kept, dropped } = r.questions.value;
console.log("questions kept", kept.length, "dropped", dropped.length, "every quote word for word in the essay", kept.every((q) => essay.includes(q.quote)));
for (const q of kept) console.log(" -", q.question);
