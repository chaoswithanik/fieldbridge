const cropRows = [
  { x: 20, y: 173, scale: 0.58, spacing: 22, count: 9 },
  { x: -4, y: 200, scale: 0.76, spacing: 28, count: 7 },
  { x: -14, y: 230, scale: 0.95, spacing: 35, count: 6 },
  { x: 7, y: 290, scale: 1.28, spacing: 44, count: 4 },
];

function Crops() {
  return cropRows.map(({ x, y, scale, spacing, count }) => (
    <g key={y}>
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(${x + i * spacing} ${y - i * 1.8}) scale(${scale})`}>
          <g className="about-stalk" style={{ animationDelay: `${-i * 0.31}s` }}>
            <use href="#about-rice" />
          </g>
        </g>
      ))}
    </g>
  ));
}

function MarketStall() {
  return (
    <g transform="translate(489 115)">
      <ellipse cx="85" cy="124" rx="86" ry="8" fill="#52664b" opacity=".28" />
      <path d="M15 39h128v78H15z" fill="#654930" />
      <path d="M24 42h110v55H24z" fill="#394a38" />
      <path d="M9 118V39m138 79V39" stroke="#67462b" strokeWidth="7" />
      <path d="M-3 43 13 8h117l27 35Z" fill="#dd8662" />
      <path d="m22 8-9 35h22l6-35Zm36 0-2 35h22l-1-35Zm36 0 6 35h22L113 8Z" fill="#fae4b5" />
      <path d="M-3 43h160v7q-10 11-20 0-10 11-20 0-10 11-20 0-10 11-20 0-10 11-20 0-10 11-20 0-10 11-20 0-10 11-20 0Z" fill="#b66243" />
      <path d="M8 5h126" stroke="#7c4e38" strokeWidth="5" strokeLinecap="round" />
      <g fill="#eb855b"><circle cx="28" cy="79" r="8" /><circle cx="40" cy="75" r="9" /><circle cx="52" cy="79" r="8" /></g>
      <g fill="#b5c36c"><ellipse cx="82" cy="76" rx="9" ry="7" /><ellipse cx="96" cy="74" rx="9" ry="8" /><ellipse cx="110" cy="76" rx="10" ry="7" /></g>
      <path d="M7 80h140v35H7z" fill="#b68449" />
      <path d="M6 81h142m-137 15h132m-132 13h132" stroke="#835d38" strokeWidth="3" />
      <path d="M16 83v31m64-31v31m57-31v31" stroke="#deaf6a" strokeWidth="5" />
    </g>
  );
}

function Bridge() {
  return (
    <g strokeLinejoin="round">
      <path d="M170 234Q321 169 478 234l-2 38h-34q-38-62-117-58-81-2-116 59h-36Z" fill="#a26730" />
      <path d="M170 239q150-62 308 0v23h-33q-40-56-121-53-76 0-116 55h-38Z" fill="#e6af52" />
      <path d="M205 265q39-62 118-60 87-3 126 59" fill="none" stroke="#f6ca78" strokeWidth="6" />
      <g stroke="#a46b32" strokeWidth="5" strokeLinecap="round">
        <path d="M178 227v-24m32 12v-24m36 12v-24m38 19v-24m39 22v-24m39 26v-24m38 30v-24m35 35v-24m33 36v-24" />
        <path d="M174 204Q321 140 472 204" fill="none" stroke="#f3bd5f" />
      </g>
      <path d="M166 234Q323 168 482 234" fill="none" stroke="#ffe0a0" strokeWidth="8" strokeLinecap="round" />
    </g>
  );
}

export default function FieldIllustration() {
  return (
    <figure className="about-landscape">
      <svg viewBox="0 0 680 320" role="img" aria-labelledby="about-landscape-title">
        <title id="about-landscape-title">ফসলের মাঠ থেকে সবজির গাড়ি খালের ওপর সোনালি সেতু পেরিয়ে হাটে যাচ্ছে</title>
        <defs>
          <linearGradient id="about-sky" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor="#b9d9cc" /><stop offset="1" stopColor="#ffebbf" />
          </linearGradient>
          <linearGradient id="about-water" x2="0" y2="1">
            <stop stopColor="#94c9b5" /><stop offset="1" stopColor="#488a86" />
          </linearGradient>
          <g id="about-rice">
            <path d="M0 0q-1-17 8-28M0 0q-11-8-14-19Q-3-15 0-4m1 2q2-15 13-18Q11-8 1-2" fill="#32653d" stroke="#32653d" strokeWidth="1.6" />
            <path d="M6-23q0-10 7-11 8 2 6 11-3-5-7-6-3 5-6 6" fill="#eebd5e" />
          </g>
        </defs>
        <rect width="680" height="179" fill="url(#about-sky)" />
        <circle cx="406" cy="66" r="29" fill="#ffdf97" />
        <path d="M0 115q49-27 92-10t83 4q61-35 112-10t95 5q56-26 103-7t100-1q63-25 95-12v69H0Z" fill="#91b395" />
        <path d="M0 134q89-40 165-13t145-2q71-22 141 2t129-7q64-26 100-11v61H0Z" fill="#74997c" />
        <g fill="none" stroke="#527965" strokeWidth="2" strokeLinecap="round">
          <path d="M219 62q5-2 10 3 3-6 9-6m10-9q4-1 7 2 3-4 7-4" />
        </g>

        <rect y="135" width="680" height="185" fill="#9db166" />
        <path d="M358 135q-57 18-27 38 31 22 13 36-28 21-100 47-56 22-64 64h269q-57-31-35-56 26-37 10-56-12-16-50-30-50-20-2-43Z" fill="url(#about-water)" />
        <g fill="none" stroke="#c4e0c6" strokeWidth="2" strokeLinecap="round" opacity=".77">
          <path d="M285 270h32m9 0h9m-86 21h32m76-7h23m-62 22h42m18-55h12m-49-83h10" />
        </g>
        <path d="M0 153q112 0 260-16-141 29-260 27Zm0 41q114-22 239-31-132 21-239 45Zm0 49q102-36 219-53-99 23-219 69Zm0 73q112-56 186-74-86 36-141 78H0Z" fill="#64864e" />
        <path d="M121 246q26-18 59-21l6 12q-38 12-55 25Zm351-27q29 8 47 5 67-9 161 14v25q-87-28-146-21-42 6-67-8Z" fill="#cdb784" />
        <Crops />
        <MarketStall />
        <Bridge />
        <g className="about-produce-cart">
          <path d="M-16-16h36l7-6" fill="none" stroke="#53452e" strokeWidth="3" strokeLinecap="round" />
          <g fill="#ed8555"><circle cx="-10" cy="-22" r="5" /><circle cx="-2" cy="-24" r="6" /><circle cx="7" cy="-22" r="5" /></g>
          <path d="M7-21q-1-11 5-12l1 9q5-9 10-7-3 8-11 12Z" fill="#437446" />
          <path d="M-19-20h39l-3 12h-33Z" fill="#d1984f" stroke="#765334" strokeWidth="2" />
          <path d="M-15-15h31" stroke="#f2c582" strokeWidth="2" />
          <g fill="#354b3f" stroke="#f0c988" strokeWidth="1.5"><circle cx="-10" cy="-4" r="4" /><circle cx="13" cy="-4" r="4" /></g>
        </g>
      </svg>
      <figcaption><span>ফসলের মাঠ</span><span className="about-crossing" aria-hidden="true" /><span>স্থানীয় হাট</span></figcaption>
    </figure>
  );
}
