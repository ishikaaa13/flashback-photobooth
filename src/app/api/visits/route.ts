import { NextResponse } from "next/server";

// Visitor counter backed by Upstash Redis (free tier), called over plain HTTPS REST.
// If the env vars are missing the route answers { configured: false } and the site simply hides the counter.
export const dynamic = "force-dynamic";

const KEY = "flashback:visits";

async function redis(command: "get" | "incr") {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const res = await fetch(`${url.replace(/\/$/, "")}/${command}/${KEY}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store"
  });
  if (!res.ok) throw new Error("redis request failed");
  const data = (await res.json()) as { result: number | string | null };
  return Number(data.result ?? 0);
}

async function respond(command: "get" | "incr") {
  try {
    const count = await redis(command);
    if (count === null) return NextResponse.json({ configured: false, count: null });
    return NextResponse.json({ configured: true, count });
  } catch {
    return NextResponse.json({ configured: true, count: null }, { status: 502 });
  }
}

// read the number
export async function GET() { return respond("get"); }
// count a new visitor (the browser only calls this once per device)
export async function POST() { return respond("incr"); }
