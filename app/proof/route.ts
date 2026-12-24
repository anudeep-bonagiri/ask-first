import { readFile } from "node:fs/promises";
import path from "node:path";

// The recorded runs, as plain text, so the page can link to them. Read once at build time.
export const dynamic = "force-static";

export async function GET() {
  const text = await readFile(path.join(process.cwd(), "docs", "PROOF.md"), "utf8");
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
