import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { looksEnglish, sameText, splitParagraphs, countFlags, agreeScores, dropLine, resultLine, checkQuestions, parseJsonArray, type DetectorRow } from "./core.ts";

const sentence = (n: number, tag = "word") => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(" ") + ".";

test("splits on line breaks and leaves out short paragraphs, counting them", () => {
  const r = splitParagraphs(`${sentence(40)}\n\nTitle line\n${sentence(35)}\n\n   \n`);
  assert.equal(r.kept.length, 2);
  assert.equal(r.tooShort, 1);
});

test("cuts one long block with no line breaks into pieces at sentence ends", () => {
  const block = Array.from({ length: 20 }, (_, i) => sentence(25, `s${i}w`)).join(" "); // 500 words
  const r = splitParagraphs(block);
  assert.equal(r.kept.length, 5);
  assert.ok(r.kept.every((p) => p.endsWith(".")));
  assert.equal(r.kept.join(" "), block);
});

test("counts flags at the threshold", () => {
  assert.deepEqual(countFlags([0.5, 0.49, 0.99, 0.01], 0.5), { flagged: 2, total: 4 });
  assert.deepEqual(countFlags([], 0.5), { flagged: 0, total: 0 });
  assert.deepEqual(countFlags([null, 0.9, null, 0.1], 0.5), { flagged: 1, total: 2 });
});

const row = (name: string, w: [number, number], c: [number, number] | null): DetectorRow => ({
  name,
  essay: { flagged: 6, total: 7 },
  watched: { flagged: w[0], total: w[1] },
  control: c && { flagged: c[0], total: c[1] },
});

test("result line: cannot tell when the student is flagged about as often as the machine", () => {
  const v = resultLine([row("A", [5, 8], [4, 6]), row("B", [6, 8], [5, 6]), row("C", [8, 8], [6, 6])]);
  assert.equal(v.kind, "cannot");
  assert.equal(v.line, "You watched this student write, and the C detector still flagged 8 of 8 paragraphs.");
  assert.match(v.detail, /^These detectors cannot tell this student from a machine\./);
});

test("result line: says so when the detectors do separate them", () => {
  const v = resultLine([row("A", [0, 8], [6, 6]), row("B", [1, 8], [5, 6])]);
  assert.equal(v.kind, "can");
  assert.match(v.detail, /not proof/);
});

test("result line: mixed result names the detectors that cannot tell", () => {
  const v = resultLine([row("A", [0, 8], [6, 6]), row("B", [6, 8], [5, 6])]);
  assert.equal(v.kind, "mixed");
  assert.match(v.line, /the B detector still flagged 6 of 8/);
  assert.match(v.detail, /^1 of 2 detectors cannot tell this student from a machine: B\./);
});

test("result line: no machine claim without a control essay", () => {
  const v = resultLine([row("A", [5, 8], null)]);
  assert.equal(v.kind, "no-control");
  assert.doesNotMatch(v.line, /machine/);
  assert.match(v.detail, /no machine-written essay to compare with/);
});

test("result line: refuses to speak on fewer than 3 watched paragraphs", () => {
  assert.equal(resultLine([row("A", [2, 2], [6, 6])]).kind, "too-little");
  assert.equal(resultLine([]).kind, "too-little");
});

test("result line never names guilt", () => {
  for (const rows of [[row("A", [5, 8], [4, 6])], [row("A", [0, 8], [6, 6])], [row("A", [5, 8], null)]]) {
    const v = resultLine(rows);
    assert.doesNotMatch(v.line + v.detail, /guilty|cheat|innocent|wrote it|did not write/i);
  }
});

const essay = "The river behind my house floods every spring.\nMy grandmother says the water remembers   where it used to go. I think she is right about that.";

test("keeps a question only when its quote is in the essay word for word", () => {
  const r = checkQuestions(essay, [
    { quote: "My grandmother says the water remembers where it used to go.", question: "What did she mean by this?" },
    { quote: "My grandmother said the water remembers where it used to go.", question: "Why this image?" },
    { quote: "the river floods each spring", question: "When did you see this?" },
  ]);
  assert.equal(r.kept.length, 1);
  assert.equal(r.dropped.length, 2);
  assert.ok(r.dropped.every((d) => /word for word/.test(d.reason)));
});

test("drops questions about files, accusations, repeats, short quotes and extras", () => {
  const q = "The river behind my house floods every spring.";
  const r = checkQuestions(
    essay,
    [
      { quote: q, question: "What does the version history of this file show?" },
      { quote: q, question: "Did you write this sentence yourself?" },
      { quote: "The river", question: "Which river?" },
      { quote: q, question: "Which river is this, and how close is it?" },
      { quote: q, question: "How high does the water get?" },
      { quote: "I think she is right about that.", question: "What makes you think so?" },
      { question: "No quote here" },
      "junk",
    ],
    1,
  );
  assert.deepEqual(r.kept, [{ quote: q, question: "Which river is this, and how close is it?" }]);
  assert.equal(r.dropped.length, 7);
  const reasons = r.dropped.map((d) => d.reason).join(" | ");
  for (const part of ["files or timestamps", "accuses", "under 4 words", "already uses", "Only 1 questions", "Missing"])
    assert.ok(reasons.includes(part), part);
});

test("checkQuestions survives a reply that is not a list", () => {
  assert.deepEqual(checkQuestions(essay, null), { kept: [], dropped: [] });
});

test("parseJsonArray finds the array inside a chatty reply", () => {
  assert.deepEqual(parseJsonArray('Here you go:\n```json\n[{"quote":"a","question":"b"}]\n```'), [{ quote: "a", question: "b" }]);
  assert.equal(parseJsonArray("no json"), null);
  assert.equal(parseJsonArray("[broken"), null);
});

test("result line: a detector that refused most paragraphs is named and left out, not counted as fooled or right", () => {
  const v = resultLine([row("A", [0, 8], [6, 6]), row("Picky", [0, 1], [2, 2]), row("None", [3, 8], [0, 0])]);
  assert.equal(v.kind, "can");
  assert.match(v.detail, /Left out, too few paragraphs long enough to score: Picky, None\./);
});

test("Ask First's check flags only when both detectors flag, and refuses when either does", () => {
  assert.deepEqual(countFlags(agreeScores([[0.9, 0.9, 0.2, null, 0.9], [0.8, 0.1, 0.9, 0.9, null], [0.7, 0.9, 0.9, 0.9, 0.9]]), 0.5), { flagged: 1, total: 3 });
  assert.deepEqual(agreeScores([undefined, [0.9]]), []);
});

test("the recorded claims: Ask First is right most often, flags fewest real essays, and on unseen essays misses no machine essay", async () => {
  const b = JSON.parse((await import("node:fs")).readFileSync(new URL("../spike/out/bench.json", import.meta.url), "utf8"));
  const [us, ...rest] = b.detectors;
  assert.equal(us.id, "ask-first");
  assert.ok(rest.every((d: any) => us.right > d.right && us.learners.flagged < d.learners.flagged && us.human.flagged < d.human.flagged));
  assert.ok(rest.every((d: any) => us.second.right > d.second.right && us.second.human.flagged < d.second.human.flagged));
  assert.equal(us.second.machine.flagged, us.second.machine.total);
  // The price, said in the README: it misses more machine essays than the best detector on the older set.
  assert.equal(us.machine.total - us.machine.flagged, 10);
  assert.equal(rest[0].machine.total - rest[0].machine.flagged, 3);
});

test("drop line: counts the people the bar caught and the machine slips it missed", () => {
  const d = { flagged: 39, fell: 23, through: 3, machines: 19, asked: 0, askedTotal: 0 };
  assert.deepEqual(dropLine(d, true), {
    big: "23 of those 39 were written by people.",
    small: "3 machine slips got through. No place on this scale gets both mistakes to zero.",
  });
  assert.equal(dropLine({ ...d, fell: 1 }, true).big, "1 of those 39 was written by a person.");
  assert.equal(dropLine({ ...d, fell: 0, through: 1 }, null).big, "No slip above the bar was written by a person.");
  assert.equal(dropLine({ ...d, fell: 0, through: 1 }, null).small, "1 machine slip got through.");
  assert.equal(dropLine({ ...d, flagged: 0, fell: 0 }, true).big, "Nothing here is called machine-written.");
});

test("drop line: on the teacher's own texts it never guesses who wrote the flagged essay", () => {
  const l = dropLine({ flagged: 9, fell: 2, through: 0, machines: 0, asked: 7, askedTotal: 12 }, null, true);
  assert.equal(l.big, "2 of those 9 are writing you watched.");
  assert.equal(l.small, "There was no machine essay to compare with. 7 of 12 slips from the flagged essay sit above the bar. Nobody knows who wrote those.");
});

test("result line: opens with the watched writing and puts Ask First next to it", () => {
  const v = resultLine([row("TMR AI text detector (2026)", [4, 5], [3, 3]), row("A", [0, 5], [3, 3])], row("Ask First", [1, 5], [2, 2]));
  assert.equal(v.line, "You watched this student write, and the TMR detector still flagged 4 of 5 paragraphs. Ask First flagged 1 of 5.");
  assert.equal(resultLine([row("A", [0, 5], [3, 3])]).line, "No detector flagged the writing you watched.");
});

test("result line: says so when the flagged essay itself was never scored", () => {
  const none = (r: DetectorRow) => ({ ...r, essay: { flagged: 0, total: 0 } });
  for (const r of [row("A", [2, 5], [3, 3]), row("A", [2, 5], null), row("A", [0, 1], null)]) assert.match(resultLine([none(r)]).detail, /essay itself was not scored/);
  assert.doesNotMatch(resultLine([row("A", [2, 5], [3, 3])]).detail, /not scored/);
});

const wrap = (t: string, w = 80) => t.replace(new RegExp(`(.{1,${w}})(\\s|$)`, "g"), "$1\n");
const prose = (n: number, tag: string) => Array.from({ length: n }, (_, i) => sentence(12, `${tag}${i}x`)).join(" ");

test("text copied from a PDF: wrapped lines are joined, with or without blank lines between paragraphs", () => {
  const [a, b] = [prose(6, "a"), prose(6, "b")];
  assert.deepEqual(splitParagraphs(`${wrap(a)}\n${wrap(b)}`), { kept: [a, b], tooShort: 0 });
  const run = splitParagraphs(wrap(`${a} ${b} ${prose(10, "c")}`));
  assert.equal(run.kept.join(" "), `${a} ${b} ${prose(10, "c")}`);
  assert.deepEqual(splitParagraphs(wrap(a).replace(/\n/g, "\r\n")).kept, [a]);
});

test("a name and a class at the top never join the essay", () => {
  const a = prose(8, "a");
  const r = splitParagraphs(`Jo Example\nMs Teacher\nEnglish 10\n${wrap(a)}`);
  assert.deepEqual(r.kept, [a]);
  assert.equal(r.tooShort, 3);
});

test("paragraphs on single line breaks still split, and one endless line is cut", () => {
  const [a, b] = [prose(4, "a"), prose(4, "b")];
  assert.deepEqual(splitParagraphs(`${a}\n${b}`).kept, [a, b]);
  const endless = Array.from({ length: 450 }, (_, i) => `w${i}`).join(" ");
  const r = splitParagraphs(endless);
  assert.ok(r.kept.every((p) => p.split(" ").length <= 180));
  assert.equal(r.kept.join(" "), endless);
});

test("every one of the 749 public essays passes the English check, other languages do not", () => {
  const all = JSON.parse(readFileSync(new URL("../spike/data/all_data.json", import.meta.url), "utf8")) as { text: string }[];
  assert.equal(all.filter((r) => !looksEnglish(r.text)).length, 0);
  for (const t of [
    "La gratitud es una forma de mirar lo que tenemos y no solo lo que nos falta. Cuando mi familia se mudó a otra ciudad, yo no conocía a nadie en la escuela, y un compañero me invitó a comer con él todos los días de la primera semana.",
    "Die Dankbarkeit ist eine Art, auf das zu schauen, was wir haben, und nicht nur auf das, was uns fehlt. Als meine Familie in eine andere Stadt zog, kannte ich niemanden in der Schule, und ein Mitschüler lud mich jeden Tag zum Essen ein.",
    "La gratitude est une façon de regarder ce que nous avons et pas seulement ce qui nous manque. Quand ma famille a déménagé dans une autre ville, je ne connaissais personne à l'école, et un camarade m'a invité à manger avec lui chaque jour.",
  ]) assert.equal(looksEnglish(t), false);
});

test("the same text in both boxes is caught, whole or in part", () => {
  const a = prose(4, "a");
  assert.ok(sameText(a, wrap(a)));
  assert.ok(sameText(`${a} ${prose(3, "b")}`, a));
  assert.ok(!sameText(a, prose(4, "b")));
});

test("a straight apostrophe finds the curly one, and the essay's own text is what is printed", () => {
  const essay = "I learned golf on my grandfather\u2019s couch. I said a big \u201cthank you.\u201d";
  const r = checkQuestions(essay, [
    { quote: "I learned golf on my grandfather's couch.", question: "Why the couch?" },
    { quote: 'I said a big "thank you".', question: "Why big?" },
  ]);
  assert.deepEqual(r.kept.map((q) => q.quote), ["I learned golf on my grandfather\u2019s couch."]);
  assert.match(r.dropped[0].reason, /word for word/);
});
