import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";

// The recorded runs in docs/PROOF.md, exactly as they were printed, one fold per run. Read once at build time.
export const dynamic = "force-static";
export const metadata = { title: "Ask First: the recorded runs", description: "What the detectors and scripts printed on each recorded run." };

export default async function Proof() {
  const text = await readFile(path.join(process.cwd(), "docs", "PROOF.md"), "utf8");
  const runs = text.split(/^## /m).slice(1);
  return (
    <main className="below log">
      <h1>The recorded runs</h1>
      <p>Open one to read what it printed.</p>
      {runs.map((r) => {
        const [name, ...rest] = r.split("\n");
        return (
          <details key={name}>
            <summary>{name.replaceAll("`", "")}</summary>
            <pre>{rest.join("\n").trim()}</pre>
          </details>
        );
      })}
      <p><Link className="go" href="/">Back to the chart</Link></p>
    </main>
  );
}
