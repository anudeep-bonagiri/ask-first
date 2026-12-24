// Talks to the detector host. A Hugging Face Space speaks Gradio's two-step call
// (start, then read the result stream). The local host (spike/server.py) takes one POST.
type Reply = { threshold: number; seconds: number; detectors: any[] };

export const isSpace = (host: string) => /\.hf\.space$/i.test(host) || process.env.DETECTOR_KIND === "gradio";

// Result stream: "event: complete" followed by "data: [...]". Errors come as "event: error".
export function readStream(text: string): Reply {
  for (const block of text.split(/\r?\n\r?\n/)) {
    const event = /^event: *(.*)$/m.exec(block)?.[1]?.trim();
    const data = /^data: *(.*)$/m.exec(block)?.[1];
    if (event === "error") {
      let why = "";
      try {
        const d = JSON.parse(data ?? "null");
        why = typeof d === "string" ? d : (d?.error ?? "");
      } catch {}
      throw new Error(why ? `The detector Space said: ${why}` : "The detector Space failed. It may be out of free GPU time for today.");
    }
    if (event === "complete") return JSON.parse(data ?? "")[0];
  }
  throw new Error("The detector Space closed before sending scores.");
}

// The Space takes 60 paragraphs a call, and a long essay has more. Send them in turn and put the scores back in order.
export const BATCH = 50;
export async function scoreParagraphs(host: string, paragraphs: string[], ms = 240_000): Promise<Reply> {
  const signal = AbortSignal.timeout(ms);
  let all: Reply | undefined;
  for (let i = 0; i < paragraphs.length; i += BATCH) {
    const part = paragraphs.slice(i, i + BATCH);
    const r = await scoreBatch(host, part, signal);
    if (r.detectors.some((d) => !Array.isArray(d.scores) || d.scores.length !== part.length)) throw new Error("The detector host sent back the wrong number of scores.");
    all = !all ? r : { ...all, seconds: Math.round((all.seconds + r.seconds) * 100) / 100, detectors: all.detectors.map((d, k) => ({ ...d, scores: [...d.scores, ...r.detectors[k].scores] })) };
  }
  if (!all) throw new Error("The detector host was given nothing to score.");
  return all;
}

async function scoreBatch(host: string, paragraphs: string[], signal: AbortSignal): Promise<Reply> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (!isSpace(host)) {
    const r = await fetch(`${host}/score`, { method: "POST", headers, body: JSON.stringify({ paragraphs }), signal });
    if (!r.ok) throw new Error(`The detector host answered with error ${r.status}.`);
    return r.json();
  }
  // With a token the call uses the owner's daily GPU time, not the small shared one.
  const token = (process.env.HF_TOKEN ?? "").trim();
  if (token) headers.authorization = `Bearer ${token}`;
  const start = await fetch(`${host}/gradio_api/call/score`, {
    method: "POST", headers, body: JSON.stringify({ data: [JSON.stringify({ paragraphs })] }), signal,
  });
  if (!start.ok) throw new Error(`The detector Space answered with error ${start.status}.`);
  const { event_id } = await start.json();
  const done = await fetch(`${host}/gradio_api/call/score/${event_id}`, { headers, signal });
  if (!done.ok) throw new Error(`The detector Space answered with error ${done.status}.`);
  return readStream(await done.text());
}

export async function hostAwake(host: string): Promise<boolean> {
  try {
    const path = isSpace(host) ? "/gradio_api/info" : "/health";
    return (await fetch(host + path, { signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}
