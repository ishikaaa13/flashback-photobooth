// Two-person booth: a direct browser-to-browser (WebRTC) connection.
// Video and photos travel directly between the two people. The server only passes the
// short "hello, here is how to reach me" messages used to set the connection up.

export type DuoStatus = "waiting" | "connecting" | "connected" | "closed" | "failed";
export type DuoMessage = { t: string; [key: string]: unknown };

type Callbacks = {
  onStatus: (s: DuoStatus) => void;
  onMessage: (m: DuoMessage) => void;
  onRemoteStream: (s: MediaStream) => void;
  onCode: (code: string) => void;
};

const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(body: Record<string, unknown>) {
  const res = await fetch("/api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

export class DuoConnection {
  code = "";
  private pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  private closed = false;
  private parts = new Map<string, { slot: number; n: number; got: number; chunks: string[] }>();

  constructor(readonly role: "host" | "guest", stream: MediaStream, private cb: Callbacks) {
    this.pc = new RTCPeerConnection(ICE);
    stream.getTracks().forEach((t) => this.pc.addTrack(t, stream));
    this.pc.ontrack = (e) => { if (e.streams[0]) cb.onRemoteStream(e.streams[0]); };
    this.pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (this.pc.connectionState === "failed") cb.onStatus("failed");
    };
  }

  private attach(ch: RTCDataChannel) {
    this.channel = ch;
    ch.onopen = () => this.cb.onStatus("connected");
    ch.onclose = () => { if (!this.closed) this.cb.onStatus("closed"); };
    ch.onmessage = (e) => {
      let m: DuoMessage;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === "fc") {
        const id = String(m.id);
        const entry = this.parts.get(id) ?? { slot: Number(m.slot), n: Number(m.n), got: 0, chunks: [] };
        entry.chunks[Number(m.i)] = String(m.d);
        entry.got++;
        this.parts.set(id, entry);
        if (entry.got === entry.n) {
          this.parts.delete(id);
          this.cb.onMessage({ t: "frame", slot: entry.slot, data: entry.chunks.join("") });
        }
        return;
      }
      this.cb.onMessage(m);
    };
  }

  private async gathered() {
    if (this.pc.iceGatheringState === "complete") return;
    await new Promise<void>((resolve) => {
      const done = () => { if (this.pc.iceGatheringState === "complete") { this.pc.removeEventListener("icegatheringstatechange", done); resolve(); } };
      this.pc.addEventListener("icegatheringstatechange", done);
      setTimeout(resolve, 4000); // don't wait forever; use whatever we found
    });
  }

  private async poll(to: "host" | "guest", handle: (msg: string) => Promise<boolean>) {
    let from = 0;
    const until = Date.now() + 10 * 60 * 1000;
    while (!this.closed && Date.now() < until) {
      try {
        const res = await fetch(`/api/rooms?code=${this.code}&to=${to}&from=${from}`, { cache: "no-store" });
        if (res.ok) {
          const { messages } = (await res.json()) as { messages: string[] };
          for (const msg of messages) {
            from++;
            if (await handle(msg)) return;
          }
        }
      } catch { /* network blip: try again */ }
      await sleep(1000);
    }
    if (!this.closed && this.channel?.readyState !== "open") this.cb.onStatus("failed");
  }

  async startHost() {
    const { code } = await api({ action: "create" });
    this.code = code as string;
    this.cb.onCode(this.code);
    this.attach(this.pc.createDataChannel("booth"));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.gathered();
    await api({ action: "signal", code: this.code, to: "guest", data: JSON.stringify(this.pc.localDescription) });
    this.cb.onStatus("waiting");
    void this.poll("host", async (msg) => {
      const d = JSON.parse(msg) as RTCSessionDescriptionInit;
      if (d.type !== "answer") return false;
      await this.pc.setRemoteDescription(d);
      this.cb.onStatus("connecting");
      return true;
    }).catch(() => this.cb.onStatus("failed"));
  }

  async startGuest(code: string) {
    this.code = code.toUpperCase();
    await api({ action: "join", code: this.code });
    this.cb.onCode(this.code);
    this.cb.onStatus("connecting");
    this.pc.ondatachannel = (e) => this.attach(e.channel);
    void this.poll("guest", async (msg) => {
      const d = JSON.parse(msg) as RTCSessionDescriptionInit;
      if (d.type !== "offer") return false;
      await this.pc.setRemoteDescription(d);
      await this.pc.setLocalDescription(await this.pc.createAnswer());
      await this.gathered();
      await api({ action: "signal", code: this.code, to: "host", data: JSON.stringify(this.pc.localDescription) });
      return true;
    }).catch(() => this.cb.onStatus("failed"));
  }

  send(m: DuoMessage) {
    if (this.channel?.readyState === "open") this.channel.send(JSON.stringify(m));
  }

  /** photos are bigger than one data-channel message, so send them in pieces */
  sendFrame(slot: number, dataUrl: string) {
    const id = Math.random().toString(36).slice(2);
    const size = 12000;
    const n = Math.ceil(dataUrl.length / size);
    for (let i = 0; i < n; i++) this.send({ t: "fc", id, slot, i, n, d: dataUrl.slice(i * size, (i + 1) * size) });
  }

  close() {
    this.closed = true;
    try { this.channel?.close(); } catch { /* already closed */ }
    try { this.pc.close(); } catch { /* already closed */ }
  }
}
