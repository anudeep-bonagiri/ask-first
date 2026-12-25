// Core logic. No network, no storage. Everything here is covered by lib/core.test.ts.

export const MIN_WORDS = 30;
export const LONG_BLOCK_WORDS = 180;
export const PIECE_WORDS = 100;
export const MIN_WATCHED = 3; // fewer scored watched paragraphs than this and we say nothing
export const CLOSE_GAP = 0.25; // a detector "cannot tell" when the machine rate is not this much above the student's

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
export const squash = (s: string) => s.replace(/\s+/g, " ").trim();

export type Split = { kept: string[]; tooShort: number };

const ENDS = /[.!?:]["'”’)\]]*$/;

/** The paragraphs of one block with no blank line in it. Text copied from a PDF breaks every line in the
 *  middle of a sentence: those lines are joined again. Short lines at the top (a name, a class, a date) stay apart. */
function joinWrapped(block: string): string[] {
  const lines = block.split("\n").map(squash).filter(Boolean);
  const middle = [...lines.map((l) => l.length)].sort((a, b) => a - b)[Math.floor(lines.length / 2)] ?? 0;
  const top: string[] = [];
  while (lines.length > 2 && lines[0].length < middle * 0.6) top.push(lines.shift()!);
  const open = lines.slice(0, -1).filter((l) => !ENDS.test(l)).length;
  const wrapped = open * 2 >= lines.length - 1 && open > 0 && (lines.length > 2 || lines[0].length >= 45);
  return [...top, ...(wrapped ? [lines.join(" ")] : lines)];
}

/** Split on blank lines and real line breaks. A block over 180 words is cut into pieces of about 100 words,
 *  at sentence ends where there are any. Pieces under 30 words are counted and left out: detectors are least
 *  reliable on short text. */
export function splitParagraphs(text: string): Split {
  const pieces: string[] = [];
  for (const block of text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).flatMap(joinWrapped)) {
    if (words(block) <= LONG_BLOCK_WORDS) {
      pieces.push(block);
      continue;
    }
    let piece: string[] = [];
    // No sentence ends for 180 words: cut by count, so a detector never gets one endless paragraph.
    const parts = block.split(/(?<=[.!?])\s+/).flatMap((s) => {
      const w = s.split(" ");
      return w.length <= LONG_BLOCK_WORDS ? [s] : Array.from({ length: Math.ceil(w.length / PIECE_WORDS) }, (_, i) => w.slice(i * PIECE_WORDS, (i + 1) * PIECE_WORDS).join(" "));
    });
    for (const sentence of parts) {
      piece.push(sentence);
      if (words(piece.join(" ")) >= PIECE_WORDS) {
        pieces.push(piece.join(" "));
        piece = [];
      }
    }
    if (piece.length) pieces.push(piece.join(" "));
  }
  const kept = pieces.filter((p) => words(p) >= MIN_WORDS);
  return { kept, tooShort: pieces.length - kept.length };
}

const COMMON = new Set("the of and to in is that it for was with as his her he she they we i you be on are by at from this have had not but or an which their were been has my your can will would".split(" "));

/** The detectors learned from English. True when enough of the words are the small ones every English text is full of. */
export function looksEnglish(text: string): boolean {
  const w = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  return w.length < MIN_WORDS || w.filter((x) => COMMON.has(x)).length / w.length >= 0.15;
}

/** True when the watched writing is the flagged essay again, whole or in part. */
export function sameText(essay: string, watched: string): boolean {
  const [a, b] = [squash(essay), squash(watched)];
  return a.includes(b) || b.includes(a);
}

export type Count = { flagged: number; total: number };

/** A null score means the detector refused the paragraph (Vanguard needs 250 characters). It is left out, never counted as unflagged. */
export function countFlags(scores: (number | null)[], threshold: number): Count {
  const given = scores.filter((s): s is number => s !== null);
  return { flagged: given.filter((s) => s >= threshold).length, total: given.length };
}

/** Ask First's own check: a paragraph is flagged only when all of these detectors flag it. Chosen on one set of essays and tested on another, see spike/claims.py. */
export const AGREE = ["blueturboguy07/gpthero", "desklib/ai-text-detector-v1.01", "Oxidane/tmr-ai-text-detector"];

/** The lowest of the scores, so it passes a cutoff only when every detector does. Null when one refused the paragraph; empty when one is missing. */
export function agreeScores(all: ((number | null)[] | undefined)[]): (number | null)[] {
  if (!all.length || all.some((s) => !s)) return [];
  return all[0]!.map((_, i) => {
    const at = all.map((s) => s![i] ?? null);
    return at.some((x) => x === null) ? null : Math.min(...(at as number[]));
  });
}

/** On screen a detector goes by the name of the model it runs. GPTHero runs the open Vanguard model, and the About section credits both. */
export const shown = <T extends { name: string }>(d: T): T => ({ ...d, name: d.name.replace("GPTHero", "Vanguard detector") });

export type DetectorRow = { name: string; essay: Count; watched: Count; control: Count | null };
export type Verdict = { kind: "cannot" | "can" | "mixed" | "no-control" | "too-little"; line: string; detail: string };

const rate = (c: Count) => (c.total ? c.flagged / c.total : 0);

/** The detectors whose machine rate is not at least CLOSE_GAP above the rate on the human text. */
export function cannotTell(rows: { name: string; watched: Count; control: Count | null }[]) {
  return rows.filter((r) => r.control !== null && rate(r.control) - rate(r.watched) < CLOSE_GAP);
}

/** One plain line built only from the counts. It is about the detectors, never about the student.
 *  It opens with the writing the teacher watched, because that is the test nobody else runs. */
export function resultLine(rows: DetectorRow[], askFirst: DetectorRow | null = null): Verdict {
  const unread = rows.length && !rows[0].essay.total ? ` The flagged essay itself was not scored: no paragraph in it has ${MIN_WORDS} words or more.` : "";
  const watchedTotal = rows[0]?.watched.total ?? 0;
  if (!rows.length || watchedTotal < MIN_WATCHED) {
    return {
      kind: "too-little",
      line: "Not enough watched writing to test these detectors.",
      detail: `Paste at least ${MIN_WATCHED} paragraphs of ${MIN_WORDS} words or more that you saw the student write.${unread}`,
    };
  }
  // A detector that scored too few paragraphs says nothing either way, so it is named and left out.
  const thin = rows.filter((r) => r.watched.total < MIN_WATCHED || (r.control !== null && r.control.total === 0));
  const left = thin.length && thin.length < rows.length ? ` Left out, too few paragraphs long enough to score: ${thin.map((r) => r.name).join(", ")}.` : "";
  if (left) rows = rows.filter((r) => !thin.includes(r));
  const worst = rows.reduce((a, b) => (rate(b.watched) > rate(a.watched) ? b : a));
  const name = `the ${worst.name.replace(/ \(\d{4}\)$/, "").replace(/ (AI text |ChatGPT )?detector$/i, "")} detector`; // "TMR AI text detector (2026)" reads as "the TMR detector"
  const ours = askFirst && askFirst.watched.total >= MIN_WATCHED ? ` Ask First flagged ${askFirst.watched.flagged} of ${askFirst.watched.total}.` : "";
  const line = worst.watched.flagged
    ? `You watched this student write, and ${name} still flagged ${worst.watched.flagged} of ${worst.watched.total} paragraphs.${ours}`
    : "No detector flagged the writing you watched.";
  if (rows.some((r) => !r.control || r.control.total === 0)) {
    return {
      kind: "no-control",
      line,
      detail: `There is no machine-written essay to compare with, so this says nothing yet about a machine.${left}${unread}`,
    };
  }
  const cannot = cannotTell(rows);
  const rule = ` A detector counts as able to tell when it flags the machine essay at a rate at least ${CLOSE_GAP * 100} points above the student's watched writing.${left}${unread}`;
  if (cannot.length === rows.length) return { kind: "cannot", line, detail: "These detectors cannot tell this student from a machine." + rule };
  if (cannot.length === 0)
    return { kind: "can", line, detail: "All of these detectors flag the machine essay more than this student's watched writing. That is still not proof about the flagged essay." + rule };
  return {
    kind: "mixed",
    line,
    detail: `${cannot.length} of ${rows.length} detectors cannot tell this student from a machine: ${cannot.map((r) => r.name).join(", ")}.${rule}`,
  };
}

/** What the bar caught when it was let go, counted in slips: one detector's score for one paragraph. */
export type Drop = { flagged: number; fell: number; through: number; machines: number; asked: number; askedTotal: number };

/** The result of a drop: one big line about the people it caught, one small line about what it missed.
 *  noPlace is true when no cutoff at all would catch every machine slip and spare every person. */
export function dropLine(d: Drop, noPlace: boolean | null, watched = false): { big: string; small: string } {
  const [one, many] = watched ? ["is writing you watched", "are writing you watched"] : ["was written by a person", "were written by people"];
  const big = !d.flagged
    ? "Nothing here is called machine-written."
    : !d.fell
      ? `No slip above the bar ${one}.`
      : d.flagged === 1
        ? `The one slip above the bar ${one}.`
        : `${d.fell} of those ${d.flagged} ${d.fell === 1 ? one : many}.`;
  const small = [
    !d.machines
      ? "There was no machine essay to compare with."
      : d.through
        ? `${d.through} machine ${d.through === 1 ? "slip" : "slips"} got through.`
        : "Every machine slip was caught.",
    d.askedTotal ? `${d.asked} of ${d.askedTotal} slips from the flagged essay sit above the bar. Nobody knows who wrote those.` : "",
    noPlace === true ? "No place on this scale gets both mistakes to zero." : noPlace === false ? "Here, a bar between the two groups gets both mistakes to zero." : "",
  ];
  return { big, small: small.filter(Boolean).join(" ") };
}

export const TOOLS_QUESTION =
  "Which tools did you use while writing this? Include spell check, grammar checkers such as Grammarly, translation, and anything else.";

export type Question = { quote: string; question: string };
export type Dropped = { quote: string; question: string; reason: string };

const OFF_LIMITS = /\b(metadata|timestamps?|file (history|properties|name)|version history|revision history|edit history|keystrokes?|ip address)\b/i;
const JUDGING = /\b(did you (really )?(write|use (ai|chatgpt|a chatbot))|prove|admit|confess|cheat(ed|ing)?)\b/i;

/** Curly and straight quote marks count as the same. One character for one, so a place found here is the same place in the text. */
const plainMarks = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

/** Keep a question only if its quote is found word for word in the essay (line breaks and runs of
 *  spaces count as one space, curly and straight quote marks as the same). What is kept is the essay's own text. Everything dropped is returned with the reason, so the screen can list it. */
export function checkQuestions(essay: string, proposed: unknown, want = 5): { kept: Question[]; dropped: Dropped[] } {
  const hay = squash(essay);
  const kept: Question[] = [];
  const dropped: Dropped[] = [];
  const list = Array.isArray(proposed) ? proposed : [];
  for (const item of list) {
    const asked = squash(String((item as any)?.quote ?? ""));
    const at = asked ? plainMarks(hay).indexOf(plainMarks(asked)) : -1;
    const quote = at < 0 ? asked : hay.slice(at, at + asked.length);
    const question = squash(String((item as any)?.question ?? ""));
    const drop = (reason: string) => dropped.push({ quote, question, reason });
    if (!quote || !question) drop("Missing a quote or a question.");
    else if (words(quote) < 4) drop("The quote is under 4 words, too short to point at one sentence.");
    else if (at < 0) drop("The quoted sentence is not in the essay word for word.");
    else if (OFF_LIMITS.test(question)) drop("It asks about files or timestamps, not about the writing.");
    else if (JUDGING.test(question)) drop("It accuses or asks for a confession.");
    else if (kept.some((k) => k.quote === quote)) drop("Another question already uses this sentence.");
    else if (kept.length >= want) drop(`Only ${want} questions fit on the page.`);
    else kept.push({ quote, question });
  }
  return { kept, dropped };
}

/** Pull the JSON array out of a model reply. Returns null when there is none. */
export function parseJsonArray(reply: string): unknown[] | null {
  const start = reply.indexOf("[");
  const end = reply.lastIndexOf("]");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(reply.slice(start, end + 1));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
