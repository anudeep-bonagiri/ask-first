"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import sampleRun from "@/lib/sample.json";
import finished from "@/lib/finished.json";
import benchRun from "@/spike/out/bench.json";
import singleRun from "@/spike/out/paragraphs.json";
import famous from "@/spike/out/famous.json";
import freshRun from "@/spike/out/fresh.json";
import { AGREE, cannotTell, CLOSE_GAP, shown } from "@/lib/core";
import questions from "@/lib/questions.json";
import { Machine, refusalNotes, type Slip, type Lane } from "./Machine";

type Count = { flagged: number; total: number };
type Row = { name: string; essay: Count; watched: Count; control: Count | null };
type Det = { id: string; name: string; license: string; warning: string; essay: (number | null)[]; watched: (number | null)[]; control: (number | null)[] };
type Result = {
  model: string;
  toolsQuestion: string;
  paragraphs?: { essay: string[]; watched: string[]; control: string[] };
  leftOut: { essay: number; watched: number; control: number; minWords: number };
  control: { connected: boolean; why?: string };
  detectors: { connected: true; value: { threshold: number; seconds: number; list: Det[]; rows: Row[]; askFirst: Row | null } } | { connected: false; why: string };
  verdict: { kind: string; line: string; detail: string } | null;
  questions:
    | { connected: true; value: { kept: { quote: string; question: string }[]; dropped: { quote: string; question: string; reason: string }[] } }
    | { connected: false; why: string };
};
type Status = { claudeKey: boolean; detectorHost: string };

const sample = { ...sampleRun, detectors: sampleRun.detectors.map(shown), more: sampleRun.more.map(shown) };
const bench = { ...benchRun, detectors: benchRun.detectors.map(shown) };
const single = { ...singleRun, detectors: singleRun.detectors.map(shown) };
const count = (c: Count) => `${c.flagged} of ${c.total}`;
// Our rule first, then the detectors on their own, best first. Worked out by spike/claims.py.
const [us] = bench.detectors;
const [one] = single.detectors; // the same rule on single paragraphs, spike/paragraphs.py
const oneVanguard = single.detectors.find((d) => d.id === "blueturboguy07/gpthero")!;
const n = (x: number) => x.toLocaleString("en-US");
// The same rule on student essays it was not chosen on, spike/fresh_count.py. The plan is docs/FRESH_TEST.md.
const fresh = (group: "human" | "learners" | "machine" | "machine_2026" | "styled", what: "essays" | "paragraphs" | "any_paragraph" = "essays") => freshRun.groups[group][what]["ask-first"];
const FRESH_PLAN = "https://github.com/anudeep-bonagiri/ask-first/blob/master/docs/FRESH_TEST.md";
const ours = bench.detectors.filter((d) => AGREE.includes(d.id));
const PASTE = "Paste your own essay";
// "Desklib AI text detector (2025)" is "Desklib" in the first column of a table.
const plainName = (name: string) => name.replace(/ \(\d{4}\)$/, "").replace(/ (AI text |ChatGPT )?detector$/i, "");
const LANES = sample.detectors.length; // the chart has room for four; the tables show all of them
// Real essays that GPT-4 polished, flagged by our rule. Worked out by spike/claims.py.
const POLISHED = `${bench.polished.flagged} of ${bench.polished.total}`;
const GEDE = "https://github.com/lukasgehring/Assessing-LLM-Text-Detection-in-Educational-Contexts";
const LIANG = "https://hai.stanford.edu/news/ai-detectors-biased-against-non-native-english-writers";

function Dots({ scores, threshold }: { scores: (number | null)[]; threshold: number }) {
  return (
    <span className="dots" aria-hidden>
      {scores.map((s, i) => (
        <i key={i} className={s === null ? "box none" : s >= threshold ? "box on" : "box"} title={`Paragraph ${i + 1}: ${s === null ? "too short for this detector" : `machine score ${s.toFixed(2)}`}`} />
      ))}
    </span>
  );
}

// The sample case: public texts and the scores of the recorded run, built by scripts/sample.py.
type SampleKey = "learners" | "college" | "machine";
const SAMPLE: Record<SampleKey, { kind: Slip["kind"]; plain: string; label: (i: number, n: number) => string }> = {
  learners: { kind: "p", plain: "the English learners' essays", label: (i, n) => `A real person wrote this. English learner, TOEFL essay ${i} of ${n}.` },
  college: { kind: "p", plain: "the college essay", label: (i, n) => `A real person wrote this. College student, piece ${i} of ${n} of one essay.` },
  machine: { kind: "m", plain: "the machine essay", label: (i, n) => `A machine wrote this. GPT-3.5 essay, paragraph ${i} of ${n}.` },
};
const SAMPLE_KEYS = Object.keys(SAMPLE) as SampleKey[];
// Twelve famous old texts through the same detectors, spike/famous.mjs. A text is accused when one of its passages is flagged.
const oursAccused = famous.rows.filter((r) => r.askFirst.some(Boolean)).length;
const openaiAccused = famous.rows.filter((r) => r.detectorsThatFlagged.some((d) => d.startsWith("OpenAI"))).length;
const constitution = famous.rows[0];
// The model behind a score. Vanguard runs inside an open tool, credited with its link in the About section.
const modelId = (id: string) => (id === "blueturboguy07/gpthero" ? "ShantanuT01/vanguard-ai-text-detector" : id);
const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
const repo = (d: { name: string; id: string }) => (d.id === "blueturboguy07/gpthero" ? `https://github.com/${d.id}` : `https://huggingface.co/${d.id}`);

// One slip per paragraph per detector. A null score is a refusal: no slip, and the lane says so.
function toSlips(groups: { key: string; kind: Slip["kind"]; paragraphs: string[]; label: (i: number, n: number) => string; scores: (number | null)[][] }[]): Slip[] {
  return groups.flatMap((g) =>
    g.paragraphs.flatMap((text, i) => {
      const scores = g.scores.map((row) => row[i] ?? null);
      return scores.flatMap((score, lane) =>
        score === null ? [] : [{ id: `${g.key}-${i}-${lane}`, lane, score, words: wordCount(text), kind: g.kind, para: `${g.key}-${i}`, label: g.label(i + 1, g.paragraphs.length), text, scores }],
      );
    }),
  );
}
const sampleSlips = toSlips(
  SAMPLE_KEYS.map((key) => ({ key, kind: SAMPLE[key].kind, paragraphs: sample.paragraphs[key], label: SAMPLE[key].label, scores: sample.detectors.map((d) => d[key].scores) })),
);
const sampleLanes: Lane[] = sample.detectors.map((d) => ({ name: d.name }));
const sampleCannot = (human: "learners" | "college") =>
  cannotTell(sample.detectors.map((d) => ({ name: d.name, watched: d[human], control: d.machine })));

// The sample questions: one recorded reply, written for the sample college essay. A question is shown
// only if its quote is in that essay word for word, checked again here.
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const sampleQs = questions.kept.filter((q) => sample.paragraphs[questions.essay as SampleKey].some((p) => flat(p).includes(flat(q.quote))));
const sampleNotes = refusalNotes(sampleSlips, sampleLanes);

function Asked({ q }: { q: { quote: string; question: string } }) {
  return (
    <div className="asked">
      <blockquote><mark>“{q.quote}”</mark></blockquote>
      <p>{q.question}</p>
    </div>
  );
}

function SampleFinding() {
  const all = sample.detectors.length;
  const told = (human: "learners" | "college") => {
    const c = sampleCannot(human);
    const who = SAMPLE[human].plain;
    if (c.length === 0) return `All ${all} detectors could tell ${who} from the machine essay.`;
    if (c.length === all) return `None of the ${all} detectors could tell ${who} from the machine essay.`;
    return `${c.length} of ${all} could not tell ${who} from the machine essay: ${c.map((r) => r.name).join(", ")}.`;
  };
  return (
    <p className="detail">
      {told("learners")} {told("college")} A detector counts as able to tell when it flags the machine essay at a rate at least {CLOSE_GAP * 100} points above the human text.
    </p>
  );
}

export default function Page() {
  const [essay, setEssay] = useState("");
  const [watched, setWatched] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [saved, setSaved] = useState(false); // the result on screen is the saved one
  const answer = useRef<HTMLElement>(null);
  const [faceUp, setFaceUp] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const aboutRef = useRef<HTMLDetailsElement>(null);
  const firstBox = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/check").then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(() => {
    // A link can open the sample with the names already face up: /?names=up
    if (new URLSearchParams(window.location.search).get("names") === "up") setFaceUp(true);
  }, []);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSeconds(0);
    setError("");
    setResult(null);
    setSaved(false);
    try {
      const r = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ essay, watched, prompt }) });
      const d = await r.json();
      if (!r.ok) setError(d.error ?? "Something went wrong.");
      else setResult(d);
    } catch {
      setError("The server did not answer. Nothing was saved. Try again.");
    }
    setBusy(false);
  }

  // One real check, saved, so nobody has to find two texts and wait to see what comes out.
  function seeFinished() {
    setError("");
    setSaved(true);
    setResult(finished as unknown as Result);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => requestAnimationFrame(() => answer.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" })));
  }

  function toPaste() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    firstBox.current?.focus({ preventScroll: true });
  }

  // Said only once someone starts to paste, so they know before they go and find the second text.
  const asleep = status?.detectorHost === "not answering";
  const scoringOff = status?.detectorHost === "not set";
  const offNote = !status || !essay.trim() || result ? "" : [
    asleep ? "The detectors are not answering yet. They may be asleep, and then the first check can take a few minutes." : "",
    scoringOff ? "The detectors are switched off right now, so you will get no counts." : "",
    !status.claudeKey ? "Claude is switched off right now, so you will get only the fixed first question." : "",
  ].filter(Boolean).join(" ");
  const det = result?.detectors.connected ? result.detectors.value : null;
  const qs = result?.questions.connected ? result.questions.value : null;
  const chart = det ? det.list.slice(0, LANES) : [];
  const liveSlips: Slip[] =
    result?.paragraphs && det
      ? toSlips([
          { key: "essay", kind: "q", paragraphs: result.paragraphs.essay, label: (i, n) => `The flagged essay, paragraph ${i} of ${n}. Nobody knows who wrote it.`, scores: chart.map((d) => d.essay) },
          { key: "watched", kind: "p", paragraphs: result.paragraphs.watched, label: (i, n) => `Writing you watched, paragraph ${i} of ${n}. The student wrote it.`, scores: chart.map((d) => d.watched) },
          ...(result.control.connected
            ? [{ key: "control", kind: "m" as const, paragraphs: result.paragraphs.control, label: (i: number, n: number) => `Machine control by ${result.model}, paragraph ${i} of ${n}.`, scores: chart.map((d) => d.control) }]
            : []),
        ])
      : [];
  return (
    <main>
      <Machine
        key={faceUp ? "up" : "down"}
        variant="first"
        slips={sampleSlips}
        lanes={sampleLanes}
        start={sample.threshold}
        initialUp={faceUp}
        title={<h1>For teachers: test the detector before you accuse.</h1>}
        hint="Four AI detectors scored these paragraphs. People wrote some of them."
        action="See who wrote them"
        caption="Recorded sample"
        onNext={{ label: PASTE, go: toPaste }}
        nav={<a href="#about" onClick={() => aboutRef.current && (aboutRef.current.open = true)}>About</a>}
      />

      <div className="below">
      <form onSubmit={run} className="screen" ref={formRef} id="paste">
        <h2>{PASTE}</h2>
        {!busy && !result && <p className="handy">Nothing to paste? <button type="button" className="link" onClick={seeFinished}>See a finished check</button></p>}
        <label>
          <b>1. The flagged essay</b>
          <span>Take the student's name out first. We save nothing. The text goes to Hugging Face for the scores and to Anthropic for the questions.</span>
          <textarea ref={firstBox} value={essay} onChange={(e) => setEssay(e.target.value)} rows={5} required />
        </label>
        <label>
          <b>2. Writing you watched this student do</b>
          <span>In-class work you saw them write, at least 3 paragraphs. Or paste your own writing to test the detectors on you.</span>
          <textarea value={watched} onChange={(e) => setWatched(e.target.value)} rows={5} required />
        </label>
        <label>
          <b>3. The assignment prompt</b>
          <span>Claude writes a machine essay on the same prompt, as a control.</span>
          <input value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1000} />
        </label>
        {offNote && <p className="off-box" role="status">{offNote}</p>}
        <button className="go" disabled={busy}>{busy ? `Working, ${seconds}s` : "Test the detectors"}</button>
        {busy && <p className="detail" role="status">This can take a few minutes if the detectors were asleep.</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </form>

      {result && (
        <>
          <section className="screen" ref={answer}>
            <h2>What the detectors did</h2>
            {saved && <p className="detail">A finished check from December 24, saved as it came back. Public essays, not a real student: a machine essay as the flagged one, and five paragraphs by English learners as the watched writing.</p>}
            {det ? (
              <>
                <p className={`verdict ${result.verdict?.kind}`}>{result.verdict?.line}</p>
                <p className="detail">{result.verdict?.detail}</p>
              </>
            ) : (
              <p className="off-box">{result.detectors.connected ? "" : result.detectors.why}</p>
            )}
            {liveSlips.length > 0 && det && (
              <Machine
                variant="embed"
                slips={liveSlips}
                lanes={chart.map((d) => ({ name: d.name }))}
                start={det.threshold}
                title={<h3>Move the bar on these texts</h3>}
                hint="Each slip is one of the paragraphs, at the score it got."
                action="Turn the slips over"
              />
            )}
            {det && (
              <>
                <table>
                  <thead>
                    <tr>
                      <th>Paragraphs flagged as machine-written</th>
                      <th>The flagged essay</th>
                      <th>Writing you watched</th>
                      <th>Claude control essay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {det.askFirst && (
                      <tr className="us">
                        <th>Ask First<small>Flagged only when Vanguard, Desklib and TMR all agree. In our test it still wrongly flagged {one.human.flagged} of {one.human.total} real paragraphs.</small></th>
                        <td><strong>{count(det.askFirst.essay)}</strong></td>
                        <td><strong>{count(det.askFirst.watched)}</strong></td>
                        <td>{det.askFirst.control ? <strong>{count(det.askFirst.control)}</strong> : <em>no essay</em>}</td>
                      </tr>
                    )}
                    {det.rows.map((r, i) => (
                      <tr key={r.name}>
                        <th>
                          {r.name}
                          <small>{modelId(det.list[i].id)}. License: {det.list[i].license}. {det.list[i].warning}</small>
                        </th>
                        <td><strong>{count(r.essay)}</strong><Dots scores={det.list[i].essay} threshold={det.threshold} /></td>
                        <td><strong>{count(r.watched)}</strong><Dots scores={det.list[i].watched} threshold={det.threshold} /></td>
                        <td>{r.control ? <><strong>{count(r.control)}</strong><Dots scores={det.list[i].control} threshold={det.threshold} /></> : <em>no essay</em>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="detail">
                  The chart shows the first four. One square per paragraph. A filled square means a machine score of {det.threshold} or more. Scoring took {det.seconds}s.
                  {!result.control.connected && ` Control essay: ${result.control.why}`}
                </p>
                <p className="detail">
                  This is a test of these detectors on this student's paragraphs. It is not a general accuracy figure and it is not a finding about the student.
                  A Stanford study found detectors flagged more than half of essays by non-native English writers:{" "}
                  <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>.
                </p>
              </>
            )}
          </section>

          <section className="screen">
            <h2>Left out or refused</h2>
            <ul>
              <li>Paragraphs under {result.leftOut.minWords} words, not scored: {result.leftOut.essay} in the essay, {result.leftOut.watched} in the watched writing, {result.leftOut.control} in the control.</li>
              {qs ? (
                qs.dropped.length ? qs.dropped.map((d, i) => <li key={i}>Question left out: “{d.question}” {d.reason}</li>) : <li>No question was left out.</li>
              ) : (
                <li>Questions: {result.questions.connected ? "" : result.questions.why}</li>
              )}
              <li>No verdict, no probability that the student cheated, no grading of answers. The tool does not make these.</li>
            </ul>
          </section>

          <section className="plan">
            <div className="screen bar">
              <h2>The one-page plan</h2>
              <button type="button" className="go" onClick={() => window.print()}>Print</button>
            </div>
            <div className="half">
              <h3>Teacher sheet: questions to ask, with room for the answers</h3>
              <ol>
                <li>
                  <p>{result.toolsQuestion}</p>
                  <div className="lines" />
                </li>
                {qs?.kept.map((q, i) => (
                  <li key={i}>
                    <blockquote><mark>“{q.quote}”</mark></blockquote>
                    <p>{q.question}</p>
                    <div className="lines" />
                  </li>
                ))}
              </ol>
              {!qs && <p className="off-box">Essay questions: {result.questions.connected ? "" : result.questions.why} Only the fixed first question is shown.</p>}
              {qs && qs.kept.length < 5 && <p className="detail">Only {qs.kept.length} of 5 essay questions passed the quote check.</p>}
              <p className="detail">Write the answers down. Ask about choices and meaning in the text. Do not ask about files or timestamps.</p>
            </div>
            <div className="half">
              <h3>Notice for the student</h3>
              <p>
                Your teacher would like to talk with you about your essay. This is a conversation, not an accusation. You will be asked which tools you used and about the passages below. Your answers will be written down, and you can ask to see them.
              </p>
              {qs && qs.kept.length > 0 && <ul>{qs.kept.map((q, i) => <li key={i}>“{q.quote}”</li>)}</ul>}
              {det && (
                <p>
                  Six open AI detectors were tested on writing you did in class.
                  {det.rows.map((r) => ` ${r.name} flagged ${count(r.watched)} of those paragraphs.`).join("")}
                </p>
              )}
              <p>
                AI detectors make mistakes. The maker of one of them writes on its model card: “it is strongly suggested not to use it as a ChatGPT detector for the purposes of making grave allegations of academic misconduct against undergraduates and others.”
              </p>
            </div>
          </section>
        </>
      )}

      {sampleQs.length > 0 && (
        <section className="screen five" id="five">
          <h2>Then ask {sampleQs.length} questions only the author could answer</h2>
          <Asked q={sampleQs[0]} />
          <p className="detail">Sample. Claude wrote it for the college essay on the chart.</p>
          <details>
            <summary>See the other {sampleQs.length - 1}</summary>
            {sampleQs.slice(1).map((q) => <Asked key={q.quote} q={q} />)}
            <p className="detail">
              Claude ({questions.model}) wrote these on {questions.recorded} from the same instructions this page uses for your essay. The code kept a question only if its quoted sentence is in the essay word for word.
              {questions.dropped > 0 && ` ${questions.dropped} more passed the check and were left out, because only ${sampleQs.length} fit on the page.`} On your own essay you print them with room for the answers.
            </p>
          </details>
        </section>
      )}

      <div className="rest">
        <section className="screen bench" id="famous">
          <h2>{constitution.detectorsThatFlagged.length} of 6 AI detectors say the US Constitution was written by AI</h2>
          <p>
            I gave the same six detectors twelve famous texts, all written long before ChatGPT. OpenAI&rsquo;s own detector, from 2019, accused {openaiAccused}. Ask First accused {oursAccused}, the Bible.
          </p>
          <table>
            <thead>
              <tr><th>Famous text</th><th>Detectors that accused it, of 6</th><th>Ask First</th></tr>
            </thead>
            <tbody>
              {famous.rows.map((r) => (
                <tr key={r.name}><th scope="row">{r.name}, {r.year}</th><td>{r.detectorsThatFlagged.length}</td><td>{r.askFirst.some(Boolean) ? "wrong" : "clear"}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="detail">Up to three passages of each, one run on December 24, list chosen before the run. One flagged passage counts as accused. The detectors have surely seen these texts in training, so this shows how they misfire. It is not an accuracy test.</p>
        </section>

        <section className="screen bench" id="bench">
          <h2>It still wrongly flags {us.human.flagged} of {us.human.total} real essays</h2>
          <p>
            That is why you ask first. It flags an essay only when three detectors agree. On its own, each of those three wrongly flagged between{" "}
            {Math.min(...ours.map((d) => d.human.flagged))} and {Math.max(...ours.map((d) => d.human.flagged))}.
          </p>
          <p>
            On single paragraphs, which is what this page scores, it wrongly flags {one.human.flagged} of {one.human.total} real ones and catches {one.machine.flagged} of {one.machine.total} machine ones.
          </p>
          <p>
            On {n(fresh("human").total)} student essays I didn&rsquo;t choose it on, it wrongly flags {n(fresh("human").flagged)}. But {n(fresh("human", "any_paragraph").flagged)} of {n(fresh("human", "any_paragraph").total)} get at least one paragraph wrongly flagged.
          </p>
          <table>
            <thead>
              <tr><th>Essays I chose the rule on</th><th>Machine essays caught, of {us.machine.total}</th><th>Real essays wrongly flagged, of {us.human.total}</th><th>English learners among those, of {us.learners.total}</th></tr>
            </thead>
            <tbody>
              {bench.detectors.map((d) => (
                <tr key={d.id} className={d === us ? "us" : undefined}><th scope="row">{plainName(d.name)}</th><td>{d.machine.flagged}</td><td>{d.human.flagged}</td><td>{d.learners.flagged}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="screen bench">
          <h2>On an easier set, {us.second.human.flagged} of {us.second.human.total}</h2>
          <p>
            Student essays against plain essays by two chatbots. All of these detectors do better here, and the rule was already chosen.
          </p>
          <table>
            <thead>
              <tr><th>Essays it had never seen</th><th>Machine essays caught, of {us.second.machine.total}</th><th>Real essays wrongly flagged, of {us.second.human.total}</th></tr>
            </thead>
            <tbody>
              {bench.detectors.map((d) => (
                <tr key={d.id} className={d === us ? "us" : undefined}><th scope="row">{plainName(d.name)}</th><td>{d.second.machine.flagged}</td><td>{d.second.human.flagged}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <details className="screen about" id="about" ref={aboutRef}>
          <summary>About the chart, the six detectors and the tests</summary>
          <h3>The chart</h3>
          <p>
            It is <Link href="/proof" prefetch={false}>a recorded run</Link>. Sample, not a real student: public texts from <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a> (MIT license), with the real scores four open detectors gave them.
            {sampleNotes.map((f) => ` ${f}`).join("")} They are open, so anyone can run them again and check. Paid school tools are closed. The tables add two more open detectors.
          </p>
          <p>
            Each slip is one paragraph, set at the machine score one detector gave it, from 0.0 at the floor to 1.0 at the top, so the same {new Set(sampleSlips.map((x) => x.para)).size} paragraphs appear under every detector. Its width is its word count. A detector calls a paragraph machine-written when the score is at or above the line. The recorded run used {sample.threshold}.
          </p>
          <SampleFinding />
          <table>
            <thead>
              <tr>
                <th>Paragraphs flagged as machine-written at {sample.threshold}</th>
                <th>English learners, 8 real TOEFL essays</th>
                <th>College student, 1 real essay in 6 pieces</th>
                <th>Machine, 1 GPT-3.5 essay</th>
              </tr>
            </thead>
            <tbody>
              {sample.detectors.map((d) => (
                <tr key={d.id}>
                  <th>{d.name}</th>
                  {SAMPLE_KEYS.map((k) => (
                    <td key={k}>
                      <strong>{count(d[k])}</strong>
                      <Dots scores={d[k].scores} threshold={sample.threshold} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <h3>The six detectors</h3>
          <ul>
            {[...sample.detectors, ...sample.more].map((d) => (
              <li key={d.id}>
                <b>{d.name}</b>{" "}
                <a href={repo(d)} target="_blank" rel="noopener noreferrer">{d.id}</a>. License: {d.license}. {d.warning}
              </li>
            ))}
          </ul>
          <p>Vanguard is run through <a href="https://github.com/blueturboguy07/gpthero" target="_blank" rel="noopener noreferrer">GPTHero</a>, an open tool that adds nine counts of writing style to the Vanguard model. It refuses paragraphs under 250 characters. Those are shown as too short, never as cleared.</p>

          <h3>Where your text goes</h3>
          <p>
            This site saves nothing. Your paragraphs go to our detector server on Hugging Face, which saves nothing either. The essay and the prompt go to Anthropic, which says it <a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data" target="_blank" rel="noopener noreferrer">deletes API text within 30 days</a>, with some exceptions.
          </p>

          <h3>The rules</h3>
          <p>Ask First flags a paragraph only when Vanguard, Desklib and TMR all flag it.</p>
          <p>A paragraph is flagged at a machine score of {sample.threshold} or more. Paragraphs under 30 words are left out, because detectors are least reliable on short text.</p>
          <p>A detector counts as able to tell when it flags the machine essay at a rate at least {CLOSE_GAP * 100} points above the watched writing. That rule is this page's own choice. It is not from a paper.</p>
          <p>
            A Stanford study found detectors flagged more than half of essays by non-native English writers:{" "}
            <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>.
          </p>

          <h3>The three essay tests</h3>
          <p>
            The newest test uses essays I didn&rsquo;t choose the rule on, and I <a href={FRESH_PLAN} target="_blank" rel="noopener noreferrer">wrote the plan down first</a>. It wrongly flags {n(fresh("human").flagged)} of {n(fresh("human").total)} real student essays and {n(fresh("learners").flagged)} of {n(fresh("learners").total)} by English learners, and catches {n(fresh("machine").flagged)} of {n(fresh("machine").total)} machine ones.
            On paragraphs, it wrongly flags {n(fresh("human", "paragraphs").flagged)} of {n(fresh("human", "paragraphs").total)} real ones and catches {n(fresh("machine", "paragraphs").flagged)} of {n(fresh("machine", "paragraphs").total)} machine ones.
            It&rsquo;s weaker on this year&rsquo;s models ({n(fresh("machine_2026").flagged)} of {n(fresh("machine_2026").total)} caught) and on models trained to write like these students ({n(fresh("styled").flagged)} of {n(fresh("styled").total)}). The essays are from <a href="https://github.com/scrosseye/persuade_corpus_2.0" target="_blank" rel="noopener noreferrer">PERSUADE 2.0</a> (CC BY 4.0).
          </p>
          <p>
            Before that, I compared {bench.split.rules} rules from {bench.split.tried} open detectors on the first set ({us.total} essays, <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>, MIT license, by English learners, other students and GPT-3.5) and picked one. Choosing on random halves of it, the same rule won {bench.split.same_rule} of {bench.split.runs} times.
          </p>
          <p>
            The {bench.essays - us.total} real essays that GPT-4 polished are in neither count. The rule flags {POLISHED} of them, so it cannot tell a polished essay from a machine one.
          </p>
          <p>
            Then I ran the same rule on {n(us.second.total)} essays from <a href={GEDE} target="_blank" rel="noopener noreferrer">GEDE</a> (CC BY-NC-SA 4.0, only scores kept here), with machine essays by GPT-4o mini and Llama 3.3. It got {n(us.second.right)} right. That set is easy: Desklib alone, at a much stricter cutoff picked afterwards, gets all of them right.
            GEDE also draws on 402 argument essays that need their own download. I did not score those.
          </p>
          <p>
            For the paragraph test I cut the first set the way this page cuts your text and changed nothing in the rule. The {one.human.refused + one.machine.refused} paragraphs Vanguard refused as too short are not counted. On the same real paragraphs Vanguard alone wrongly flags {oneVanguard.human.flagged}. These are the essays the rule was chosen on. The newest test above is the one on new writing.
          </p>
          <p>
            The cutoff is {bench.threshold} everywhere. I did not test paid detectors. All of these essays are public, so a detector may have seen some of them in training.
          </p>
        </details>
        <footer className="screen">Ask First stores nothing and has no accounts. It never says guilty or not guilty.</footer>
        <div className="stay"><button type="button" className="go" onClick={toPaste}>{PASTE}</button></div>
      </div>
      </div>
    </main>
  );
}
