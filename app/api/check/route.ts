import { hostAwake, scoreParagraphs } from "@/lib/detectors";
import { splitParagraphs, countFlags, agreeScores, AGREE, looksEnglish, sameText, shown, resultLine, checkQuestions, parseJsonArray, TOOLS_QUESTION, MIN_WORDS, type DetectorRow } from "@/lib/core";

import { makeLimiter, overLimit } from "@/lib/limit";

export const runtime = "nodejs";
export const maxDuration = 300;

const CLAUDE_MODEL = "claude-haiku-5-5";
const MAX_CHARS = 20000;
const allowed = makeLimiter(5);

type Part<T> = { connected: true; value: T } | { connected: false; why: string };

async function claude(key: string, prompt: string, maxTokens: number): Promise<string> {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: maxTokens, thinking: { type: "disabled" }, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(90_000),
  });
  if (r.status === 401 || r.status === 403) throw new Error("The Claude API refused the key.");
  if (!r.ok) throw new Error(`The Claude API answered with error ${r.status}.`);
  const data = await r.json();
  // The reply can start with a thinking block, so look for the text and never assume it comes first.
  return String(data?.content?.find((b: any) => b?.type === "text")?.text ?? "");
}

// Our own messages are written for a teacher. A raw network error is not, so it is left out.
const why = (e: unknown) => (e instanceof Error && /^The (detector|Claude)/.test(e.message) ? e.message : "");
const OFF = "Claude is switched off on this server";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON." }, { status: 400 });
  }
  const essay = String(body?.essay ?? "").trim();
  const watched = String(body?.watched ?? "").trim();
  const prompt = String(body?.prompt ?? "").trim().slice(0, 1000);
  if (!essay || !watched) return Response.json({ error: "Paste both the flagged essay and the watched writing." }, { status: 400 });
  if (essay.length > MAX_CHARS || watched.length > MAX_CHARS)
    return Response.json({ error: `Each text can be at most ${MAX_CHARS} characters.` }, { status: 400 });

  if (sameText(essay, watched))
    return Response.json({ error: "Both boxes hold the same text. The second needs different writing, something you watched this student do." }, { status: 400 });
  if (!looksEnglish(essay) || !looksEnglish(watched))
    return Response.json({ error: "These detectors were made for English, and this does not look like English. A score here would mean nothing, so none was made." }, { status: 400 });

  if (overLimit(allowed, req)) return Response.json({ error: "Too many checks from this network. Try again in ten minutes." }, { status: 429 });

  const key = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  const host = (process.env.DETECTOR_URL ?? "").trim().replace(/\/$/, "");
  const essayWords = essay.split(/\s+/).length;

  // 1. Machine-written control essay on the same prompt.
  let control: Part<string>;
  if (!key) control = { connected: false, why: `${OFF}, so there is no machine essay to compare with.` };
  else if (!prompt) control = { connected: false, why: "No control essay: the assignment prompt was left empty." };
  else {
    try {
      const text = await claude(
        key,
        `Write an essay of about ${essayWords} words answering this school assignment. Plain text only, a blank line between paragraphs, no title.\n\nAssignment: ${prompt}`,
        Math.min(4000, Math.round(essayWords * 2.5) + 300),
      );
      control = text.trim() ? { connected: true, value: text.trim() } : { connected: false, why: "Claude returned an empty essay." };
    } catch (e) {
      control = { connected: false, why: `Claude did not answer, so there is no machine essay to compare with. ${why(e)}`.trim() };
    }
  }

  // 2. Every detector on every paragraph of all three texts.
  const parts = {
    essay: splitParagraphs(essay),
    watched: splitParagraphs(watched),
    control: control.connected ? splitParagraphs(control.value) : { kept: [], tooShort: 0 },
  };
  const all = [...parts.essay.kept, ...parts.watched.kept, ...parts.control.kept];
  let detectors: Part<{ threshold: number; seconds: number; list: any[]; rows: DetectorRow[]; askFirst: DetectorRow | null }>;
  if (!host) detectors = { connected: false, why: "The detectors are switched off on this server, so there are no scores." };
  else if (!all.length) detectors = { connected: false, why: `No paragraph of ${MIN_WORDS} words or more to score.` };
  else {
    try {
      const d = await scoreParagraphs(host, all);
      const a = parts.essay.kept.length;
      const b = a + parts.watched.kept.length;
      const list = (d.detectors as any[]).map(shown).map((x) => {
        if (!Array.isArray(x.scores) || x.scores.length !== all.length) throw new Error("The detector host sent back the wrong number of scores.");
        return {
          id: x.id, name: x.name, license: x.license, warning: x.warning,
          essay: x.scores.slice(0, a), watched: x.scores.slice(a, b), control: x.scores.slice(b),
        };
      });
      const rows: DetectorRow[] = list.map((x) => ({
        name: x.name,
        essay: countFlags(x.essay, d.threshold),
        watched: countFlags(x.watched, d.threshold),
        control: control.connected ? countFlags(x.control, d.threshold) : null,
      }));
      const trio = AGREE.map((id) => list.find((x) => x.id === id));
      const agreed = (k: "essay" | "watched" | "control") => countFlags(agreeScores(trio.map((x) => x?.[k])), d.threshold);
      const askFirst: DetectorRow | null = trio.every(Boolean)
        ? { name: "Ask First", essay: agreed("essay"), watched: agreed("watched"), control: control.connected ? agreed("control") : null }
        : null;
      detectors = { connected: true, value: { threshold: d.threshold, seconds: d.seconds, list, rows, askFirst } };
    } catch (e) {
      detectors = { connected: false, why: `The detectors did not answer, so there are no scores. Wait a minute and try again. ${why(e)}`.trim() };
    }
  }

  // 3. Questions only the author could answer. Each quote is checked in code.
  // Claude gets the scored paragraphs, not the page as pasted, so a name or a class at the top never reaches it.
  const read = parts.essay.kept.join("\n\n");
  let questions: Part<{ kept: any[]; dropped: any[] }>;
  if (!key) questions = { connected: false, why: `${OFF}, so it wrote no questions.` };
  else if (!parts.essay.kept.length) questions = { connected: false, why: `The essay has no paragraph of ${MIN_WORDS} words or more, so there is too little to ask about.` };
  else {
    try {
      const reply = await claude(
        key,
        `A teacher will talk with a student about the essay below. Write 8 short questions that only the person who wrote the essay could answer well. Each question is about a choice or a meaning in one sentence: why this example, what a word means here, what was left out, what came before this idea. Never ask about files, timestamps or tools. Never accuse. Quote the sentence exactly as written, copied character for character.\n\nReply with only a JSON array of objects with keys "quote" and "question".\n\nESSAY:\n${read}`,
        2000,
      );
      const proposed = parseJsonArray(reply);
      questions = proposed
        ? { connected: true, value: checkQuestions(read, proposed, 5) }
        : { connected: false, why: "Claude's reply was not a list of questions. Run it again." };
    } catch (e) {
      questions = { connected: false, why: `Claude did not answer, so it wrote no questions. Try again. ${why(e)}`.trim() };
    }
  }

  return Response.json({
    model: CLAUDE_MODEL,
    toolsQuestion: TOOLS_QUESTION,
    paragraphs: { essay: parts.essay.kept, watched: parts.watched.kept, control: parts.control.kept },
    leftOut: { essay: parts.essay.tooShort, watched: parts.watched.tooShort, control: parts.control.tooShort, minWords: MIN_WORDS },
    control: control.connected ? { connected: true } : control,
    detectors,
    verdict: detectors.connected ? resultLine(detectors.value.rows, detectors.value.askFirst) : null,
    questions,
  });
}

export async function GET() {
  const host = (process.env.DETECTOR_URL ?? "").trim().replace(/\/$/, "");
  let detectorHost = "not set";
  if (host) detectorHost = (await hostAwake(host)) ? "awake" : "not answering";
  return Response.json({ claudeKey: Boolean((process.env.ANTHROPIC_API_KEY ?? "").trim()), detectorHost });
}
