
"use client";

import { useState } from "react";

export default function Feedback() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("Feature idea");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!message.trim()) return;

    setLoading(true);
    setStatus("");

    try {
      const response = await fetch(
        "https://formspree.io/f/myejkqyr",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            category,
            message,
            _subject: "New FLASHBACK Feedback",
          }),
        }
      );

      if (!response.ok) throw new Error("Submission failed");

      setStatus("success");
      setMessage("");
      setCategory("Feature idea");
    } catch {
      setStatus("error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="feedback-section">
      <h2>Help make FLASHBACK better.</h2>
      <p>
        Have an idea, suggestion, or something you'd
        love to see? I'd love to hear from you.
      </p>

      <button
        className="feedback-open"
        onClick={() => {
          setOpen(true);
          setStatus("");
        }}
      >
        leave a little note ♡
      </button>

      {open && (
        <div className="feedback-overlay">
          <div className="feedback-modal">
            <button
              className="feedback-close"
              onClick={() => setOpen(false)}
              aria-label="Close"
            >
              ×
            </button>

            {status === "success" ? (
              <div className="feedback-success">
                <h2>Thank you! ♡</h2>
                <p>Your feedback has reached me. Thanks for helping make FLASHBACK better!</p>
                <button className="feedback-submit" onClick={() => setOpen(false)}>
                  Close
                </button>
              </div>
            ) : (
              <>
                <h2>Share your thoughts.</h2>
                <p>Your feedback means a lot.</p>

                <form onSubmit={handleSubmit}>
                  <label htmlFor="feedback-category">Category</label>
                  <select
                    id="feedback-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option>Feature idea</option>
                    <option>Filter suggestion</option>
                    <option>Design suggestion</option>
                    <option>Bug report</option>
                    <option>Other</option>
                  </select>

                  <label htmlFor="feedback-message">Your message</label>
                  <textarea
                    id="feedback-message"
                    placeholder="Write your thoughts here..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    required
                  />

                  {status === "error" && (
                    <p className="feedback-error">
                      Submission failed. Please try again.
                    </p>
                  )}

                  <button
                    type="submit"
                    className="feedback-submit"
                    disabled={loading || !message.trim()}
                  >
                    {loading ? "Sending..." : "Send feedback →"}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

