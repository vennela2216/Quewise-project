import { useEffect, useState } from "react";

const QUOTES = [
  {
    text: "Time is the scarcest resource—we give it back to every visitor.",
    author: "A better way to wait",
    art: "hourglass",
  },
  {
    text: "Zero crowded waiting halls. Roam freely until your turn arrives.",
    author: "QueueWise Pro",
    art: "radar",
  },
  {
    text: "Smart triage, fair priority aging, and instant real-time updates.",
    author: "Designed for service teams",
    art: "flow",
  },
];

function QuoteArtwork({ type }) {
  if (type === "radar") {
    return (
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <circle cx="42" cy="42" r="31" fill="none" stroke="rgba(255,255,255,.28)" />
        <circle cx="42" cy="42" r="20" fill="none" stroke="rgba(255,255,255,.45)" />
        <circle cx="42" cy="42" r="8" fill="#6ee7b7" />
        <path d="M42 8v22m0 24v22M8 42h22m24 0h22" stroke="rgba(255,255,255,.4)" />
        <path d="M42 20c-10 0-17 7-17 16 0 12 17 29 17 29s17-17 17-29c0-9-7-16-17-16Z" fill="#fff" />
        <circle cx="42" cy="36" r="6" fill="#4f46e5" />
      </svg>
    );
  }
  if (type === "flow") {
    return (
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <path d="M18 22h19m10 0h19M18 42h19m10 0h19M18 62h19m10 0h19" stroke="rgba(255,255,255,.52)" strokeWidth="3" strokeLinecap="round" />
        <rect x="7" y="13" width="16" height="18" rx="5" fill="#a5b4fc" />
        <rect x="36" y="33" width="16" height="18" rx="5" fill="#6ee7b7" />
        <rect x="62" y="53" width="16" height="18" rx="5" fill="#fda4af" />
        <path d="m23 22 13 14m16 2 10 12" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="3 4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 84 84" aria-hidden="true">
      <path d="M24 13h36M24 71h36M29 15c0 12 12 15 13 27-1 12-13 15-13 27m26-54c0 12-12 15-13 27 1 12 13 15 13 27" fill="none" stroke="rgba(255,255,255,.78)" strokeWidth="3" strokeLinecap="round" />
      <path d="M33 53h18l7 14H26l7-14Zm6-18h6l6 10H33l6-10Z" fill="#6ee7b7" />
      <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,.22)" />
    </svg>
  );
}

export default function RotatingQuoteBanner({ intervalMs = 5000 }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((previous) => (previous + 1) % QUOTES.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  const current = QUOTES[index];
  return (
    <div className="quote-banner animate-float-slow" role="region" aria-label="Service inspiration quote">
      <div className="quote-artwork"><QuoteArtwork type={current.art} /></div>
      <div key={current.text} className="quote-content animate-fade-in" aria-live="polite">
        <div>
          <p className="quote-text">“{current.text}”</p>
          <p className="quote-author">{current.author}</p>
        </div>
      </div>
      <div className="quote-dots" aria-label="Select quote">
        {QUOTES.map((quote, quoteIndex) => (
          <button
            key={quote.art}
            type="button"
            className={quoteIndex === index ? "quote-dot active" : "quote-dot"}
            onClick={() => setIndex(quoteIndex)}
            aria-label={`Show quote ${quoteIndex + 1}`}
            aria-pressed={quoteIndex === index}
          />
        ))}
      </div>
    </div>
  );
}
