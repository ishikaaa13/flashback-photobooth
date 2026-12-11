"use client";

import { useEffect, useRef, useState } from "react";
import { Aperture, ArrowLeft, ArrowRight, Camera, Check, Copy, Download, Heart, ImagePlus, Minus, Plus, RefreshCw, RotateCcw, RotateCw, Sparkles, Trash2, Users, Volume2, VolumeX, X } from "lucide-react";
import { FILTERS, PHOTO_H, PHOTO_W, STICKERS, THEMES, composeStrip, coverCanvas, loadImage, renderPhoto, stripLayout, type FilterName, type Sticker, type StickerKind, type ThemeName } from "@/lib/photostrip";
import { DuoConnection, type DuoMessage, type DuoStatus } from "@/lib/duo";
import { CROP_MAX_ZOOM, clamp, cropLayout, defaultCrop, normalizeCrop, renderCrop, type CropState } from "@/lib/crop";
import { playShutter, playTick } from "@/lib/sound";
import { FeedbackBanner, FeedbackModal, FeedbackNudge } from "@/components/Feedback";
import "@/app/extras.css";

type Photo = { url: string; id: number };
type Slot = Photo | null;
type CropJob = { items: { img: HTMLImageElement }[]; index: number; results: string[] };
const COUNTS = [1, 2, 4] as const;
const COUNTDOWNS = [3, 5, 10] as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let photoId = 1;
let stickerId = 1;

/* ---------- small illustrated pieces ---------- */
function Sparkle({ className = "", size = 18 }: { className?: string; size?: number }) {
  return (
    <svg className={`sparkle ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1 C12 9 15 12 23 12 C15 12 12 15 12 23 C12 15 9 12 1 12 C9 12 12 9 12 1Z" fill="currentColor" />
    </svg>
  );
}

function HeartIcon({ className = "", size = 16 }: { className?: string; size?: number }) {
  return (
    <svg className={`heart-ic ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21 C3 14 2 9 5 6 C8 3 11 5 12 8 C13 5 16 3 19 6 C22 9 21 14 12 21Z" fill="currentColor" />
    </svg>
  );
}

function VintageCamera({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 220 170" role="img" aria-label="Illustrated vintage camera">
      <path d="M38 62 C14 70 14 128 40 140" fill="none" stroke="#b77f83" strokeWidth="5" strokeLinecap="round" />
      <path d="M182 62 C206 70 206 128 180 140" fill="none" stroke="#b77f83" strokeWidth="5" strokeLinecap="round" />
      <rect x="62" y="22" width="34" height="20" rx="4" fill="#d9b9b4" stroke="#6b4c42" strokeWidth="2.5" />
      <rect x="68" y="27" width="22" height="10" rx="2" fill="#fff6ec" />
      <rect x="132" y="28" width="26" height="14" rx="3" fill="#c68e92" stroke="#6b4c42" strokeWidth="2.5" />
      <rect x="28" y="40" width="164" height="104" rx="16" fill="#f4dcd6" stroke="#6b4c42" strokeWidth="3" />
      <path d="M28 70 H192 V128 Q192 144 176 144 H44 Q28 144 28 128Z" fill="#fff6ec" stroke="#6b4c42" strokeWidth="3" />
      <path d="M36 80 H184 M36 128 H184" stroke="#d9b9b4" strokeWidth="1.5" strokeDasharray="3 5" />
      <circle cx="110" cy="100" r="36" fill="#6b4c42" />
      <circle cx="110" cy="100" r="29" fill="#8d6a5f" />
      <circle cx="110" cy="100" r="21" fill="#493631" />
      <circle cx="110" cy="100" r="12" fill="#2f211d" />
      <circle cx="102" cy="92" r="5" fill="#fff6ec" opacity=".85" />
      <circle cx="119" cy="108" r="2.4" fill="#fff6ec" opacity=".6" />
      <circle cx="52" cy="58" r="7" fill="#fff6ec" stroke="#6b4c42" strokeWidth="2.5" />
      <circle cx="52" cy="58" r="2.5" fill="#c68e92" />
      <rect x="160" y="52" width="20" height="10" rx="3" fill="#fff6ec" stroke="#6b4c42" strokeWidth="2" />
      <circle cx="170" cy="80" r="5" fill="#c68e92" stroke="#6b4c42" strokeWidth="2" />
      <path d="M142 18 l4 -10 M154 20 l9 -7 M130 20 l-3 -10" stroke="#c68e92" strokeWidth="3" strokeLinecap="round" className="cam-rays" />
    </svg>
  );
}

function FlashPlate() {
  return (
    <svg viewBox="0 0 120 120" className="flash-art" aria-hidden="true">
      <circle cx="60" cy="60" r="22" fill="#fff6ec" />
      {Array.from({ length: 12 }).map((_, i) => (
        <path key={i} d="M60 6 L66 30 L54 30Z" fill="#fff6ec" transform={`rotate(${i * 30} 60 60)`} />
      ))}
    </svg>
  );
}

function FilmBand({ className = "" }: { className?: string }) {
  return <div className={`film-band ${className}`} aria-hidden="true">{Array.from({ length: 28 }).map((_, i) => <i key={i} />)}</div>;
}

function MiniStrip({ n }: { n: number }) {
  return <span className="mini-strip" aria-hidden="true">{Array.from({ length: n }).map((_, i) => <i key={i} />)}</span>;
}

function StickerArt({ kind }: { kind: StickerKind }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {STICKERS[kind].parts.map((part, i) => (
        <path key={i} d={part.d} fill={part.fill} stroke={part.stroke} strokeWidth={part.sw} strokeLinejoin="round" />
      ))}
    </svg>
  );
}

export default function PhotoboothApp() {
  const [stage, setStage] = useState<"home" | "booth" | "result">("home");
  const [cameraOn, setCameraOn] = useState(false);
  const [permissionIntro, setPermissionIntro] = useState(false);
  const [photoCount, setPhotoCount] = useState<number>(4);
  const [photos, setPhotos] = useState<Slot[]>(Array(4).fill(null));
  const [countdown, setCountdown] = useState<number>(3);
  const [counter, setCounter] = useState<number | null>(null);
  const [phase, setPhase] = useState<"idle" | "capturing">("idle");
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [retake, setRetake] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [shot, setShot] = useState(0);
  const [curtain, setCurtain] = useState(0);
  const [curtainOn, setCurtainOn] = useState(false);
  const [filter, setFilter] = useState<FilterName>("Original");
  const [booth, setBooth] = useState("The Classic");
  const [message, setMessage] = useState("");
  const [stripUrl, setStripUrl] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [reveal, setReveal] = useState<"print" | "swap">("print");
  const [swapKey, setSwapKey] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [nudge, setNudge] = useState(false);
  const nudgeDone = useRef(false); // the nudge shows at most once, and never after feedback was sent
  const [theme, setTheme] = useState<ThemeName>("Cream");
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [selSticker, setSelSticker] = useState<number | null>(null);
  const [sound, setSound] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [mode, setMode] = useState<"solo" | "duo">("solo");
  const [duoRole, setDuoRole] = useState<"host" | "guest" | null>(null);
  const [duoStatus, setDuoStatus] = useState<DuoStatus>("waiting");
  const [duoCode, setDuoCode] = useState("");
  const [roomModal, setRoomModal] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [cropJob, setCropJob] = useState<CropJob | null>(null);
  const [crop, setCrop] = useState<CropState>(defaultCrop);
  const [remoteTick, setRemoteTick] = useState(0);
  const isDuo = mode === "duo";
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cropFrameRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const runRef = useRef(0);
  const [visits, setVisits] = useState<number | null>(null);
  const cabinRef = useRef<HTMLDivElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const duoRef = useRef<DuoConnection | null>(null);
  const framesRef = useRef(new Map<number, { host?: string; guest?: string }>());
  const doneSlotsRef = useRef(new Set<number>());
  const duoWasConnected = useRef(false);
  const layerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; dx: number; dy: number } | null>(null);
  const handlerRef = useRef<(m: DuoMessage) => void>(() => {});
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollToCamera = () => cabinRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });

  useEffect(() => () => {
    runRef.current++;
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  // visitor counter: count each browser once, then just read the number
  useEffect(() => {
    let alive = true;
    let counted = false;
    try { counted = localStorage.getItem("flashback-counted") === "1"; } catch { /* private mode */ }
    fetch("/api/visits", { method: counted ? "GET" : "POST" })
      .then((r) => r.json())
      .then((d: { count: number | null }) => {
        if (!alive || typeof d.count !== "number") return;
        setVisits(d.count);
        if (!counted) { try { localStorage.setItem("flashback-counted", "1"); } catch { /* ignore */ } }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // QR code for the invite link (generated in the browser, nothing is sent anywhere)
  useEffect(() => {
    if (!duoCode || duoRole !== "host") { setQrUrl(null); return; }
    let alive = true;
    import("qrcode")
      .then((QR) => QR.toDataURL(`${window.location.origin}/?room=${duoCode}`, { margin: 1, width: 360, color: { dark: "#493631", light: "#fffdfa" } }))
      .then((u) => { if (alive) setQrUrl(u); })
      .catch(() => {});
    return () => { alive = false; };
  }, [duoCode, duoRole]);

  // opened from an invite link like  /?room=ABCDE
  useEffect(() => {
    try {
      const code = new URLSearchParams(window.location.search).get("room");
      if (code && /^[A-Za-z0-9]{4,6}$/.test(code)) { setJoinInput(code.toUpperCase()); setRoomModal(true); }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const v = remoteVideoRef.current;
    if (v && remoteStreamRef.current && v.srcObject !== remoteStreamRef.current) {
      v.srcObject = remoteStreamRef.current;
      void v.play().catch(() => {});
    }
  }, [remoteTick, stage, mode, duoStatus]);

  useEffect(() => {
    if (mode === "duo" && cameraOn && duoRole && !duoRef.current) void connectDuo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, cameraOn, duoRole]);

  useEffect(() => {
    if (duoStatus === "connected") duoWasConnected.current = true;
    if (mode === "duo" && duoWasConnected.current && duoStatus === "closed") {
      showToast("The connection to your friend was lost.");
      goHome();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duoStatus]);

  // the <video> element is always mounted, so attach the stream whenever the camera turns on
  useEffect(() => {
    const v = videoRef.current;
    if (cameraOn && v && streamRef.current) {
      v.srcObject = streamRef.current;
      void v.play().catch(() => {});
    }
  }, [cameraOn, stage]);

  /* ---------- camera ---------- */
  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Camera access is not available in this browser. You can upload photos instead.");
      return false;
    }
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraOn(true);
      setPermissionIntro(false);
      setMessage("");
      return true;
    } catch {
      setMessage("Camera permission was not granted. Check your browser settings or upload existing photos.");
      return false;
    }
  }

  function showToast(text: string) {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }

  // If the browser already allows the camera, skip our own pop-up and open it straight away.
  async function autoCamera() {
    try {
      const status = await navigator.permissions.query({ name: "camera" as PermissionName });
      if (status.state === "granted") {
        setPermissionIntro(false);
        await startCamera();
      }
    } catch { /* not supported in this browser: keep the friendly pop-up */ }
  }

  /* ---------- navigation helpers ---------- */
  function emptySlots(n: number): Slot[] { return Array(n).fill(null); }

  function enterBooth(name: string) {
    leaveDuo(false);
    runRef.current++;
    setStickers([]);
    setSelSticker(null);
    setBooth(name);
    setPhotos(emptySlots(photoCount));
    setRetake(null);
    setFilter("Original");
    setStripUrl(null);
    setPhase("idle");
    setActiveSlot(null);
    setCurtain((c) => c + 1);
    setCurtainOn(true);
    setTimeout(() => setCurtainOn(false), 1500);
    setStage("booth");
    setPermissionIntro(true);
    void autoCamera();
  }

  function chooseCount(n: number) {
    if (phase !== "idle") return;
    setPhotoCount(n);
    setPhotos(emptySlots(n));
  }

  function goHome() {
    leaveDuo(true);
    runRef.current++;
    setStickers([]);
    setSelSticker(null);
    stopCamera();
    setPhotos(emptySlots(photoCount));
    setStage("home");
    setFilter("Original");
    setMessage("");
    setCounter(null);
    setRetake(null);
    setPhase("idle");
    setStripUrl(null);
  }

  /* ---------- capture ---------- */
  function grabFrame(): string | null {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    // NOTE: the live preview is mirrored with CSS only. The saved frame is the true,
    // un-mirrored image, so text on clothes etc. reads correctly in the final strip.
    const canvas = coverCanvas(v, v.videoWidth, v.videoHeight, PHOTO_W, PHOTO_H);
    return canvas.toDataURL("image/jpeg", 0.93);
  }

  function captureInto(slot: number) {
    const url = grabFrame();
    if (!url) return false;
    const id = photoId++;
    setShot((s) => s + 1);
    if (sound) playShutter();
    setFresh(id);
    setPhotos((cur) => { const next = [...cur]; next[slot] = { url, id }; return next; });
    return true;
  }

  async function runCountdown(id: number) {
    for (let n = countdown; n > 0; n--) {
      setCounter(n);
      if (sound) playTick();
      await sleep(900);
      if (runRef.current !== id) return false;
    }
    setCounter(null);
    return true;
  }

  // ONE click: takes every photo in a row, then moves on to the result by itself.
  async function startSession() {
    if (!cameraOn || phase !== "idle") return;
    const id = ++runRef.current;
    setPhase("capturing");
    scrollToCamera();
    setPhotos(emptySlots(photoCount));
    setMessage("");
    await sleep(350);
    for (let i = 0; i < photoCount; i++) {
      setActiveSlot(i);
      if (!(await runCountdown(id))) return;
      if (!captureInto(i)) { setMessage("The camera isn't ready yet. Please try again."); setPhase("idle"); setActiveSlot(null); return; }
      await sleep(i === photoCount - 1 ? 1500 : 1300);
      if (runRef.current !== id) return;
    }
    stopCamera();
    setPhase("idle");
    setActiveSlot(null);
    setStripUrl(null);
    setReveal("print");
    setStage("result");
  }

  function cancelSession() {
    if (isDuo) duoRef.current?.send({ t: "cancel" });
    runRef.current++;
    setCounter(null);
    setPhase("idle");
    setActiveSlot(null);
    setPhotos(emptySlots(photoCount));
  }

  async function takeRetake() {
    if (isDuo) { if (retake !== null) await startDuoSession([retake]); return; }
    if (retake === null || !cameraOn || phase !== "idle") return;
    const id = ++runRef.current;
    setPhase("capturing");
    scrollToCamera();
    setActiveSlot(retake);
    if (!(await runCountdown(id))) return;
    if (!captureInto(retake)) { setMessage("The camera isn't ready yet. Please try again."); setPhase("idle"); return; }
    await sleep(1500);
    if (runRef.current !== id) return;
    stopCamera();
    setPhase("idle");
    setActiveSlot(null);
    setRetake(null);
    setReveal("swap");
    setStage("result");
  }

  function cancelRetake() {
    if (isDuo) { duoRef.current?.send({ t: "cancelRetake" }); localCancelRetake(); return; }
    runRef.current++;
    stopCamera();
    setCounter(null);
    setPhase("idle");
    setActiveSlot(null);
    setRetake(null);
    setStage("result");
  }

  /* ---------- two-person booth ---------- */
  function localEnterRetake(index: number) {
    runRef.current++;
    setRetake(index);
    setActiveSlot(index);
    setPhase("idle");
    setCounter(null);
    setFresh(null);
    setStage("booth");
  }
  function localCancelRetake() {
    runRef.current++;
    setCounter(null);
    setPhase("idle");
    setActiveSlot(null);
    setRetake(null);
    setStage("result");
  }
  function localEnterRoom() {
    runRef.current++;
    setPhotos(emptySlots(photoCount));
    setRetake(null);
    setFilter("Original");
    setStripUrl(null);
    setStickers([]);
    setSelSticker(null);
    setPhase("idle");
    setActiveSlot(null);
    setCounter(null);
    setStage("booth");
  }

  function leaveDuo(notify: boolean) {
    const conn = duoRef.current;
    if (conn) {
      if (notify) conn.send({ t: "bye" });
      duoRef.current = null;
      setTimeout(() => conn.close(), 300);
    }
    remoteStreamRef.current = null;
    framesRef.current.clear();
    doneSlotsRef.current.clear();
    duoWasConnected.current = false;
    setMode("solo");
    setDuoRole(null);
    setDuoStatus("waiting");
    setDuoCode("");
  }

  function enterDuo(role: "host" | "guest", code = "") {
    setRoomModal(false);
    leaveDuo(false);
    runRef.current++;
    stopCamera();
    setBooth("Booth for two");
    setMode("duo");
    setDuoRole(role);
    setDuoCode(code.toUpperCase());
    setDuoStatus("waiting");
    setMessage("");
    setPhotos(emptySlots(photoCount));
    setRetake(null);
    setFilter("Original");
    setStripUrl(null);
    setStickers([]);
    setSelSticker(null);
    setPhase("idle");
    setActiveSlot(null);
    setCurtain((c) => c + 1);
    setCurtainOn(true);
    setTimeout(() => setCurtainOn(false), 1500);
    setStage("booth");
    setPermissionIntro(true);
    void autoCamera();
  }

  async function connectDuo() {
    const stream = streamRef.current;
    if (!stream || duoRef.current || !duoRole) return;
    const conn = new DuoConnection(duoRole, stream, {
      onStatus: (st) => setDuoStatus(st),
      onMessage: (m) => handlerRef.current(m),
      onRemoteStream: (st) => { remoteStreamRef.current = st; setRemoteTick((t) => t + 1); },
      onCode: (c) => setDuoCode(c)
    });
    duoRef.current = conn;
    setDuoStatus("waiting");
    try {
      if (duoRole === "host") await conn.startHost();
      else await conn.startGuest(duoCode);
    } catch (e) {
      setDuoStatus("failed");
      setMessage(e instanceof Error ? e.message : "Couldn't open the room.");
    }
  }

  function grabDuoFrame(): string | null {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    return coverCanvas(v, v.videoWidth, v.videoHeight, PHOTO_W / 2, PHOTO_H).toDataURL("image/jpeg", 0.9);
  }

  async function placeFrame(slot: number, side: "host" | "guest", data: string) {
    const entry = framesRef.current.get(slot) ?? {};
    entry[side] = data;
    framesRef.current.set(slot, entry);
    if (!entry.host || !entry.guest) return;
    framesRef.current.delete(slot);
    const [a, b] = await Promise.all([loadImage(entry.host), loadImage(entry.guest)]);
    const canvas = document.createElement("canvas");
    canvas.width = PHOTO_W;
    canvas.height = PHOTO_H;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(a, 0, 0, PHOTO_W / 2, PHOTO_H); // host on the left
    ctx.drawImage(b, PHOTO_W / 2, 0, PHOTO_W / 2, PHOTO_H); // guest on the right
    const id = photoId++;
    const url = canvas.toDataURL("image/jpeg", 0.93);
    setFresh(id);
    setPhotos((cur) => { const next = [...cur]; next[slot] = { url, id }; return next; });
    doneSlotsRef.current.add(slot);
  }

  function doShoot(slot: number) {
    const url = grabDuoFrame();
    setShot((n) => n + 1);
    if (sound) playShutter();
    if (!url || !duoRole) return;
    duoRef.current?.sendFrame(slot, url);
    void placeFrame(slot, duoRole, url);
  }

  function finishDuo(wasRetake: boolean) {
    runRef.current++;
    setCounter(null);
    setPhase("idle");
    setActiveSlot(null);
    setRetake(null);
    setReveal(wasRetake ? "swap" : "print");
    if (!wasRetake) setStripUrl(null);
    setStage("result");
  }

  // Whoever presses Start runs the clock; the friend's screen follows along.
  async function startDuoSession(slots: number[]) {
    const conn = duoRef.current;
    if (!conn || duoStatus !== "connected" || phase !== "idle") return;
    const id = ++runRef.current;
    const wasRetake = retake !== null;
    setPhase("capturing");
    setMessage("");
    scrollToCamera();
    if (!wasRetake) setPhotos(emptySlots(photoCount));
    slots.forEach((n) => { doneSlotsRef.current.delete(n); framesRef.current.delete(n); });
    conn.send({ t: "begin", slots, count: photoCount, countdown, retake: wasRetake ? retake : null });
    await sleep(600);
    for (const slot of slots) {
      setActiveSlot(slot);
      for (let n = countdown; n > 0; n--) {
        conn.send({ t: "tick", n, slot });
        setCounter(n);
        if (sound) playTick();
        await sleep(900);
        if (runRef.current !== id) return;
      }
      setCounter(null);
      conn.send({ t: "shoot", slot });
      doShoot(slot);
      for (let w = 0; w < 100 && !doneSlotsRef.current.has(slot) && runRef.current === id; w++) await sleep(100);
      await sleep(1300);
      if (runRef.current !== id) return;
    }
    conn.send({ t: "done" });
    finishDuo(wasRetake);
  }

  handlerRef.current = (m: DuoMessage) => {
    switch (m.t) {
      case "begin": {
        const count = Number(m.count);
        const rt = m.retake === null || m.retake === undefined ? null : Number(m.retake);
        const slots = (m.slots as number[]) ?? [];
        runRef.current++;
        setPhotoCount(count);
        setCountdown(Number(m.countdown));
        if (rt === null) { setPhotos(emptySlots(count)); setRetake(null); } else setRetake(rt);
        slots.forEach((n) => { doneSlotsRef.current.delete(n); framesRef.current.delete(n); });
        setPhase("capturing");
        setActiveSlot(slots[0] ?? null);
        setStage("booth");
        setMessage("");
        scrollToCamera();
        break;
      }
      case "tick":
        setActiveSlot(Number(m.slot));
        setCounter(Number(m.n));
        if (sound) playTick();
        break;
      case "shoot":
        setCounter(null);
        setActiveSlot(Number(m.slot));
        doShoot(Number(m.slot));
        break;
      case "frame":
        void placeFrame(Number(m.slot), duoRole === "host" ? "guest" : "host", String(m.data));
        break;
      case "done":
        finishDuo(retake !== null);
        break;
      case "cancel":
        runRef.current++;
        setCounter(null);
        setPhase("idle");
        setActiveSlot(null);
        if (retake === null) setPhotos(emptySlots(photoCount));
        break;
      case "enterRetake": localEnterRetake(Number(m.slot)); break;
      case "cancelRetake": localCancelRetake(); break;
      case "enterRoom": localEnterRoom(); break;
      case "bye":
        showToast("Your friend left the room.");
        goHome();
        break;
    }
  };

  async function copyInvite() {
    const link = `${window.location.origin}/?room=${duoCode}`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2200); }
    catch { window.prompt("Copy this invite link:", link); }
  }
  async function shareInvite() {
    try { await navigator.share({ title: "FLASHBACK photobooth", text: "Take photos with me in FLASHBACK!", url: `${window.location.origin}/?room=${duoCode}` }); } catch { /* cancelled */ }
  }

  /* ---------- retake from the result screen ---------- */
  async function beginRetake(index: number) {
    if (isDuo) { duoRef.current?.send({ t: "enterRetake", slot: index }); localEnterRetake(index); return; }
    runRef.current++;
    setRetake(index);
    setActiveSlot(index);
    setPhase("idle");
    setFresh(null);
    setStage("booth");
    await startCamera();
  }

  async function retakeAll() {
    if (isDuo) { duoRef.current?.send({ t: "enterRoom" }); localEnterRoom(); return; }
    runRef.current++;
    setStickers([]);
    setSelSticker(null);
    setPhotos(emptySlots(photoCount));
    setRetake(null);
    setFilter("Original");
    setStripUrl(null);
    setPhase("idle");
    setActiveSlot(null);
    setStage("booth");
    const ok = await startCamera();
    if (!ok) setPermissionIntro(true);
  }

  /* ---------- upload fallback (with manual crop) ---------- */
  async function uploadPhotos(files: FileList | null) {
    if (!files || !files.length) return;
    const chosen = Array.from(files).slice(0, photoCount);
    const items: CropJob["items"] = [];
    let failed = 0;
    for (const file of chosen) { // one after another, so the order you picked is the order you crop
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("read failed"));
          reader.readAsDataURL(file);
        });
        items.push({ img: await loadImage(dataUrl) });
      } catch { failed++; }
    }
    if (!items.length) { setMessage("Those files couldn't be opened as photos. Please try JPG or PNG images."); return; }
    setMessage(failed ? `${failed} ${failed === 1 ? "file" : "files"} couldn't be opened and ${failed === 1 ? "was" : "were"} skipped.` : "");
    setPermissionIntro(false);
    setCrop(defaultCrop);
    setCropJob({ items, index: 0, results: [] });
  }

  const cropItem = cropJob ? cropJob.items[cropJob.index] : null;
  const cropBox = cropItem ? cropLayout(cropItem.img.naturalWidth, cropItem.img.naturalHeight, crop) : null;

  function changeZoom(zoom: number) {
    if (!cropItem) return;
    setCrop((c) => normalizeCrop(cropItem.img.naturalWidth, cropItem.img.naturalHeight, { ...c, zoom: clamp(zoom, 1, CROP_MAX_ZOOM) }));
  }
  function onCropDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    cropDragRef.current = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy };
  }
  function onCropMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = cropDragRef.current;
    const frame = cropFrameRef.current;
    if (!drag || !frame || !cropItem || !cropBox) return;
    const r = frame.getBoundingClientRect();
    const dx = ((e.clientX - drag.x) * PHOTO_W) / r.width; // pointer movement in frame units
    const dy = ((e.clientY - drag.y) * PHOTO_H) / r.height;
    setCrop((c) => normalizeCrop(cropItem.img.naturalWidth, cropItem.img.naturalHeight, { zoom: c.zoom, cx: drag.cx - dx / cropBox.dw, cy: drag.cy - dy / cropBox.dh }));
  }
  function onCropUp() { cropDragRef.current = null; }

  function cancelCrop() { setCropJob(null); }

  function applyCrop() {
    if (!cropJob || !cropItem) return;
    const results = [...cropJob.results, renderCrop(cropItem.img, crop)];
    if (cropJob.index + 1 < cropJob.items.length) {
      setCropJob({ ...cropJob, index: cropJob.index + 1, results });
      setCrop(defaultCrop);
      return;
    }
    const slots: Slot[] = emptySlots(photoCount);
    results.forEach((url, i) => { slots[i] = { url, id: photoId++ }; });
    stopCamera();
    setPhotos(slots);
    setStripUrl(null);
    setReveal("print");
    setCropJob(null);
    setStage("result");
  }

  useEffect(() => {
    if (!cropJob) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setCropJob(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cropJob]);

  /* ---------- result: render preview strip + filter thumbnails ---------- */
  const srcs = photos.map((p) => p?.url ?? null);
  const srcKey = srcs.map((s) => (s ? s.length + s.slice(-24) : "-")).join("|");

  useEffect(() => {
    if (stage !== "result") return;
    let alive = true;
    composeStrip(srcs, filter, 1, { theme }).then((canvas) => {
      if (!alive) return;
      setStripUrl(canvas.toDataURL("image/jpeg", 0.92));
      setSwapKey((k) => k + 1);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, srcKey, filter, theme]);

  useEffect(() => {
    if (stage !== "result") return;
    const first = srcs.find(Boolean);
    if (!first) return;
    let alive = true;
    Promise.all(FILTERS.map(async (f) => {
      const c = await renderPhoto(first, f.name, 240, 180, 1);
      return [f.name, c.toDataURL("image/jpeg", 0.85)] as const;
    })).then((entries) => { if (alive) setThumbs(Object.fromEntries(entries)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, srcKey]);

  function pickFilter(name: FilterName) {
    if (name === filter) return;
    setReveal("swap");
    setFilter(name);
  }

  function pickTheme(name: ThemeName) {
    if (name === theme) return;
    setReveal("swap");
    setTheme(name);
  }

  /* ---------- stickers ---------- */
  function addSticker(kind: StickerKind) {
    if (stickers.length >= 14) { showToast("That's plenty of stickers!"); return; }
    const id = stickerId++;
    setStickers((cur) => [...cur, { id, kind, x: 0.5 + (Math.random() - 0.5) * 0.3, y: 0.42 + (Math.random() - 0.5) * 0.3, size: 0.17, rot: Math.round((Math.random() - 0.5) * 24) }]);
    setSelSticker(id);
  }
  function patchSticker(fn: (s: Sticker) => Sticker) {
    setStickers((cur) => cur.map((s) => (s.id === selSticker ? fn(s) : s)));
  }
  function removeSticker() {
    setStickers((cur) => cur.filter((s) => s.id !== selSticker));
    setSelSticker(null);
  }
  function onStickerDown(e: React.PointerEvent<HTMLDivElement>, s: Sticker) {
    const layer = layerRef.current;
    if (!layer) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = layer.getBoundingClientRect();
    dragRef.current = { id: s.id, dx: (e.clientX - r.left) / r.width - s.x, dy: (e.clientY - r.top) / r.height - s.y };
    setSelSticker(s.id);
  }
  function onStickerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    const layer = layerRef.current;
    if (!d || !layer) return;
    const r = layer.getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / r.width - d.dx, 0, 1);
    const y = clamp((e.clientY - r.top) / r.height - d.dy, 0, 1);
    setStickers((cur) => cur.map((s) => (s.id === d.id ? { ...s, x, y } : s)));
  }
  function onStickerUp() { dragRef.current = null; }

  async function downloadStrip() {
    if (downloading) return;
    setDownloading(true);
    try {
      const canvas = await composeStrip(srcs, filter, 2, { theme, stickers });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
      if (!blob) throw new Error("export failed");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `flashback-photo-strip-${filter.toLowerCase().replace(/[^a-z]+/g, "-")}.jpg`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      if (!nudgeDone.current) { nudgeDone.current = true; setNudge(true); }
    } catch {
      setMessage("Sorry, the strip couldn't be saved. Please try again.");
    }
    setDownloading(false);
  }

  const layout = stripLayout(photoCount);
  const takenCount = photos.filter(Boolean).length;
  const capturing = phase === "capturing";

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="wordmark" href="#" onClick={(e) => { e.preventDefault(); goHome(); }}>FLASHBACK<span>✳</span></a>
        <nav aria-label="Main navigation">
          <a href="#how">THE EXPERIENCE</a>
        </nav>
        <a className="nav-gallery" href="#privacy">A LITTLE NOTE</a>
      </header>

      {toast && <div className="toast" role="status">{toast}</div>}
      {roomModal && (
        <div className="modal-backdrop" role="presentation">
          <div className="permission-modal room-modal" role="dialog" aria-modal="true" aria-labelledby="room-title">
            <button className="modal-close" onClick={() => setRoomModal(false)} aria-label="Close"><X size={18} /></button>
            <div className="modal-bow">୨୧</div>
            <p className="eyebrow">BOOTH FOR TWO</p>
            <h2 id="room-title">Take photos<br /><em>together.</em></h2>
            <p>You each use your own camera, from anywhere. Your photos sit side by side on one strip.</p>
            <button className="primary-button full" onClick={() => enterDuo("host")}>CREATE A ROOM <Users size={15} /></button>
            <div className="or-line"><span>OR JOIN A FRIEND</span></div>
            <div className="join-row">
              <input value={joinInput} onChange={(e) => setJoinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} placeholder="ROOM CODE" aria-label="Room code" maxLength={6} />
              <button className="secondary-button" disabled={joinInput.length < 4} onClick={() => enterDuo("guest", joinInput)}>JOIN</button>
            </div>
          </div>
        </div>
      )}

      {stage === "home" && (
        <>
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow">A LITTLE PLACE TO KEEP A MOMENT</p>
              <h1>Some moments<br /><em>deserve a replay.</em></h1>
              <p className="hero-description">Step inside, take a few pictures, and leave with a little something to remember.</p>
              <button className="primary-button" onClick={() => enterBooth(booth)}>
                STEP INSIDE <ArrowRight size={16} />
              </button>
              <button className="friend-link" onClick={() => setRoomModal(true)}><Users size={14} /> or take photos with a friend, from anywhere</button>
              <p className="microcopy">NO ACCOUNT. NO PRESSURE. JUST YOU.</p>
            </div>
            <div className="booth-scene" aria-label="Illustrated photobooth entrance">
              <div className="wall-sign">
                <i className="pin" aria-hidden="true" />
                <p className="sign-title">take a little picture <HeartIcon size={13} /></p>
                {visits !== null && <p className="sign-visits"><Sparkle size={8} /> {visits.toLocaleString("en-IN")} {visits === 1 ? "visitor" : "visitors"} so far</p>}
              </div>
              <div className="booth">
                <div className="booth-sign">FLASHBACK</div>
                <div className="booth-roof" />
                <div className="curtain-frame">
                  <div className="curtain curtain-left" />
                  <div className="curtain curtain-right" />
                  <div className="booth-dark"><Aperture size={34} strokeWidth={1.1} /></div>
                </div>
                <div className="booth-base" />
                <div className="booth-caption">ONE MOMENT, PLEASE</div>
              </div>
              <div className="strip-pinned strip-one"><span>✳</span><i /><i /><i /></div>
              <div className="strip-pinned strip-two"><span>FLASHBACK</span><i /><i /></div>
              <div className="floor-line" />
            </div>
          </section>

          <section className="intro-band" id="how">
            <p className="eyebrow">A VERY SMALL ESCAPE</p>
            <h2>Like finding a photo strip<br /><em>at the bottom of your bag.</em></h2>
            <p>Choose a booth. Get comfortable. Let the countdown do its thing.<br />We'll take care of the little details.</p>
          </section>

          <section className="privacy-band" id="privacy">
            <Heart size={18} strokeWidth={1.2} />
            <p>Your pictures stay on your device. <strong>We don't upload or keep them.</strong></p>
          </section>

          <FeedbackBanner onOpen={() => setFeedbackOpen(true)} />
        </>
      )}

      {stage === "booth" && (
        <section className="booth-workspace">
          {curtainOn && (
            <div className="curtain-wipe" key={curtain} aria-hidden="true">
              <div className="cw cw-left" /><div className="cw cw-right" />
            </div>
          )}
          <button className="back-link" onClick={() => (retake !== null ? cancelRetake() : goHome())}>
            <ArrowLeft size={15} /> {retake !== null ? "BACK TO YOUR STRIP" : "BACK TO THE LOBBY"}
          </button>
          <div className="workspace-heading booth-heading">
            <VintageCamera className="heading-camera" />
            <Sparkle className="hs hs-1" size={20} /><Sparkle className="hs hs-2" size={13} /><Sparkle className="hs hs-3" size={16} />
            <p className="eyebrow">{retake !== null ? "ONE MORE TRY" : "YOU'RE IN"}</p>
            <h1>{retake !== null ? <>Retake photo {retake + 1}<em>.</em></> : <>{booth}<em>.</em></>}</h1>
            <p>{retake !== null ? "Only this photo will be replaced. The rest stay exactly as they are." : isDuo ? "Two cameras, one strip. Either of you can press start." : "Find your light. Press start once. We'll take it from there."}</p>
          </div>

          <div className="studio">
            <div className="studio-main">
              <div className="cabin" ref={cabinRef}>
                <FilmBand />
                <div className={`camera-frame ${capturing ? "is-capturing" : ""} ${isDuo ? "duo" : ""}`}>
                  <video ref={videoRef} autoPlay playsInline muted className={`camera-video ${cameraOn ? "on" : ""} ${isDuo ? (duoRole === "host" ? "half-left" : "half-right") : ""}`} />
                  {isDuo && <video ref={remoteVideoRef} autoPlay playsInline className={`camera-video remote ${duoStatus === "connected" ? "on" : ""} ${duoRole === "host" ? "half-right" : "half-left"}`} />}
                  {isDuo && duoStatus !== "connected" && (
                    <div className={`remote-wait ${duoRole === "host" ? "half-right" : "half-left"}`}>
                      <Users size={22} strokeWidth={1.2} />
                      <span>{duoStatus === "failed" ? "COULDN'T CONNECT" : duoRole === "host" ? "WAITING FOR YOUR FRIEND…" : "CONNECTING…"}</span>
                    </div>
                  )}
                  {isDuo && <span className="duo-divider" aria-hidden="true" />}
                  <button className="sound-toggle" onClick={() => setSound((v) => !v)} aria-label={sound ? "Turn sound off" : "Turn sound on"}>{sound ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
                  {!cameraOn && (
                    <div className="camera-placeholder">
                      <VintageCamera className="placeholder-camera" />
                      <span>YOUR LITTLE MOMENT GOES HERE</span>
                    </div>
                  )}
                  {counter !== null && <div className="countdown-overlay" key={`count-${counter}`}>{counter}</div>}
                  {shot > 0 && (
                    <div className="shutter-fx" key={`shot-${shot}`} aria-hidden="true">
                      <div className="iris" />
                      <div className="flash"><FlashPlate /></div>
                    </div>
                  )}
                  <div className="camera-corner corner-tl" /><div className="camera-corner corner-tr" />
                  <div className="camera-corner corner-bl" /><div className="camera-corner corner-br" />
                  {cameraOn && <div className="live-chip"><i /> {capturing && activeSlot !== null ? `PHOTO ${activeSlot + 1} OF ${photoCount}` : isDuo && duoStatus === "connected" ? "LIVE · TOGETHER" : "LIVE"}</div>}
                </div>
                <FilmBand />
              </div>

              <div className="progress" aria-hidden="true">
                {photos.map((p, i) => <span key={i} className={`dot ${p ? "done" : ""} ${activeSlot === i && capturing ? "now" : ""}`} />)}
              </div>

              <div className="camera-controls">
                {isDuo && duoStatus !== "connected" ? (
                  <>
                    <p className="eyebrow">{duoRole === "host" ? "YOUR ROOM" : "JOINING A ROOM"}</p>
                    {duoCode ? (
                      <div className="room-code" aria-label={`Room code ${duoCode}`}>{duoCode.split("").map((c, i) => <b key={i}>{c}</b>)}</div>
                    ) : (
                      <p className="edit-help">{cameraOn ? "Opening your room…" : "Allow your camera and your room opens."}</p>
                    )}
                    {duoRole === "host" && duoCode && (
                      <>
                        {qrUrl && (
                          <div className="room-qr">
                            <img src={qrUrl} alt={`QR code to join room ${duoCode}`} />
                            <span>SCAN ON YOUR FRIEND'S PHONE</span>
                          </div>
                        )}
                        <p className="edit-help">Or send them this link. The booth starts as soon as they join.</p>
                        <button className="primary-button full" onClick={copyInvite}><Copy size={15} /> {copied ? "LINK COPIED" : "COPY INVITE LINK"}</button>
                        {typeof navigator !== "undefined" && "share" in navigator && <button className="secondary-button full" onClick={shareInvite}>SHARE…</button>}
                      </>
                    )}
                    {duoRole === "guest" && duoStatus !== "failed" && <p className="edit-help">Connecting to your friend… this can take a few seconds.</p>}
                    {!cameraOn && <button className="primary-button full" onClick={() => setPermissionIntro(true)}>TURN ON CAMERA <Camera size={15} /></button>}
                    <button className="text-button" onClick={goHome}>LEAVE ROOM</button>
                  </>
                ) : retake !== null ? (
                  <>
                    <p className="eyebrow">RETAKING PHOTO 0{retake + 1}</p>
                    {!cameraOn ? (
                      <button className="primary-button full" onClick={startCamera}>TURN ON CAMERA <Camera size={15} /></button>
                    ) : (
                      <button className="primary-button full" disabled={capturing} onClick={takeRetake}>{capturing ? "SMILE…" : `TAKE PHOTO 0${retake + 1}`} <Camera size={15} /></button>
                    )}
                    <button className="secondary-button full" disabled={capturing} onClick={cancelRetake}><X size={15} /> KEEP THE OLD ONE</button>
                  </>
                ) : (
                  <>
                    <p className="eyebrow">{isDuo ? "● CONNECTED WITH YOUR FRIEND" : "SESSION SETTINGS"}</p>
                    <div className="field">
                      <span className="field-label">NUMBER OF PHOTOS</span>
                      <div className="seg" role="radiogroup" aria-label="Number of photos">
                        {COUNTS.map((n) => (
                          <button key={n} role="radio" aria-checked={photoCount === n} disabled={capturing} className={photoCount === n ? "seg-btn on" : "seg-btn"} onClick={() => chooseCount(n)}>
                            <MiniStrip n={n} /><b>{n}</b><small>{n === 1 ? "photo" : "photos"}</small>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="field">
                      <span className="field-label">COUNTDOWN BEFORE EACH PHOTO</span>
                      <div className="seg slim" role="radiogroup" aria-label="Countdown">
                        {COUNTDOWNS.map((n) => (
                          <button key={n} role="radio" aria-checked={countdown === n} disabled={capturing} className={countdown === n ? "seg-btn on" : "seg-btn"} onClick={() => setCountdown(n)}>
                            <b>{n}</b><small>sec</small>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="control-divider" />
                    {!cameraOn ? (
                      <button className="primary-button full" onClick={() => setPermissionIntro(true)}>TURN ON CAMERA <Camera size={15} /></button>
                    ) : capturing ? (
                      <>
                        <button className="primary-button full" disabled>PHOTO {Math.min((activeSlot ?? 0) + 1, photoCount)} OF {photoCount}…</button>
                        <button className="text-button" onClick={cancelSession}>CANCEL SESSION</button>
                      </>
                    ) : (
                      <button className="primary-button full pulse" onClick={() => (isDuo ? void startDuoSession(photos.map((_, i) => i)) : void startSession())}>START — TAKE {photoCount} {photoCount === 1 ? "PHOTO" : "PHOTOS"} <Sparkles size={15} /></button>
                    )}
                    {!capturing && !isDuo && <button className="secondary-button full" onClick={() => fileRef.current?.click()}><ImagePlus size={15} /> UPLOAD PHOTOS INSTEAD</button>}
                    <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void uploadPhotos(e.target.files); e.target.value = ""; }} />
                    <p className="privacy-small">One press takes all {photoCount} {photoCount === 1 ? "photo" : "photos"} automatically. Pictures stay in this browser.</p>
                  </>
                )}
                {isDuo && duoStatus === "connected" && <button className="text-button" onClick={goHome}>LEAVE ROOM</button>}
                {message && <p className="notice" role="status">{message}</p>}
              </div>
            </div>

            <aside className="studio-strip" aria-label="Your photo strip">
              <p className="strip-label">YOUR STRIP <span>{takenCount}/{photoCount}</span></p>
              <div className="pstrip">
                <div className="pstrip-head"><Sparkle size={13} /><span>FLASHBACK</span><Sparkle size={13} /></div>
                {photos.map((p, i) => (
                  <div key={i} className={`slot ${p ? "filled" : ""} ${activeSlot === i && capturing ? "active" : ""} ${retake === i ? "retaking" : ""}`}>
                    {p ? <img key={p.id} className={fresh === p.id ? "developing" : ""} src={p.url} alt={`Photo ${i + 1}`} /> : <span className="slot-num">0{i + 1}</span>}
                    {retake === i && !capturing && <span className="slot-tag">RETAKING</span>}
                  </div>
                ))}
                <div className="pstrip-foot"><HeartIcon size={12} /> little moments, forever captured.</div>
              </div>
            </aside>
          </div>

          {permissionIntro && (
            <div className="modal-backdrop" role="presentation">
              <div className="permission-modal" role="dialog" aria-modal="true" aria-labelledby="permission-title">
                <button className="modal-close" onClick={() => setPermissionIntro(false)} aria-label="Close"><X size={18} /></button>
                <div className="modal-bow">୨୧</div>
                <p className="eyebrow">BEFORE WE BEGIN</p>
                <h2 id="permission-title">A quick little<br /><em>camera check.</em></h2>
                <p>FLASHBACK needs camera access to take your pictures. Your photos stay right here in your browser — nothing gets uploaded.</p>
                <button className="primary-button full" onClick={startCamera}>ALLOW CAMERA ACCESS <Camera size={15} /></button>
                <button className="text-button" onClick={() => { setPermissionIntro(false); fileRef.current?.click(); }}>I'D RATHER UPLOAD PHOTOS</button>
              </div>
            </div>
          )}

          {cropJob && cropItem && cropBox && (
            <div className="crop-backdrop" role="presentation">
              <div className="crop-modal" role="dialog" aria-modal="true" aria-labelledby="crop-title">
                <button className="modal-close" onClick={cancelCrop} aria-label="Cancel upload"><X size={18} /></button>
                <p className="eyebrow">FRAME YOUR PHOTO</p>
                <h2 id="crop-title">Crop it <em>your way.</em></h2>
                <div className="crop-progress" aria-live="polite">
                  <span>PHOTO {cropJob.index + 1} OF {cropJob.items.length}</span>
                  <span className="crop-dots" aria-hidden="true">
                    {cropJob.items.map((_, i) => <i key={i} className={i < cropJob.index ? "done" : i === cropJob.index ? "now" : ""} />)}
                  </span>
                </div>
                <div
                  ref={cropFrameRef}
                  className="crop-frame"
                  onPointerDown={onCropDown}
                  onPointerMove={onCropMove}
                  onPointerUp={onCropUp}
                  onPointerCancel={onCropUp}
                  aria-label="Crop area. Drag the photo to reposition it."
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className="crop-img"
                    src={cropItem.img.src}
                    alt=""
                    draggable={false}
                    style={{ left: `${(cropBox.ox / PHOTO_W) * 100}%`, top: `${(cropBox.oy / PHOTO_H) * 100}%`, width: `${(cropBox.dw / PHOTO_W) * 100}%`, height: `${(cropBox.dh / PHOTO_H) * 100}%` }}
                  />
                  <span className="crop-guides" aria-hidden="true" />
                </div>
                <p className="crop-hint">DRAG TO MOVE · USE THE SLIDER TO ZOOM</p>
                <div className="crop-zoom">
                  <button type="button" onClick={() => changeZoom(crop.zoom - 0.25)} disabled={crop.zoom <= 1} aria-label="Zoom out"><Minus size={16} /></button>
                  <input type="range" min={1} max={CROP_MAX_ZOOM} step={0.01} value={crop.zoom} onChange={(e) => changeZoom(Number(e.target.value))} aria-label="Zoom" />
                  <button type="button" onClick={() => changeZoom(crop.zoom + 0.25)} disabled={crop.zoom >= CROP_MAX_ZOOM} aria-label="Zoom in"><Plus size={16} /></button>
                  <button type="button" className="crop-reset" onClick={() => setCrop(defaultCrop)}><RotateCcw size={14} /> RESET CROP</button>
                </div>
                <button className="primary-button full crop-apply" onClick={applyCrop}>
                  {cropJob.index + 1 < cropJob.items.length ? "APPLY CROP & NEXT" : "FINISH CROPPING"} <Check size={15} />
                </button>
                <button className="text-button crop-cancel" onClick={cancelCrop}>CANCEL UPLOAD</button>
              </div>
            </div>
          )}
        </section>
      )}

      {stage === "result" && (
        <section className="result-workspace">
          <button className="back-link" onClick={retakeAll}><ArrowLeft size={15} /> BACK TO THE BOOTH</button>
          <div className="workspace-heading booth-heading">
            <Sparkle className="hs hs-1" size={20} /><Sparkle className="hs hs-2" size={13} /><Sparkle className="hs hs-3" size={16} />
            <p className="eyebrow">FRESH FROM THE BOOTH</p>
            <h1>Your little <em>flashback.</em></h1>
            <p>Pick a mood, tap any photo to retake it, then keep it forever.</p>
          </div>
          <div className="result-layout">
            <div className="printer-area">
              <div className="printer">
                <span className="printer-light" />
                <span className="printer-label">FLASHBACK · PRINTING</span>
                <Aperture size={16} strokeWidth={1.3} />
                <div className="printer-slot" />
              </div>
              <div className="strip-viewport" style={{ aspectRatio: `${layout.W} / ${layout.H}` }}>
                {stripUrl ? (
                  <div className={`strip-sheet ${reveal}`} key={swapKey}>
                    <img src={stripUrl} alt="Your finished photo strip" draggable={false} />
                    {layout.rects.map((r, i) => (
                      <button
                        key={i}
                        className="retake-hit"
                        aria-label={`Retake photo ${i + 1}`}
                        onClick={() => void beginRetake(i)}
                        style={{ left: `${(r.x / layout.W) * 100}%`, top: `${(r.y / layout.H) * 100}%`, width: `${(r.w / layout.W) * 100}%`, height: `${(r.h / layout.H) * 100}%` }}
                      >
                        <span><RotateCcw size={13} /> RETAKE PHOTO {i + 1}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="strip-loading"><Sparkle size={22} /><span>DEVELOPING…</span></div>
                )}
                <div className="sticker-layer" ref={layerRef}>
                  {stickers.map((st) => (
                    <div
                      key={st.id}
                      className={selSticker === st.id ? "sticker sel" : "sticker"}
                      style={{ left: `${st.x * 100}%`, top: `${st.y * 100}%`, width: `${st.size * 100}%`, transform: `translate(-50%, -50%) rotate(${st.rot}deg)` }}
                      onPointerDown={(e) => onStickerDown(e, st)}
                      onPointerMove={onStickerMove}
                      onPointerUp={onStickerUp}
                      onPointerCancel={onStickerUp}
                    >
                      <StickerArt kind={st.kind} />
                    </div>
                  ))}
                </div>
              </div>
              <p className="tap-hint">TAP A PHOTO TO RETAKE JUST THAT ONE</p>
            </div>

            <div className="edit-panel">
              <p className="eyebrow">MAKE IT YOURS</p>
              <h2>A little <em>finishing touch.</em></h2>
              <p className="edit-help">One filter, applied to every photo in the strip.</p>
              <div className="filter-options" role="radiogroup" aria-label="Filters">
                {FILTERS.map((item) => (
                  <button key={item.name} role="radio" aria-checked={filter === item.name} className={filter === item.name ? "filter-card selected" : "filter-card"} onClick={() => pickFilter(item.name)}>
                    <span className="filter-thumb">{thumbs[item.name] ? <img src={thumbs[item.name]} alt="" /> : null}</span>
                    <span className="filter-name">{item.name}</span>
                    <span className="filter-note">{item.note}</span>
                    {filter === item.name && <span className="filter-check"><Check size={11} /></span>}
                  </button>
                ))}
              </div>
              <div className="panel-block">
                <p className="block-label">FRAME</p>
                <div className="theme-row" role="radiogroup" aria-label="Strip frame">
                  {(Object.keys(THEMES) as ThemeName[]).map((n) => (
                    <button key={n} role="radio" aria-checked={theme === n} className={theme === n ? "theme-btn on" : "theme-btn"} onClick={() => pickTheme(n)}>
                      <i style={{ background: `linear-gradient(135deg, ${THEMES[n].top}, ${THEMES[n].bottom})`, borderColor: THEMES[n].line1 }} />
                      <span>{n}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="panel-block">
                <p className="block-label">STICKERS <span>tap to add · drag to move</span></p>
                <div className="sticker-row">
                  {(Object.keys(STICKERS) as StickerKind[]).map((k) => (
                    <button key={k} className="sticker-btn" aria-label={`Add a ${STICKERS[k].label}`} onClick={() => addSticker(k)}><StickerArt kind={k} /></button>
                  ))}
                </div>
                {selSticker !== null && (
                  <div className="sticker-tools" role="toolbar" aria-label="Selected sticker">
                    <button onClick={() => patchSticker((x) => ({ ...x, size: clamp(x.size - 0.03, 0.06, 0.5) }))} aria-label="Smaller"><Minus size={14} /></button>
                    <button onClick={() => patchSticker((x) => ({ ...x, size: clamp(x.size + 0.03, 0.06, 0.5) }))} aria-label="Bigger"><Plus size={14} /></button>
                    <button onClick={() => patchSticker((x) => ({ ...x, rot: x.rot + 15 }))} aria-label="Rotate"><RotateCw size={14} /></button>
                    <button onClick={removeSticker} aria-label="Delete sticker"><Trash2 size={14} /></button>
                  </div>
                )}
                {stickers.length > 0 && <button className="text-button left" onClick={() => { setStickers([]); setSelSticker(null); }}>CLEAR ALL STICKERS</button>}
              </div>
              <button className="primary-button full download-button" onClick={downloadStrip} disabled={downloading || !stripUrl}><Download size={16} /> {downloading ? "PREPARING…" : "DOWNLOAD YOUR STRIP"}</button>
              <button className="secondary-button full" onClick={retakeAll}><RefreshCw size={15} /> RETAKE THE WHOLE STRIP</button>
              <button className="text-button" onClick={goHome}>{isDuo ? "LEAVE ROOM AND GO HOME" : "FINISH AND RETURN HOME"}</button>
              {message && <p className="notice" role="status">{message}</p>}
              {nudge && <FeedbackNudge onOpen={() => setFeedbackOpen(true)} onDismiss={() => setNudge(false)} />}
              <p className="privacy-small"><Check size={13} /> Your photos are not stored online.</p>
            </div>
          </div>
        </section>
      )}

      <footer className="footer">
        <a className="wordmark" href="#" onClick={(e) => { e.preventDefault(); goHome(); }}>FLASHBACK<span>✳</span></a>
        <p>MADE FOR THE MOMENTS YOU WANT TO KEEP.</p>
        <span className="footer-love">MADE WITH LOVE, ISHIKA ♡</span>
      </footer>

      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} onSent={() => { nudgeDone.current = true; setNudge(false); }} />
    </main>
  );
}
