export default function WorkspaceIllustration({ kind = "branches" }) {
  if (kind === "workstation") {
    return (
      <svg className="workspace-illustration-svg" viewBox="0 0 320 190" role="img" aria-label="Isometric staff workstation with an access badge">
        <defs>
          <linearGradient id="desk-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e0e7ff" />
            <stop offset="1" stopColor="#a5b4fc" />
          </linearGradient>
          <linearGradient id="desk-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6366f1" />
            <stop offset="1" stopColor="#3730a3" />
          </linearGradient>
        </defs>
        <ellipse cx="157" cy="164" rx="126" ry="15" fill="#3730a3" opacity=".12" />
        <path d="m45 119 111-56 120 58-112 57L45 119Z" fill="url(#desk-top)" />
        <path d="M45 119v25l119 60v-26L45 119Z" fill="#818cf8" />
        <path d="m164 178 112-57v25l-112 58v-26Z" fill="url(#desk-front)" />
        <path d="m105 83 52-26 56 28-53 27-55-29Z" fill="#312e81" />
        <path d="m113 83 44-22 44 23-45 23-43-24Z" fill="#0f172a" />
        <path d="M116 81v30l40 21V103l-40-22Z" fill="#4338ca" />
        <path d="m156 103 45-23v29l-45 23v-29Z" fill="#312e81" />
        <rect x="127" y="69" width="57" height="31" rx="4" transform="skewY(27)" fill="#ecfdf5" />
        <rect x="134" y="88" width="43" height="3" rx="1.5" fill="#10b981" transform="skewY(27)" />
        <circle cx="158" cy="151" r="13" fill="#fff" stroke="#818cf8" strokeWidth="3" />
        <path d="M154 151h8m-4-4v8" stroke="#4f46e5" strokeWidth="2" strokeLinecap="round" />
        <g transform="rotate(10 236 77)">
          <rect x="220" y="39" width="34" height="52" rx="6" fill="#fff" stroke="#c7d2fe" strokeWidth="2" />
          <circle cx="237" cy="56" r="7" fill="#c7d2fe" />
          <path d="M226 76c2-9 20-9 22 0" fill="#818cf8" />
          <path d="M226 84h22" stroke="#a5b4fc" strokeWidth="2" strokeLinecap="round" />
        </g>
        <path d="M231 39c0-14 17-17 19-1" fill="none" stroke="#64748b" strokeWidth="2" />
        <circle cx="261" cy="42" r="13" fill="#d1fae5" />
        <path d="m255 42 4 4 8-9" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <svg className="workspace-illustration-svg" viewBox="0 0 320 190" role="img" aria-label="Isometric multi-branch service counter configuration">
      <defs>
        <linearGradient id="branch-floor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d1fae5" />
          <stop offset="1" stopColor="#a7f3d0" />
        </linearGradient>
        <linearGradient id="branch-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#10b981" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <ellipse cx="160" cy="163" rx="132" ry="16" fill="#047857" opacity=".13" />
      <path d="m26 111 131-67 138 69-131 67L26 111Z" fill="url(#branch-floor)" />
      <path d="M26 111v22l138 69v-22L26 111Z" fill="#6ee7b7" />
      <path d="m164 180 131-67v22l-131 67v-22Z" fill="#34d399" />
      <g>
        <path d="m62 91 37-19 39 20-38 20-38-21Z" fill="#fff" />
        <path d="M62 91v35l38 19v-33L62 91Z" fill="#6ee7b7" />
        <path d="m100 112 38-20v34l-38 19v-33Z" fill="#10b981" />
        <rect x="77" y="88" width="16" height="14" rx="2" transform="skewY(27)" fill="#4f46e5" />
        <path d="M82 106h11" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g>
        <path d="m132 61 39-20 41 21-40 21-40-22Z" fill="#fff" />
        <path d="M132 61v37l40 20V81l-40-20Z" fill="#a5b4fc" />
        <path d="m172 81 40-20v37l-40 20V81Z" fill="#6366f1" />
        <rect x="148" y="55" width="17" height="14" rx="2" transform="skewY(27)" fill="#312e81" />
        <path d="M151 79h14" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g>
        <path d="m200 93 37-19 40 20-39 20-38-21Z" fill="#fff" />
        <path d="M200 93v34l38 20v-33l-38-21Z" fill="#6ee7b7" />
        <path d="m238 114 39-20v33l-39 20v-33Z" fill="url(#branch-side)" />
        <rect x="216" y="88" width="16" height="14" rx="2" transform="skewY(27)" fill="#4338ca" />
        <path d="M219 109h13" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </g>
      <path d="M101 128 160 99l79 39" fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="4 5" />
      <circle cx="160" cy="99" r="7" fill="#fbbf24" stroke="#fff" strokeWidth="3" />
      <circle cx="279" cy="48" r="15" fill="#fff" />
      <path d="M272 48h14m-7-7v14" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
