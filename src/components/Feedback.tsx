"use client";

import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";

export const FEEDBACK_CATEGORIES = ["New feature idea", "Filter suggestion", "Design suggestion", "Bug report", "Other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
const MAX_LEN = 1000;

/* ---------- little illustrated envelope ---------- */
export function Envelope({ size = 120, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`envelope ${className}`} width={size} height={size * 0.78} viewBox="0 0 120 94" aria-hidden="true">
      <rect x="6" y="18" width="108" height="70" rx="4" fill="#fffdfa" stroke="#d9bfb6" strokeWidth="1.5" />
      <path d="M6 22 L60 62 L114 22" fill="none" stroke="#d9bfb6" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M6 86 L48 52 M114 86 L72 52" fill="none" stroke="#ead9d1" strokeWidth="1.5" />
      <path className="env-flap" d="M6 20 L60 60 L114 20 Z" fill="#f4dfdc" stroke="#d9bfb6" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M60 70 C60 70 46 61 46 52.5 C46 47.5 50 45 53.5 45 C56.5 45 59 47 60 49 C61 47 63.5 45 66.5 45 C70 45 74 47.5 74 52.5 C74 61 60 70 60 70Z" transform="translate(0 -26)" fill="#b77f83" />
      <path d="M100 8 C100 13 102 15 107 15 C102 15 100 17 100 22 C100 17 98 15 93 15 C98 15 100 13 100 8Z" fill="#c99a9d" />
      <path d="M16 6 C16 9 17.5 10.5 20.5 10.5 C17.5 10.5 16 12 16 15 C16 12 14.5 10.5 11.5 10.5 C14.5 10.5 16 9 16 6Z" fill="#dcb8b4" />
    </svg>
  );
}

/* ---------- landing-page section (sits above the footer) ---------- */
export function FeedbackBanner({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="feedback-band" id="feedback" aria-labelledby="feedback-title">
      <div className="feedback-band-inner">
        <Envelope size={132} className="feedback-band-art" />
        <div className="feedback-band-copy">
          <p className="eyebrow feedback-eyebrow">A LITTLE SUGGESTION BOX</p>
          <h2 id="feedback-title">Have an idea for <em>FLASHBACK?</em> ♡</h2>
          <p>New feature ideas, filters, effects… I&apos;d love to hear them.</p>
          <button type="button" className="primary-button feedback-open" onClick={onOpen}>Leave a Little Note 💌</button>
        </div>
      </div>
    </section>
  );
}

/* ---------- gentle, dismissible nudge shown after a download ---------- */
export function FeedbackNudge({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  return (
    <div className="feedback-nudge" role="status">
      <Envelope size={46} className="feedback-nudge-art" />
      <div className="feedback-nudge-copy">
        <p>Had fun? Help make FLASHBACK even better!</p>
        <button type="button" onClick={onOpen}>Share Feedback</button>
      </div>
      <button type="button" className="feedback-nudge-x" onClick={onDismiss} aria-label="Dismiss"><X size={14} /></button>
    </div>
  );
}

/* ---------- the note window ---------- */
type SendState = "idle" | "sending" | "sent" | "error";

export function FeedbackModal({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent?: () => void }) {
  const [category, setCategory] = useState<FeedbackCategory>("New feature idea");
  const [text, setText] = useState("");
  const [honey, setHoney] = useState("");
  const [state, setState] = useState<SendState>("idle");
  const [error, setError] = useState("");
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const sending = state === "sending";

  // reset each time the window is opened
  useEffect(() => {
    if (!open) return;
    setState("idle");
    setError("");
    const t = setTimeout(() => areaRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !sending) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, sending, onClose]);

  if (!open) return null;
  const trimmed = text.trim();
  const canSend = trimmed.length >= 3 && !sending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, message: trimmed, website: honey }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || "Your note couldn't be sent. Please try again in a moment.");
        setState("error");
        return;
      }
      setState("sent");
      setText("");
      onSent?.();
    } catch {
      setError("Couldn't reach the server. Please check your connection and try again.");
      setState("error");
    }
  }

  return (
    <div className="modal-backdrop feedback-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !sending) onClose(); }}>
      <div className="feedback-modal" role="dialog" aria-modal="true" aria-labelledby="feedback-modal-title">
        <button type="button" className="modal-close" onClick={onClose} disabled={sending} aria-label="Close"><X size={18} /></button>
        {state === "sent" ? (
          <div className="feedback-sent">
            <Envelope size={120} className="feedback-sent-art" />
            <h2 id="feedback-modal-title">Thank <em>you.</em></h2>
            <p>Your little note has reached me! Thank you ♡</p>
            <button type="button" className="primary-button" onClick={onClose}>CLOSE</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <Envelope size={78} className="feedback-modal-art" />
            <p className="eyebrow feedback-eyebrow">A LITTLE NOTE</p>
            <h2 id="feedback-modal-title">Tell me <em>anything.</em></h2>
            <fieldset className="feedback-cats" disabled={sending}>
              <legend>WHAT IS IT ABOUT?</legend>
              {FEEDBACK_CATEGORIES.map((c) => (
                <label key={c} className={category === c ? "on" : ""}>
                  <input type="radio" name="feedback-category" value={c} checked={category === c} onChange={() => setCategory(c)} />
                  <span>{c}</span>
                </label>
              ))}
            </fieldset>
            <label className="feedback-field" htmlFor="feedback-message">YOUR MESSAGE</label>
            <textarea
              id="feedback-message"
              ref={areaRef}
              value={text}
              maxLength={MAX_LEN}
              rows={5}
              placeholder="I'd love to see..."
              onChange={(e) => setText(e.target.value)}
              disabled={sending}
            />
            <div className="feedback-count" aria-hidden="true">{text.length} / {MAX_LEN}</div>
            {/* honeypot: real people never see or fill this */}
            <input className="feedback-honey" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honey} onChange={(e) => setHoney(e.target.value)} />
            {state === "error" && <p className="feedback-error" role="alert">{error}</p>}
            <button type="submit" className="primary-button full" disabled={!canSend}>
              {sending ? "SENDING…" : state === "error" ? "TRY AGAIN" : "SEND MY NOTE"} <Send size={14} />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
