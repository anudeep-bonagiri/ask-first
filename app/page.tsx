"use client";
import { useEffect, useRef, useState } from "react";
import sample from "@/lib/sample.json";
import bench from "@/spike/out/bench.json";
import { cannotTell, CLOSE_GAP } from "@/lib/core";
import { Sheets, flaggedTotal, type SheetData } from "./Sheets";

type Count = { flagged: number; total: number };
type Row = { name: string; essay: Count; watched: Count; control: Count | null };
type Det = { id: string; name: string; license: string; warning: string; essay: (number | null)[]; watched: (number | null)[]; control: (number | null)[] };
type Result = {
  model: string;
  toolsQuestion: string;
  paragraphs?: { essay: string[]; watched: string[]; control: string[] };
  leftOut: { essay: number; watched: number; control: number; minWords: number };
  control: { connected: boolean; why?: string };
  detectors: { connected: true; value: { threshold: number; seconds: number; list: Det[]; rows: Row[] } } | { connected: false; why: string };
  verdict: { kind: string; line: string; detail: string } | null;
  questions:
    | { connected: true; value: { kept: { quote: string; question: string }[]; dropped: { quote: string; question: string; reason: string }[] } }
    | { connected: false; why: string };
};
type Status = { claudeKey: boolean; detectorHost: string };

const count = (c: Count | null) => (c ? `${c.flagged} of ${c.total}` : "not connected");
// The detector that best separates real essays from machine essays in our recorded run.
const best = bench.detectors.reduce((a, b) => (b.auc > a.auc ? b : a));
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
const SAMPLE_NAMES: Record<SampleKey, { name: string; note: string; plain: string }> = {
  learners: { name: "English learners", note: "8 TOEFL essays", plain: "the English learners' essays" },
  college: { name: "College student", note: "1 essay, 6 pieces", plain: "the college essay" },
  machine: { name: "Machine", note: "GPT-3.5 essay", plain: "the machine essay" },
};
const SAMPLE_ORDER: SampleKey[] = ["learners", "machine", "college"];
const sampleSheets: SheetData[] = SAMPLE_ORDER.map((key) => ({
  key,
  name: SAMPLE_NAMES[key].name,
  note: SAMPLE_NAMES[key].note,
  paragraphs: sample.paragraphs[key],
  scores: sample.detectors.map((d) => d[key].scores),
}));
const sampleDetectors = sample.detectors.map((d) => d.name);
// Pieces of real people's writing that at least one detector flagged, counted from the recorded run.
const HUMAN: ("learners" | "college")[] = ["learners", "college"];
const humanPieces = HUMAN.reduce((n, k) => n + sample.paragraphs[k].length, 0);
const humanFlagged = HUMAN.reduce(
  (n, k) => n + sample.paragraphs[k].filter((_, i) => sample.detectors.some((d) => (d[k].scores[i] ?? 0) >= sample.threshold)).length,
  0,
);
const sampleCannot = (human: "learners" | "college") =>
  cannotTell(sample.detectors.map((d) => ({ name: d.name, watched: d[human], control: d.machine })));

function SampleFinding({ picked }: { picked: number | null }) {
  const t = (k: SampleKey) => flaggedTotal(sampleSheets[SAMPLE_ORDER.indexOf(k)], sample.threshold)!;
  const n = sample.detectors.length;
  const told = (human: "learners" | "college") => {
    const c = sampleCannot(human);
    const who = SAMPLE_NAMES[human].plain;
    if (c.length === 0) return `All ${n} detectors could tell ${who} from the machine essay.`;
    if (c.length === n) return `None of the ${n} detectors could tell ${who} from the machine essay.`;
    return `${c.length} of ${n} could not tell ${who} from the machine essay: ${c.map((r) => r.name).join(", ")}.`;
  };
  return (
    <div className="finding">
      <p className="verdict">
        On real essays by English learners, {t("learners").flagged} of {t("learners").total} squares came up yellow. On the machine essay, {t("machine").flagged} of {t("machine").total}.
      </p>
      <p className="detail">
        {picked !== null && (SAMPLE_ORDER[picked] === "machine" ? "You picked the machine essay. " : `You picked ${SAMPLE_NAMES[SAMPLE_ORDER[picked]].plain}. A person wrote it. `)}
        {told("learners")} {told("college")} A detector counts as able to tell when it flags the machine essay at a rate at least {CLOSE_GAP * 100} points above the human text.
      </p>
      <p className="detail">Tap any paragraph on a sheet to read it with its four scores.</p>
    </div>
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
  const [picked, setPicked] = useState<number | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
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
  const liveSheets: SheetData[] | null = result?.paragraphs
    ? [
        { key: "essay", name: "Flagged essay", note: "the essay in question", paragraphs: result.paragraphs.essay, scores: det ? det.list.map((d) => d.essay) : null },
        { key: "watched", name: "Watched writing", note: "written while you watched", paragraphs: result.paragraphs.watched, scores: det ? det.list.map((d) => d.watched) : null },
        {
          key: "control",
          name: "Machine control",
          note: `written by ${result.model}`,
          paragraphs: result.paragraphs.control,
          scores: det && result.control.connected ? det.list.map((d) => d.control) : null,
          missing: result.control.connected ? undefined : "Not connected",
        },
      ]
    : null;

  return (
    <main>
      <div className="first screen">
        <header className="pitch">
          <p className="mark">Ask First</p>
          <h1>Test the detector before you question the student.</h1>
          <p className="found">
            In our recorded run, at least one of four open detectors called {humanFlagged} of {humanPieces} pieces of real people's writing machine-written.
          </p>
          <p className="lede">Paste the flagged essay and something the same student wrote while you watched. Four open detectors mark every paragraph of both, and of a machine essay on the same prompt.</p>
          <p className="actions">
            <button type="button" className={scoringOff ? "go quiet" : "go"} onClick={toPaste}>
              Paste your own
            </button>
            {faceUp && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setFaceUp(false);
                  setPicked(null);
                }}
              >
                Hide the names
              </button>
            )}
          </p>
          {status && (
            <ul className="status">
              <li className={status.detectorHost === "awake" ? "ok" : "off"}>
                {status.detectorHost === "awake"
                  ? "Detectors: connected"
                  : status.detectorHost === "not set"
                    ? "Live scoring is off: no detector host is connected. The sheets on this page are a recorded run."
                    : "Live scoring is off: the detector host is not answering, it may be asleep. The sheets on this page are a recorded run."}
              </li>
              <li className={status.claudeKey ? "ok" : "off"}>Claude (control essay and questions): {status.claudeKey ? "connected" : "not connected"}</li>
            </ul>
          )}
        </header>

        <section className="desk" aria-label="Sample case">
          <p className="ask">{faceUp ? "Two of these were written by real people. One was written by a machine." : "Two of these were written by real people. One was written by a machine. Tap the sheet you think the machine wrote."}</p>
          <Sheets
            sheets={sampleSheets}
            detectors={sampleDetectors}
            threshold={sample.threshold}
            faceUp={faceUp}
            picked={picked}
            onPick={(i) => {
              setPicked(i);
              setFaceUp(true);
            }}
            label="Three sample sheets"
          />
          {faceUp && <SampleFinding picked={picked} />}
        </section>
        <div className="under">
          <p className="caption">
            Sample, not a real student: public texts from <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>. Each bar of lines is one paragraph at its real length. A square is yellow when that detector gave the paragraph a machine score of {sample.threshold} or more. Scores are from <a href="/proof">the recorded run</a>.
          </p>
          {faceUp && (
            <details>
              <summary>Sample counts per detector</summary>
              <table>
                <thead>
                  <tr>
                    <th>Paragraphs flagged as machine-written</th>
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
                      {(["learners", "college", "machine"] as const).map((k) => (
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
          )}
        </div>
      </div>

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
            {liveSheets && (
              <Sheets
                sheets={liveSheets}
                detectors={det ? det.list.map((d) => d.name) : []}
                threshold={det?.threshold ?? 0.5}
                faceUp
                label="Your three texts"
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
                  One square per paragraph. A filled square means a machine score of {det.threshold} or more. Scoring took {det.seconds}s.
                  {!result.control.connected && ` Control essay: ${result.control.why}`}
                </p>
                <p className="detail">
                  This is a test of these four detectors on this student's paragraphs. It is not a general accuracy figure and it is not a finding about the student.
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
                  Four open AI detectors were tested on writing you did in class.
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
        <h2>The best detector we tested still flags real students</h2>
        <p>
          We ran all four on {bench.essays} public essays. {best.name} came out ahead: it caught {best.machine.flagged} of {best.machine.total} machine essays
          and separated the two groups best. It also flagged {best.learners.flagged} of {best.learners.total} real essays by English learners. That is why you ask first.
        </p>
        <table>
          <thead>
            <tr><th>Detector</th><th>Machine essays caught</th><th>Real essays wrongly flagged</th><th>English learners wrongly flagged</th></tr>
          </thead>
          <tbody>
            {bench.detectors.map((d) => (
              <tr key={d.id}><th scope="row">{d.name}</th><td>{count(d.machine)}</td><td>{count(d.human)}</td><td>{count(d.learners)}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="detail">
          Whole essays from Liang et al. 2023, cutoff {bench.threshold}. The machine essays were written by GPT-3.5, so this says nothing about newer models.
          English learners are part of the real essays. The {bench.essays - best.machine.total - best.human.total} real essays that GPT-4 polished are left out of both groups. We did not test paid detectors.
        </p>
      </section>
      <details className="screen about">
        <summary>The four detectors, the rules and the limits</summary>
        <ul>
          {sample.detectors.map((d) => (
            <li key={d.id}>
              <b>{d.name}</b>{" "}
              <a href={d.name.startsWith("GPTHero") ? `https://github.com/${d.id}` : `https://huggingface.co/${d.id}`} target="_blank" rel="noopener noreferrer">{d.id}</a>. License: {d.license}. {d.warning}
            </li>
          ))}
        </ul>
        <p>GPTHero is an open detector released in December 2026. It runs the open Vanguard model plus nine writing-style counts. Its code is used here unchanged, under its MIT license. It refuses paragraphs under 250 characters, and those are shown as too short, never as cleared.</p>
        <p>A paragraph is flagged at a machine score of {sample.threshold} or more. Paragraphs under 30 words are left out, because detectors are least reliable on short text.</p>
        <p>A detector counts as able to tell when it flags the machine essay at a rate at least {CLOSE_GAP * 100} points above the watched writing. That rule is this page's own choice. It is not from a paper.</p>
        <p>
          A Stanford study found detectors flagged more than half of essays by non-native English writers:{" "}
          <a href={LIANG} target="_blank" rel="noopener noreferrer">Liang et al. 2023</a>. The sample texts on this page come from that study's public data (MIT license).
        </p>
      </details>
      <footer className="screen">Ask First stores nothing and has no accounts. It never says guilty or not guilty.</footer>
    </main>
  );
}
