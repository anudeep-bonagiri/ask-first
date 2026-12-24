"use client";
import { useEffect, useRef, useState } from "react";
import sample from "@/lib/sample.json";
import bench from "@/spike/out/bench.json";
import { AGREE, cannotTell, CLOSE_GAP } from "@/lib/core";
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

const count = (c: Count | null) => (c ? `${c.flagged} of ${c.total}` : "not connected");
// Our rule first, then the detectors on their own, best first. Worked out by spike/claims.py.
const [us] = bench.detectors;
const ours = bench.detectors.filter((d) => AGREE.includes(d.id));
const LANES = sample.detectors.length; // the chart has room for four; the tables show all of them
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
const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
const repo = (d: { name: string; id: string }) => (d.name.startsWith("GPTHero") ? `https://github.com/${d.id}` : `https://huggingface.co/${d.id}`);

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
const sampleLanes: Lane[] = sample.detectors.map((d) => ({ name: d.name, href: repo(d) }));
const sampleCannot = (human: "learners" | "college") =>
  cannotTell(sample.detectors.map((d) => ({ name: d.name, watched: d[human], control: d.machine })));

// The sample questions: one recorded reply, written for the sample college essay. A question is shown
// only if its quote is in that essay word for word, checked again here.
const flat = (t: string) => t.replace(/\s+/g, " ").trim();
const sampleQs = questions.kept.filter((q) => sample.paragraphs[questions.essay as SampleKey].some((p) => flat(p).includes(flat(q.quote))));
const shortestQ = [...sampleQs].sort((a, b) => a.quote.length + a.question.length - (b.quote.length + b.question.length))[0];
const sampleNotes = refusalNotes(sampleSlips, sampleLanes);

function SampleFinding() {
  const n = sample.detectors.length;
  const told = (human: "learners" | "college") => {
    const c = sampleCannot(human);
    const who = SAMPLE[human].plain;
    if (c.length === 0) return `All ${n} detectors could tell ${who} from the machine essay.`;
    if (c.length === n) return `None of the ${n} detectors could tell ${who} from the machine essay.`;
    return `${c.length} of ${n} could not tell ${who} from the machine essay: ${c.map((r) => r.name).join(", ")}.`;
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
  const [faceUp, setFaceUp] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const notesRef = useRef<HTMLDetailsElement>(null);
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

  function toPaste() {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    firstBox.current?.focus({ preventScroll: true });
  }

  const scoringOff = status !== null && status.detectorHost !== "awake";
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
  const tools = (
    <button type="button" className={scoringOff ? "go quiet" : "go"} onClick={toPaste}>
      Paste your own
    </button>
  );
  const statusLines = status && (status.detectorHost === "awake" && status.claudeKey ? (
    <ul className="status">
      <li className="ok">Paste your own and it is scored live by the detectors. Claude writes a machine essay on the same prompt to compare with, and the five questions.</li>
    </ul>
  ) : (
    <ul className="status">
      <li className={status.detectorHost === "awake" ? "ok" : "off"}>
        {status.detectorHost === "awake"
          ? "Detectors: connected"
          : status.detectorHost === "not set"
            ? "Live scoring is off: no detector host is connected. These slips are a recorded run."
            : "Live scoring is off: the detector host is not answering, it may be asleep. These slips are a recorded run."}
      </li>
      <li className={status.claudeKey ? "ok" : "off"}>Claude (control essay and questions): {status.claudeKey ? "connected" : "not connected"}</li>
    </ul>
  ));

  return (
    <main>
      <Machine
          key={faceUp ? "up" : "down"}
          variant="first"
          slips={sampleSlips}
          lanes={sampleLanes}
          start={sample.threshold}
          people="real people's writing"
          initialUp={faceUp}
          onTest={toPaste}
          top={
            <>
              <div className="top-row">
                <p className="mark">Ask First</p>
                {tools}
              </div>
              <h1 className="pitch">For teachers: test the detector before you accuse.</h1>
            </>
          }
          side={
            sampleQs.length > 0 && (
              <>
                <h2>Then ask {sampleQs.length} questions only the author could answer.</h2>
                <p className="side-note">Each is tied to a sentence from the essay. Sample: Claude wrote these for the college essay on this chart.</p>
                <ol>
                  {sampleQs.map((q) => (
                    <li key={q.quote}>
                      <q>{q.quote}</q>
                      <p>{q.question}</p>
                    </li>
                  ))}
                </ol>
                <p className="side-note"><a href="#five">Read the full sentences</a></p>
              </>
            )
          }
          teaser={
            shortestQ && (
              <div className="teaser">
                <p><b>Then ask {sampleQs.length} questions only the author could answer.</b> Sample:</p>
                <q>{shortestQ.quote}</q>
                <p>{shortestQ.question} <a href="#five">All {sampleQs.length}</a></p>
              </div>
            )
          }
          foot={
            <>
              <p className="caption">
                Recorded sample run, not live. Not a real student.{" "}
                <a href="#notes" onClick={() => notesRef.current && (notesRef.current.open = true)}>Notes on this chart</a>
              </p>
              {scoringOff || (status && !status.claudeKey) ? statusLines : null}
            </>
          }
        />

      <div className="below">
      {sampleQs.length > 0 && (
        <section className="screen five" id="five">
          <h2>Sample: {sampleQs.length} questions for the college essay on the chart</h2>
          <ol>
            {sampleQs.map((q) => (
              <li key={q.quote}>
                <blockquote><mark>“{q.quote}”</mark></blockquote>
                <p>{q.question}</p>
              </li>
            ))}
          </ol>
          <p className="detail">
            Claude ({questions.model}) wrote these on {questions.recorded} from the same instructions this page uses for your essay. The code kept a question only if its quoted sentence is in the essay word for word.
            {questions.dropped > 0 && ` ${questions.dropped} more passed the check and were left out, because only ${sampleQs.length} fit on the page.`} On your own essay you print them with room for the answers.
          </p>
        </section>
      )}

      <details className="screen sample-more" id="notes" ref={notesRef}>
        <summary>Notes on this chart: where it comes from, how to read it, counts per detector</summary>
        <p className="detail">
          This chart is <a href="/proof">a recorded run</a>, not live. Sample, not a real student: public texts from <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>, with the real scores four open detectors gave them.
          {sampleNotes.map((f) => ` ${f}`).join("")} They are open, so anyone can run them again and check. Paid school tools are closed. The tables further down add two more open detectors.
        </p>
        {statusLines}
        <p className="detail">
          Each slip is one paragraph, set at the machine score one detector gave it, from 0.0 at the floor to 1.0 at the top. Its width is its word count. A detector calls a paragraph machine-written when the score is at or above the line. The recorded run used {sample.threshold}. Tap any slip to read the real paragraph with its four scores.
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
                <th>
                  {d.name}
                  <small>{d.id}. License: {d.license}. {d.warning}</small>
                </th>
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
      </details>

      <form onSubmit={run} className="screen" ref={formRef} id="paste">
        <h2>Paste your own</h2>
        {scoringOff && (
          <p className="off-box">
            Live scoring is off on this server, so your texts will get no squares and no counts.{" "}
            {status?.claudeKey ? "You still get the questions and the page to print." : "Claude is not connected either, so only the fixed first question is printed."}
          </p>
        )}
        <label>
          <b>1. The flagged essay</b>
          <span>Remove the student's name first. Nothing you paste is saved.</span>
          <textarea ref={firstBox} value={essay} onChange={(e) => setEssay(e.target.value)} rows={7} required />
        </label>
        <label>
          <b>2. Writing you watched this student do</b>
          <span>In-class work you saw them write, at least 3 paragraphs. Or paste your own writing to test the detectors on you.</span>
          <textarea value={watched} onChange={(e) => setWatched(e.target.value)} rows={7} required />
        </label>
        <label>
          <b>3. The assignment prompt</b>
          <span>Claude writes a machine essay on the same prompt, as a control.</span>
          <input value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1000} />
        </label>
        <button className="go" disabled={busy}>{busy ? `Working, ${seconds}s` : "Test the detectors"}</button>
        {busy && <p className="detail" role="status">Detectors can take a few minutes to wake.</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </form>

      {result && (
        <>
          <section className="screen">
            <h2>What the detectors did</h2>
            {det ? (
              <>
                <p className={`verdict ${result.verdict?.kind}`}>{result.verdict?.line}</p>
                <p className="detail">{result.verdict?.detail}</p>
              </>
            ) : (
              <p className="off-box">{result.detectors.connected ? "" : result.detectors.why} No scores are shown, because none were measured.</p>
            )}
            {result.paragraphs && (
              <Machine
                variant="embed"
                slips={liveSlips}
                lanes={det ? chart.map((d) => ({ name: d.name })) : sampleLanes.map((l) => ({ name: l.name }))}
                start={det?.threshold ?? 0.5}
                people="writing you watched"
                empty={det ? undefined : "Not connected. No slips, because no scores were measured."}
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
                        <th>Ask First<small>Flagged only when GPTHero, Desklib and TMR all agree.</small></th>
                        <td><strong>{count(det.askFirst.essay)}</strong></td>
                        <td><strong>{count(det.askFirst.watched)}</strong></td>
                        <td>{det.askFirst.control ? <strong>{count(det.askFirst.control)}</strong> : <em>not connected</em>}</td>
                      </tr>
                    )}
                    {det.rows.map((r, i) => (
                      <tr key={r.name}>
                        <th>
                          {r.name}
                          <small>{det.list[i].id}. License: {det.list[i].license}. {det.list[i].warning}</small>
                        </th>
                        <td><strong>{count(r.essay)}</strong><Dots scores={det.list[i].essay} threshold={det.threshold} /></td>
                        <td><strong>{count(r.watched)}</strong><Dots scores={det.list[i].watched} threshold={det.threshold} /></td>
                        <td>{r.control ? <><strong>{count(r.control)}</strong><Dots scores={det.list[i].control} threshold={det.threshold} /></> : <em>not connected</em>}</td>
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
                qs.dropped.length ? qs.dropped.map((d, i) => <li key={i}>Dropped question: “{d.question}” {d.reason}</li>) : <li>No questions were dropped.</li>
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

      <section className="screen bench" id="bench">
        <h2>Ask First got {us.second.right.toLocaleString("en-US")} of {us.second.total.toLocaleString("en-US")} new essays right</h2>
        <p>
          The same detectors on their own wrongly flagged {Math.min(...ours.map((d) => d.second.human.flagged))} to {Math.max(...ours.map((d) => d.second.human.flagged))} of the {us.second.human.total} real
          student essays. Ask First flagged {us.second.human.flagged}, because it flags an essay only when three of them agree. It still caught {us.second.machine.flagged} of {us.second.machine.total} written by GPT-4o mini and Llama 3.3.
        </p>
        <table>
          <thead>
            <tr><th>Essays it had never seen</th><th>Machine essays caught</th><th>Real essays wrongly flagged</th></tr>
          </thead>
          <tbody>
            {bench.detectors.map((d) => (
              <tr key={d.id} className={d === us ? "us" : undefined}><th scope="row">{d.name}</th><td>{count(d.second.machine)}</td><td>{count(d.second.human)}</td></tr>
            ))}
          </tbody>
        </table>
        <h3>On the harder set it still gets {us.human.flagged} of {us.human.total} real essays wrong</h3>
        <p>That is why you ask first. This is the older set we chose the rule on, with essays by English learners and GPT-3.5.</p>
        <table>
          <thead>
            <tr><th>Essays we chose the rule on</th><th>Machine essays caught</th><th>Real essays wrongly flagged</th><th>English learners wrongly flagged</th></tr>
          </thead>
          <tbody>
            {bench.detectors.map((d) => (
              <tr key={d.id} className={d === us ? "us" : undefined}><th scope="row">{d.name}</th><td>{count(d.machine)}</td><td>{count(d.human)}</td><td>{count(d.learners)}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="detail">
          We compared {bench.split.rules} rules from {bench.split.tried} open detectors on the older set ({us.total} essays, <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>), picked one, then ran it once on the new set
          ({us.second.total.toLocaleString("en-US")} essays, <a href={GEDE} target="_blank" rel="noopener noreferrer">GEDE</a>). Choosing on random halves of the older set, the same rule won {bench.split.same_rule} of {bench.split.runs} times.
          These are whole essays at a cutoff of {bench.threshold}. Single paragraphs are harder. English learners are part of the real essays, and the {bench.essays - us.total} real essays that GPT-4 polished are left out.
          The essays are public, so a detector may have seen some of them in training. We did not test paid detectors.
        </p>
      </section>
      <details className="screen about">
        <summary>The six detectors, the rules and the limits</summary>
        <ul>
          {[...sample.detectors, ...sample.more].map((d) => (
            <li key={d.id}>
              <b>{d.name}</b>{" "}
              <a href={d.name.startsWith("GPTHero") ? `https://github.com/${d.id}` : `https://huggingface.co/${d.id}`} target="_blank" rel="noopener noreferrer">{d.id}</a>. License: {d.license}. {d.warning}
            </li>
          ))}
        </ul>
        <p>GPTHero refuses paragraphs under 250 characters. Those are shown as too short, never as cleared.</p>
        <p>A paragraph is flagged at a machine score of {sample.threshold} or more. Paragraphs under 30 words are left out, because detectors are least reliable on short text.</p>
        <p>A detector counts as able to tell when it flags the machine essay at a rate at least {CLOSE_GAP * 100} points above the watched writing. That rule is this page's own choice. It is not from a paper.</p>
        <p>
          A Stanford study found detectors flagged more than half of essays by non-native English writers:{" "}
          <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>. The sample texts on this page come from that study's public data (MIT license).
        </p>
      </details>
      <footer className="screen">Ask First stores nothing and has no accounts. It never says guilty or not guilty.</footer>
      </div>
    </main>
  );
}
