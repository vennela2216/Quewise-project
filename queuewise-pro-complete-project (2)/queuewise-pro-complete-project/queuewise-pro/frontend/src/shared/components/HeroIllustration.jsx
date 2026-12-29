export default function HeroIllustration({ nowServing = "A102" }) {
  return (
    <svg className="lobby-illustration" viewBox="0 0 560 390" role="img" aria-label="Isometric smart lobby with a live digital boarding pass">
      <defs>
        <linearGradient id="lobby-wall" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eef2ff" />
          <stop offset="1" stopColor="#dbeafe" />
        </linearGradient>
        <linearGradient id="lobby-floor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c7d2fe" />
          <stop offset="1" stopColor="#a5b4fc" />
        </linearGradient>
        <linearGradient id="lobby-screen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#312e81" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
        <linearGradient id="lobby-counter" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c7d2fe" />
        </linearGradient>
        <linearGradient id="phone-screen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ecfdf5" />
          <stop offset="1" stopColor="#d1fae5" />
        </linearGradient>
        <filter id="lobby-shadow" x="-30%" y="-30%" width="170%" height="180%">
          <feDropShadow dx="0" dy="10" stdDeviation="9" floodColor="#312e81" floodOpacity=".2" />
        </filter>
      </defs>
      <ellipse cx="288" cy="341" rx="238" ry="29" fill="#4f46e5" opacity=".12" />
      <path d="m49 250 210-105 252 126-218 109L49 250Z" fill="url(#lobby-floor)" opacity=".75" />
      <path d="m104 230 142-72 197 99-148 75-191-102Z" fill="url(#lobby-wall)" filter="url(#lobby-shadow)" />

      <g filter="url(#lobby-shadow)">
        <path d="m151 125 129-65 129 65-130 67-128-67Z" fill="#c7d2fe" />
        <path d="M151 125v66l128 66v-65l-128-67Z" fill="#818cf8" />
        <path d="m279 192 130-67v66l-130 66v-65Z" fill="#6366f1" />
        <path d="m177 128 103-52 103 52-103 52-103-52Z" fill="#1e1b4b" />
        <path d="m191 128 89-45 89 45-89 45-89-45Z" fill="url(#lobby-screen)" />
        <text x="280" y="116" textAnchor="middle" fill="#c7d2fe" fontSize="10" fontWeight="700" fontFamily="Inter, sans-serif">NOW SERVING</text>
        <text x="280" y="143" textAnchor="middle" fill="#fff" fontSize="24" fontWeight="800" fontFamily="Inter, sans-serif">{nowServing}</text>
        <circle cx="356" cy="127" r="4" fill="#6ee7b7" />
        <path d="M356 127h18" stroke="#6ee7b7" strokeWidth="2" strokeLinecap="round" />
      </g>

      <g filter="url(#lobby-shadow)">
        <path d="m100 253 104-53 137 70-105 54-136-71Z" fill="url(#lobby-counter)" />
        <path d="M100 253v44l136 72v-45l-136-71Z" fill="#a5b4fc" />
        <path d="m236 324 105-54v44l-105 55v-45Z" fill="#818cf8" />
        <path d="m177 256 38-20 44 22-39 21-43-23Z" fill="#312e81" />
        <path d="M177 256v27l43 23v-27l-43-23Z" fill="#4f46e5" />
        <path d="m220 279 39-21v27l-39 21v-27Z" fill="#3730a3" />
        <circle cx="298" cy="298" r="7" fill="#6ee7b7" />
      </g>

      <g filter="url(#lobby-shadow)" transform="rotate(-8 426 253)">
        <rect x="382" y="175" width="88" height="157" rx="17" fill="#17172f" />
        <rect x="388" y="184" width="76" height="140" rx="11" fill="url(#phone-screen)" />
        <rect x="411" y="190" width="30" height="4" rx="2" fill="#475569" opacity=".5" />
        <circle cx="426" cy="308" r="5" fill="#64748b" opacity=".35" />
        <rect x="397" y="205" width="58" height="28" rx="7" fill="#fff" />
        <text x="426" y="216" textAnchor="middle" fill="#64748b" fontSize="5.5" fontWeight="700" fontFamily="Inter, sans-serif">DIGITAL BOARDING PASS</text>
        <text x="426" y="228" textAnchor="middle" fill="#312e81" fontSize="10" fontWeight="800" fontFamily="Inter, sans-serif">{nowServing}</text>
        <rect x="405" y="241" width="42" height="42" rx="4" fill="#fff" />
        <path d="M411 247h10v10h-10zm20 0h10v10h-10zm-20 20h10v10h-10zm13-8h4v4h-4zm7 7h3v3h-3zm-4-10h3v3h-3zm-3 15h4v4h-4z" fill="#312e81" />
        <path d="M401 291h50" stroke="#a7f3d0" strokeWidth="3" strokeLinecap="round" />
        <text x="426" y="303" textAnchor="middle" fill="#047857" fontSize="6" fontWeight="700" fontFamily="Inter, sans-serif">ARRIVAL VERIFIED</text>
      </g>

      <path d="M357 176c31-28 68-25 91-4m-99-9c39-39 90-36 121-4" fill="none" stroke="#10b981" strokeWidth="2.5" strokeDasharray="5 6" opacity=".7" />
      <circle cx="375" cy="166" r="5" fill="#6ee7b7" />
      <circle cx="468" cy="163" r="4" fill="#818cf8" />
      <circle cx="84" cy="113" r="18" fill="#fff" opacity=".65" />
      <path d="M77 113h14m-7-7v14" stroke="#10b981" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
