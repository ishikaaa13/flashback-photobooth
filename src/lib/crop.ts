// Manual crop for uploaded photos.
// One set of numbers drives BOTH the on-screen preview and the exported file:
//   cropLayout() says where the image sits inside the PHOTO_W x PHOTO_H frame,
//   the preview positions the <img> with those numbers as percentages,
//   renderCrop() draws the same rectangle onto a PHOTO_W x PHOTO_H canvas.
import { PHOTO_H, PHOTO_W } from "@/lib/photostrip";

/** zoom: 1 = image just covers the frame. cx/cy: which point of the image (0..1) sits at the frame centre. */
export type CropState = { zoom: number; cx: number; cy: number };

export const CROP_MAX_ZOOM = 4;
export const defaultCrop: CropState = { zoom: 1, cx: 0.5, cy: 0.5 };

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Where the image is drawn inside the frame, in frame units (the frame is PHOTO_W x PHOTO_H). */
export function cropLayout(iw: number, ih: number, c: CropState) {
  const scale = Math.max(PHOTO_W / iw, PHOTO_H / ih) * clamp(c.zoom, 1, CROP_MAX_ZOOM);
  const dw = iw * scale;
  const dh = ih * scale;
  // clamping keeps the image covering the whole frame, so there are never empty gaps
  const ox = clamp(PHOTO_W / 2 - c.cx * dw, PHOTO_W - dw, 0);
  const oy = clamp(PHOTO_H / 2 - c.cy * dh, PHOTO_H - dh, 0);
  return { ox, oy, dw, dh };
}

/** Snap a crop to a valid one, so dragging past an edge doesn't build up "hidden" movement. */
export function normalizeCrop(iw: number, ih: number, c: CropState): CropState {
  const { ox, oy, dw, dh } = cropLayout(iw, ih, c);
  return { zoom: clamp(c.zoom, 1, CROP_MAX_ZOOM), cx: (PHOTO_W / 2 - ox) / dw, cy: (PHOTO_H / 2 - oy) / dh };
}

/** The final cropped photo, as a JPEG data URL (same format the camera path produces). */
export function renderCrop(img: HTMLImageElement, c: CropState) {
  const { ox, oy, dw, dh } = cropLayout(img.naturalWidth, img.naturalHeight, c);
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_W;
  canvas.height = PHOTO_H;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, ox, oy, dw, dh);
  return canvas.toDataURL("image/jpeg", 0.93);
}
