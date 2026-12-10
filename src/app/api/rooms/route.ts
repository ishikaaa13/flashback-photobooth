import { NextResponse } from "next/server";

// Tiny "phone book" so two browsers can find each other (WebRTC signaling).
// Only connection setup messages pass through here. Photos and video go directly between the two browsers.
// Uses Upstash Redis when configured (needed when deployed). Locally it falls back to memory so you can test with two tabs.
export const dynamic = "force-dynamic";

const TTL = 3600; // rooms live one hour
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const hasRedis = () => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

async function redis(command: (string | number)[]) {
  const res = await fetch(process.env.UPSTASH_REDIS_REST_URL!.replace(/\/$/, ""), {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store"
  });
  if (!res.ok) throw new Error("redis request failed");
  return ((await res.json()) as { result: unknown }).result;
}

type Mem = Map<string, { exp: number; list: string[] }>;
const g = globalThis as unknown as { __flashbackRooms?: Mem };
const mem: Mem = (g.__flashbackRooms ??= new Map());
function memGet(key: string) {
  const v = mem.get(key);
  if (v && v.exp < Date.now()) { mem.delete(key); return undefined; }
  return v;
}

const store = {
  async exists(key: string) {
    return hasRedis() ? Number(await redis(["EXISTS", key])) > 0 : Boolean(memGet(key));
  },
  async create(key: string) {
    if (hasRedis()) { await redis(["SET", key, "1", "EX", TTL]); return; }
    mem.set(key, { exp: Date.now() + TTL * 1000, list: [] });
  },
  async push(key: string, value: string) {
    if (hasRedis()) { await redis(["RPUSH", key, value]); await redis(["EXPIRE", key, TTL]); return; }
    const v = memGet(key) ?? { exp: Date.now() + TTL * 1000, list: [] };
    v.list.push(value);
    mem.set(key, v);
  },
  async range(key: string, from: number) {
    if (hasRedis()) return ((await redis(["LRANGE", key, from, -1])) as string[]) ?? [];
    return (memGet(key)?.list ?? []).slice(from);
  }
};

const okCode = (c: unknown): c is string => typeof c === "string" && /^[A-Z0-9]{4,6}$/.test(c);

function blocked() {
  if (process.env.VERCEL && !hasRedis()) {
    return NextResponse.json({ error: "The two-person booth needs the free Upstash database to be set up first (see README)." }, { status: 503 });
  }
  return null;
}

export async function POST(req: Request) {
  const stop = blocked();
  if (stop) return stop;
  try {
    const body = (await req.json()) as { action?: string; code?: string; to?: string; data?: string };
    if (body.action === "create") {
      for (let i = 0; i < 6; i++) {
        const code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
        if (!(await store.exists(`room:${code}`))) {
          await store.create(`room:${code}`);
          return NextResponse.json({ code });
        }
      }
      return NextResponse.json({ error: "Couldn't make a room. Try again." }, { status: 500 });
    }
    const code = body.code?.toUpperCase();
    if (!okCode(code)) return NextResponse.json({ error: "That room code doesn't look right." }, { status: 400 });
    if (!(await store.exists(`room:${code}`))) return NextResponse.json({ error: "Room not found. Check the code, or ask your friend for a new link." }, { status: 404 });
    if (body.action === "join") return NextResponse.json({ ok: true });
    if (body.action === "signal") {
      if ((body.to !== "host" && body.to !== "guest") || typeof body.data !== "string" || body.data.length > 30000) {
        return NextResponse.json({ error: "Bad message." }, { status: 400 });
      }
      await store.push(`room:${code}:to:${body.to}`, body.data);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "The room service is unavailable right now." }, { status: 502 });
  }
}

export async function GET(req: Request) {
  const stop = blocked();
  if (stop) return stop;
  const { searchParams } = new URL(req.url);
  const code = (searchParams.get("code") ?? "").toUpperCase();
  const to = searchParams.get("to");
  const from = Math.max(0, Number(searchParams.get("from") ?? 0) || 0);
  if (!okCode(code) || (to !== "host" && to !== "guest")) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  try {
    return NextResponse.json({ messages: await store.range(`room:${code}:to:${to}`, from) });
  } catch {
    return NextResponse.json({ error: "The room service is unavailable right now." }, { status: 502 });
  }
}
