// Tiny synthesized sounds (no audio files needed).
let audio: AudioContext | null = null;

function ctx() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audio) audio = new AC();
    if (audio.state === "suspended") void audio.resume();
    return audio;
  } catch { return null; }
}

function click(c: AudioContext, at: number, freq: number, len: number, vol: number) {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * len)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(c.destination);
  src.start(at);
}

/** two quick mechanical clicks, like a shutter */
export function playShutter() {
  const c = ctx();
  if (!c) return;
  const t = c.currentTime;
  click(c, t, 2200, 0.05, 0.7);
  click(c, t + 0.07, 1400, 0.07, 0.6);
}

/** soft countdown tick */
export function playTick() {
  const c = ctx();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t + 0.14);
}
