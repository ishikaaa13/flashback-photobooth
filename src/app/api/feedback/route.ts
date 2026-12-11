import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/*
  Feedback → Google Sheets, kept entirely on the server.
  The browser only ever talks to /api/feedback. The Google Apps Script URL and the
  shared secret live in environment variables (Vercel → Settings → Environment Variables)
  and are never sent to the browser.
*/
const CATEGORIES = ["New feature idea", "Filter suggestion", "Design suggestion", "Bug report", "Other"];
const MIN_LEN = 3;
const MAX_LEN = 1000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>(); // best-effort, per server instance

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

function tooMany(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) { hits.set(ip, recent); return true; }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 500) for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  return false;
}

export async function POST(req: Request) {
  const url = process.env.FEEDBACK_SHEETS_URL;
  const secret = process.env.FEEDBACK_SHEETS_SECRET;
  if (!url || !secret) {
    console.error("[feedback] FEEDBACK_SHEETS_URL / FEEDBACK_SHEETS_SECRET are not set");
    return fail("The note box isn't connected yet, so your message wasn't sent. Please try again later.", 503);
  }

  let body: { category?: unknown; message?: unknown; website?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 8000) return fail("That message is too long.", 413);
    body = JSON.parse(raw);
  } catch {
    return fail("Something was wrong with that message. Please try again.", 400);
  }

  // bots fill the hidden field; pretend nothing happened but save nothing
  if (typeof body.website === "string" && body.website.trim() !== "") return NextResponse.json({ ok: true });

  const category = typeof body.category === "string" ? body.category : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!CATEGORIES.includes(category)) return fail("Please pick one of the categories.", 400);
  if (message.length < MIN_LEN) return fail("Please write a little more before sending.", 400);
  if (message.length > MAX_LEN) return fail(`Please keep it under ${MAX_LEN} characters.`, 400);

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (tooMany(ip)) return fail("That's a lot of notes at once! Please wait a few minutes and try again.", 429);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret, category, message }),
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
    });
    const text = await res.text();
    let data: { ok?: boolean; error?: string } | null = null;
    try { data = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok || data?.ok !== true) {
      console.error("[feedback] sheet rejected the note:", res.status, data?.error ?? text.slice(0, 200));
      return fail("Your note couldn't be saved right now. Please try again in a little while.", 502);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[feedback] could not reach the sheet:", err instanceof Error ? err.message : err);
    return fail("Couldn't reach the note box. Please try again in a little while.", 502);
  }
}
