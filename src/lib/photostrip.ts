// Image + filter + photo-strip engine for FLASHBACK.
// All filters are done per-pixel on a canvas (not with ctx.filter) so they behave the
// same in every browser, and every filter is always applied to the untouched original,
// so filters can never stack and no quality is lost when switching.

export type FilterName = "Original" | "B&W High Contrast" | "B&W Low Contrast" | "Vintage";

export const FILTERS: { name: FilterName; note: string }[] = [
  { name: "Original", note: "As you were" },
  { name: "B&W High Contrast", note: "Bold & graphic" },
  { name: "B&W Low Contrast", note: "Soft & dreamy" },
  { name: "Vintage", note: "Warm & nostalgic" }
];

// Captured photos are stored as 4:3 landscape JPEGs, NOT mirrored.
export const PHOTO_W = 1440;
export const PHOTO_H = 1080;

const imageCache = new Map<string, Promise<HTMLImageElement>>();
export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image failed to load"));
      img.src = src;
    });
    imageCache.set(src, p);
    if (imageCache.size > 40) imageCache.delete(imageCache.keys().next().value as string);
  }
  return p;
}

/** Centre-crop (cover) any image/video source into a canvas of outW x outH. */
export function coverCanvas(source: CanvasImageSource, sw: number, sh: number, outW: number, outH: number) {
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(outW / sw, outH / sh);
  const cw = outW / scale;
  const ch = outH / scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, outW, outH);
  return canvas;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function applyFilter(canvas: HTMLCanvasElement, name: FilterName, seed = 1) {
  if (name === "Original") return;
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  const image = ctx.getImageData(0, 0, w, h);
  const d = image.data;
  const rnd = mulberry32(seed * 9973 + 17);
  const cx = w / 2;
  const cy = h / 2;
  const maxD = Math.hypot(cx, cy);
  const grainScale = Math.max(1, w / 900); // keep grain size looking the same at any resolution

  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;

    if (name === "B&W High Contrast") {
      // strong S-ish contrast around mid grey, deep blacks, bright whites, light grain
      let v = (l - 122) * 1.6 + 128 + (rnd() - 0.5) * 9 * grainScale;
      r = g = b = v;
    } else if (name === "B&W Low Contrast") {
      // lifted blacks, softened whites, gentle grain
      const v = (l - 128) * 0.8 + 132 + (rnd() - 0.5) * 7 * grainScale;
      r = g = b = v;
    } else {
      // VINTAGE: faded, warm, natural film look
      // 1. pull colour back a little so skin stays natural
      r = l + (r - l) * 0.82;
      g = l + (g - l) * 0.82;
      b = l + (b - l) * 0.82;
      // 2. a light touch of sepia (only 16%) rather than a heavy overlay
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = r * 0.84 + sr * 0.16;
      g = g * 0.84 + sg * 0.16;
      b = b * 0.84 + sb * 0.16;
      // 3. soft contrast
      r = (r - 128) * 0.92 + 128;
      g = (g - 128) * 0.92 + 128;
      b = (b - 128) * 0.92 + 128;
      // 4. faded film blacks, slightly warm in the shadows
      r = r * 0.9 + 25;
      g = g * 0.9 + 21;
      b = b * 0.9 + 17;
      // 5. gentle warm cast (kept small so it never turns orange)
      r *= 1.015;
      b *= 0.965;
      // 6. very soft vignette
      const x = (p % w) - cx;
      const y = ((p / w) | 0) - cy;
      const vig = 1 - 0.14 * Math.pow(Math.hypot(x, y) / maxD, 2.2);
      r *= vig; g *= vig; b *= vig;
      // 7. fine monochrome film grain (strongest in the mid-tones)
      const mid = 1 - Math.abs(l - 128) / 160;
      const n = (rnd() - 0.5) * (11 + 8 * Math.max(0, mid)) * grainScale;
      r += n; g += n; b += n;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b; // Uint8ClampedArray clamps for us
  }
  ctx.putImageData(image, 0, 0);
}

export async function renderPhoto(src: string, filter: FilterName, w: number, h: number, seed: number) {
  const img = await loadImage(src);
  const canvas = coverCanvas(img, img.naturalWidth, img.naturalHeight, w, h);
  applyFilter(canvas, filter, seed);
  return canvas;
}

/* ---------- photo strip layout + drawing ---------- */

export function stripLayout(count: number) {
  const W = 840, pad = 60, pw = 720, ph = 540, gap = 30, header = 175, footer = 175;
  const rects = Array.from({ length: count }, (_, i) => ({ x: pad, y: header + i * (ph + gap), w: pw, h: ph }));
  const H = header + count * ph + (count - 1) * gap + footer;
  return { W, H, rects };
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.2, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.5, y - s * 0.2, x, y + s * 0.9);
  ctx.fillStyle = color;
  ctx.fill();
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  // letterSpacing is not in every browser yet; fail quietly
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
}

/* ---------- frame themes + stickers ---------- */

export type ThemeName = "Cream" | "Blush" | "Cocoa";
export const THEMES: Record<ThemeName, {
  top: string; bottom: string; line1: string; line2: string; perf: string; ink: string; sub: string;
  accent: string; accentSoft: string; heart: string; heartSoft: string; date: string; rule: string; speckle: string;
}> = {
  Cream: { top: "#fcf5ec", bottom: "#f7ece1", line1: "#d9b9b4", line2: "#ead8cf", perf: "#e8d6cc", ink: "#493631", sub: "#a47778", accent: "#c99a9c", accentSoft: "#dcbcb6", heart: "#c68e92", heartSoft: "#d8aeb0", date: "#927b73", rule: "#e0c9c1", speckle: "120,88,70" },
  Blush: { top: "#f9e3df", bottom: "#f2d0cc", line1: "#c98a92", line2: "#e6b9bc", perf: "#e9bfc0", ink: "#5b3a3b", sub: "#a1616a", accent: "#b9727a", accentSoft: "#d79aa0", heart: "#b9727a", heartSoft: "#d79aa0", date: "#8f5a60", rule: "#e2adb0", speckle: "130,70,70" },
  Cocoa: { top: "#4e3a34", bottom: "#3d2d29", line1: "#c9a79c", line2: "#6e564e", perf: "#6a5148", ink: "#f7eadf", sub: "#e0b9b2", accent: "#e3b7ae", accentSoft: "#b98f87", heart: "#e8a3a8", heartSoft: "#c98a90", date: "#cdb2a7", rule: "#7d645b", speckle: "255,235,220" }
};

export type StickerKind = "heart" | "sparkle" | "star" | "flower" | "bow" | "cloud";
export type StickerPart = { d: string; fill: string; stroke?: string; sw?: number };
export type Sticker = { id: number; kind: StickerKind; x: number; y: number; size: number; rot: number };

const circleD = (cx: number, cy: number, r: number) =>
  `M${(cx - r).toFixed(2)} ${cy.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const petals = Array.from({ length: 5 }, (_, k) => {
  const a = ((k * 72 - 90) * Math.PI) / 180;
  return circleD(12 + Math.cos(a) * 5.4, 12 + Math.sin(a) * 5.4, 4.4);
}).join("");

// Every sticker is drawn on a 24x24 grid so the on-screen preview (SVG) and the downloaded file (canvas Path2D) match exactly.
export const STICKERS: Record<StickerKind, { label: string; parts: StickerPart[] }> = {
  heart: { label: "heart", parts: [{ d: "M12 21C3 14 2 9 5 6C8 3 11 5 12 8C13 5 16 3 19 6C22 9 21 14 12 21Z", fill: "#d98c93" }] },
  sparkle: { label: "sparkle", parts: [{ d: "M12 1C12 9 15 12 23 12C15 12 12 15 12 23C12 15 9 12 1 12C9 12 12 9 12 1Z", fill: "#e3b97c" }] },
  star: { label: "star", parts: [{ d: "M12 2.5L14.8 9L21.8 9.6L16.5 14.2L18.1 21L12 17.4L5.9 21L7.5 14.2L2.2 9.6L9.2 9Z", fill: "#e9c88f", stroke: "#e9c88f", sw: 1.6 }] },
  flower: { label: "flower", parts: [{ d: petals, fill: "#eab6ba" }, { d: circleD(12, 12, 3.2), fill: "#f5dba2" }] },
  bow: { label: "bow", parts: [
    { d: "M11 13L8 22.5L11.2 20.2L12 22.8L12.8 20.2L16 22.5L13 13Z", fill: "#c68387" },
    { d: "M12 12C9 4 1.5 5.5 3 12C4.5 18.5 9 18 12 12Z", fill: "#dca0a6" },
    { d: "M12 12C15 4 22.5 5.5 21 12C19.5 18.5 15 18 12 12Z", fill: "#dca0a6" },
    { d: circleD(12, 12, 2.6), fill: "#b9727a" }
  ] },
  cloud: { label: "cloud", parts: [{ d: "M7.5 19.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.4 9.8 4.8 4.8 0 0 1 17 19.5Z", fill: "#fffdfa", stroke: "#d9c3b9", sw: 1 }] }
};

function drawSticker(ctx: CanvasRenderingContext2D, st: Sticker, W: number, H: number) {
  ctx.save();
  ctx.translate(st.x * W, st.y * H);
  ctx.rotate((st.rot * Math.PI) / 180);
  const k = (st.size * W) / 24;
  ctx.scale(k, k);
  ctx.translate(-12, -12);
  ctx.shadowColor = "rgba(90,60,45,.22)";
  ctx.shadowBlur = 2 * k;
  ctx.shadowOffsetY = 0.5 * k;
  for (const part of STICKERS[st.kind].parts) {
    const path = new Path2D(part.d);
    ctx.fillStyle = part.fill;
    ctx.fill(path);
    if (part.stroke) {
      ctx.strokeStyle = part.stroke;
      ctx.lineWidth = part.sw ?? 1;
      ctx.lineJoin = "round";
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

/**
 * Draws the complete printed strip. The same function produces the on-screen preview
 * and the downloaded file, so what you see is exactly what you download.
 * Photos are never mirrored here. Stickers are only drawn when passed in `opts.stickers`
 * (the preview draws them as live, draggable SVGs instead).
 */
export async function composeStrip(
  srcs: (string | null)[],
  filter: FilterName,
  scale: number,
  opts: { theme?: ThemeName; stickers?: Sticker[] } = {}
) {
  const t = THEMES[opts.theme ?? "Cream"];
  try {
    await Promise.all([
      document.fonts.load('600 54px "Playfair Display"'),
      document.fonts.load('italic 500 30px "Playfair Display"'),
      document.fonts.load('400 16px "DM Mono"')
    ]);
  } catch { /* fall back to system fonts */ }

  const { W, H, rects } = stripLayout(srcs.length);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);

  // paper
  const paper = ctx.createLinearGradient(0, 0, 0, H);
  paper.addColorStop(0, t.top);
  paper.addColorStop(1, t.bottom);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  const rnd = mulberry32(42);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = `rgba(${t.speckle},${0.015 + rnd() * 0.03})`;
    ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 1.4, 1 + rnd() * 1.4);
  }

  // borders
  ctx.strokeStyle = t.line1;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.strokeStyle = t.line2;
  ctx.lineWidth = 1;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  // film perforations down both edges
  ctx.fillStyle = t.perf;
  for (let y = 190; y < H - 190; y += 46) {
    for (const x of [33, W - 45]) {
      ctx.beginPath();
      ctx.roundRect(x, y, 12, 22, 4);
      ctx.fill();
    }
  }

  // corner sparkles
  for (const [x, y] of [[48, 50], [W - 48, 50], [48, H - 50], [W - 48, H - 50]]) sparkle(ctx, x, y, 11, t.accent);

  // header
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.ink;
  ctx.font = '600 56px "Playfair Display", Georgia, serif';
  setSpacing(ctx, 8);
  ctx.fillText("FLASHBACK", W / 2 + 4, 98);
  setSpacing(ctx, 5);
  ctx.fillStyle = t.sub;
  ctx.font = '400 16px "DM Mono", monospace';
  ctx.fillText("VIRTUAL PHOTOBOOTH", W / 2 + 2, 134);
  setSpacing(ctx, 0);
  sparkle(ctx, W / 2 - 330, 80, 13, t.accent);
  sparkle(ctx, W / 2 + 330, 80, 13, t.accent);
  sparkle(ctx, W / 2 - 300, 100, 6, t.accentSoft);
  sparkle(ctx, W / 2 + 300, 100, 6, t.accentSoft);
  ctx.strokeStyle = t.rule;
  ctx.beginPath();
  ctx.moveTo(150, 156); ctx.lineTo(W / 2 - 22, 156);
  ctx.moveTo(W / 2 + 22, 156); ctx.lineTo(W - 150, 156);
  ctx.stroke();
  heart(ctx, W / 2, 155, 8, t.heart);

  // photos
  for (let i = 0; i < rects.length; i++) {
    const { x, y, w, h } = rects[i];
    ctx.save();
    ctx.shadowColor = "rgba(40,25,20,.30)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#fffdfa";
    ctx.fillRect(x - 9, y - 9, w + 18, h + 18);
    ctx.restore();
    ctx.strokeStyle = "#e6d6cc";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 9, y - 9, w + 18, h + 18);
    const src = srcs[i];
    if (src) {
      const photo = await renderPhoto(src, filter, Math.round(w * scale), Math.round(h * scale), i + 1);
      ctx.drawImage(photo, x, y, w, h);
    } else {
      ctx.fillStyle = "#efe3da";
      ctx.fillRect(x, y, w, h);
    }
  }

  // footer
  const fy = H - 175;
  heart(ctx, W / 2 - 34, fy + 52, 7, t.heartSoft);
  heart(ctx, W / 2, fy + 52, 9, t.heart);
  heart(ctx, W / 2 + 34, fy + 52, 7, t.heartSoft);
  ctx.fillStyle = t.sub;
  ctx.font = 'italic 500 32px "Playfair Display", Georgia, serif';
  ctx.fillText("little moments, forever captured.", W / 2, fy + 100);
  ctx.fillStyle = t.date;
  ctx.font = '400 16px "DM Mono", monospace';
  setSpacing(ctx, 4);
  const date = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
  ctx.fillText(date, W / 2 + 2, fy + 138);
  setSpacing(ctx, 0);

  for (const st of opts.stickers ?? []) drawSticker(ctx, st, W, H);

  return canvas;
}
