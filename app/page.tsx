"use client";
import { useEffect, useState } from "react";

type Count = { flagged: number; total: number };
type Row = { name: string; essay: Count; watched: Count; control: Count | null };
type Det = { id: string; name: string; license: string; warning: string; essay: number[]; watched: number[]; control: number[] };
type Result = {
  model: string;
  toolsQuestion: string;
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

function Dots({ scores, threshold }: { scores: number[]; threshold: number }) {
  return (
    <span className="dots" aria-hidden>
      {scores.map((s, i) => (
        <i key={i} className={s >= threshold ? "on" : ""} title={`Paragraph ${i + 1}: machine score ${s.toFixed(2)}`} />
      ))}
    </span>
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

  useEffect(() => {
    fetch("/api/check").then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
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

  const det = result?.detectors.connected ? result.detectors.value : null;
  const qs = result?.questions.connected ? result.questions.value : null;

  return (
    <main>
      <header className="screen">
        <h1>Ask First</h1>
        <p className="lede">Before you accuse a student of using AI, test the detector on their own writing and get five questions to ask.</p>
        {status && (
          <p className="status">
            <span className={status.detectorHost === "awake" ? "ok" : "off"}>
              Detectors: {status.detectorHost === "awake" ? "connected" : status.detectorHost === "not set" ? "not connected" : "host is not answering, it may be asleep"}
            </span>
            <span className={status.claudeKey ? "ok" : "off"}>Claude (control essay and questions): {status.claudeKey ? "connected" : "not connected"}</span>
          </p>
        )}
      </header>

      <form onSubmit={run} className="screen">
        <label>
          <b>1. The flagged essay</b>
          <span>Remove the student's name first. Nothing you paste is saved.</span>
          <textarea value={essay} onChange={(e) => setEssay(e.target.value)} rows={9} required />
        </label>
        <label>
          <b>2. Writing you watched this student do</b>
          <span>In-class work you saw them write, at least 3 paragraphs. Or paste your own writing to test the detectors on you.</span>
          <textarea value={watched} onChange={(e) => setWatched(e.target.value)} rows={9} required />
        </label>
        <label>
          <b>3. The assignment prompt</b>
          <span>Claude writes a machine essay on the same prompt, as a control.</span>
          <input value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1000} />
        </label>
        <button disabled={busy}>{busy ? `Working, ${seconds}s. Detectors can take a few minutes to wake.` : "Test the detectors"}</button>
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
                  This is a test of these three detectors on this student's paragraphs. It is not a general accuracy figure and it is not a finding about the student.
                  A Stanford study found detectors flagged more than half of essays by non-native English writers:{" "}
                  <a href="https://hai.stanford.edu/news/ai-detectors-biased-against-non-native-english-writers">Liang et al. 2023</a>.
                </p>
              </>
            ) : (
              <p className="off-box">{result.detectors.connected ? "" : result.detectors.why} No scores are shown, because none were measured.</p>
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

          <section className="sheet">
            <div className="screen bar">
              <h2>The one-page plan</h2>
              <button type="button" onClick={() => window.print()}>Print</button>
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
                    <blockquote>“{q.quote}”</blockquote>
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
                  Three open AI detectors were tested on writing you did in class.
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
      <footer className="screen">Ask First stores nothing and has no accounts. It never says guilty or not guilty.</footer>
    </main>
  );
}
