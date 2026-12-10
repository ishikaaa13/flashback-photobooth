# FLASHBACK

A Next.js virtual photobooth starter with a local-first camera workflow.

## Requirements
- Node.js 20.9 or newer
- VS Code
- Git

## Run locally
```bash
npm install
npm run dev
```
Open http://localhost:3000

Camera access requires localhost or HTTPS. The app asks for camera permission only after the user chooses to turn on the camera.

## Privacy
- Camera frames are captured in the browser.
- This starter does not upload photos to the backend.
- The `/api/status` endpoint is a small backend health/status example.
- Photo downloads are generated locally in the browser.

## GitHub
Create a repository named `flashback-photobooth`, then:
```bash
git init
git add .
git commit -m "Initial FLASHBACK photobooth"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/flashback-photobooth.git
git push -u origin main
```

## Deploy
Import the GitHub repository into Vercel and deploy. Camera access on the deployed site requires HTTPS.

## How the booth works
1. Choose 1, 2 or 4 photos and a countdown, then press START once. All photos are taken automatically.
2. The strip opens. Pick one of 4 filters (Original, B&W High Contrast, B&W Low Contrast, Vintage). Filters are always applied to the untouched originals, so switching never loses quality.
3. Tap any photo on the strip to retake only that one, or retake the whole strip.
4. Download the strip as a high-quality JPG (same image you see on screen).

The live preview is mirrored like a mirror; saved photos and the download are not mirrored.
Image and filter code lives in `src/lib/photostrip.ts`.

## Frames, stickers and sound
After the photos: pick a frame (Cream, Blush, Cocoa), tap stickers to add them, drag them where you like, and download. Stickers and frames are included in the downloaded file exactly as previewed. The speaker button on the camera turns the shutter sound on or off.

## Booth for two (different places)
On the homepage choose "or take photos with a friend". Create a room, send the invite link, and when your friend joins you both see each other side by side. Either of you can press Start; both countdowns stay in sync and the strip shows you on the left, your friend on the right. Tap any photo to retake it together.
- Video and photos go directly between the two browsers (WebRTC). The server only passes the short connection-setup messages.
- It works locally with no setup (open two browser windows).
- When deployed (Vercel) it needs the free Upstash database from `.env.example`, the same one used for the visitor counter.
- Some strict networks (office or college Wi-Fi) may block direct connections; those would need a paid relay (TURN) server, which is not included.

## Not included yet
QR sharing, accounts / saved photos, and persistent storage (photos live in memory and are download-only).
