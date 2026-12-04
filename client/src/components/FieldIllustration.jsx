const loadingPoint = { x: 247, y: 234 };
const fields = [
  {
    soil: '#839e57', outline: 'M-8 147 187 138 165 172-8 190Z',
    rows: [[18, 158, .52, 6], [6, 178, .66, 6]],
    pickup: [166, 164], bend: [203, 181], slot: -18,
  },
  {
    soil: '#78955e', outline: 'M-8 199 151 180 177 215-8 244Z',
    rows: [[13, 207, .64, 5], [0, 230, .74, 6]],
    pickup: [163, 204], bend: [209, 207], slot: 0,
  },
  {
    soil: '#a2a953', outline: 'M-8 258 171 225 207 276 9 327H-8Z',
    rows: [[9, 273, .82, 6], [1, 306, .95, 6]],
    pickup: [182, 263], bend: [213, 254], slot: 18,
  },
];

function Fields() {
  return fields.map(({ soil, outline, rows, pickup, bend }) => (
    <g key={soil}>
      <path d={outline} fill={soil} stroke="#c7c181" strokeWidth="3" strokeLinejoin="round" />
      <path d={`M${pickup} L${bend} L${loadingPoint.x},${loadingPoint.y}`}
        fill="none" stroke="#ddc794" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
      {rows.map(([x, y, scale, count]) => (
        <g key={y}>
          <path d={`M${x - 15} ${y + 2} l${count * 24} -17`} stroke="#557448" strokeWidth="3" strokeLinecap="round" />
          {Array.from({ length: count }, (_, i) => (
            <g key={i} transform={`translate(${x + i * 24} ${y - i * 3}) scale(${scale})`}>
              <g className="about-stalk" style={{ animationDelay: `${(x + i * 24 + y / 3) / 150 - 4}s` }}>
                <use href="#about-tomato-plant" />
              </g>
            </g>
          ))}
        </g>
      ))}
    </g>
  ));
}

function Birds() {
  return (
    <g className="about-flock" fill="none" stroke="#496b59" strokeWidth="2.2" strokeLinecap="round">
      {[[0, 0, 1], [-28, -10, .8], [-43, 4, .68]].map(([x, y, scale], i) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
          <path className="about-wings" style={{ animationDelay: `${-i * .45}s` }} d="M-10-4Q-4-5 0 1Q4-6 10-7" />
        </g>
      ))}
    </g>
  );
}

function HarvestCart() {
  return (
    <g className="about-produce-cart" style={{ '--parked': `translate(${loadingPoint.x}px, ${loadingPoint.y}px)` }}>
      <path d="M-29-12h55l8-7" fill="none" stroke="#53452e" strokeWidth="3" strokeLinecap="round" />
      <path d="M-30-13h57l-3 6h-50Z" fill="#ab773e" stroke="#674d30" strokeWidth="2" />
      {[-20, 18].map(x => (
        <g key={x} transform={`translate(${x} -4)`}>
          <circle r="4.5" fill="#354b3f" />
          <path className="about-spokes" d="M-3 0h6M0-3v6" stroke="#edcc95" strokeWidth="1.4" />
        </g>
      ))}
      {fields.map(({ pickup, bend, slot }) => (
        <g key={slot} className="about-harvest" style={{
          '--pickup': `translate(${pickup[0] - loadingPoint.x}px, ${pickup[1] - loadingPoint.y}px)`,
          '--bend': `translate(${bend[0] - loadingPoint.x}px, ${bend[1] - loadingPoint.y}px)`,
          '--loaded': `translate(${slot}px, -13px)`,
          '--unloaded': `translate(${slot + 24}px, -40px)`,
        }}>
          <use href="#about-tomato-crate" />
        </g>
      ))}
    </g>
  );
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
        <title id="about-landscape-title">তিনটি ক্ষেতের টমেটো এক গাড়িতে জমা হচ্ছে। গাড়িটি সোনালি সেতু পেরিয়ে ফসল নিয়ে হাটে পৌঁছাচ্ছে।</title>
        <defs>
          <linearGradient id="about-sky" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor="#b9d9cc" /><stop offset="1" stopColor="#ffebbf" />
          </linearGradient>
          <linearGradient id="about-water" x2="0" y2="1">
            <stop stopColor="#94c9b5" /><stop offset="1" stopColor="#488a86" />
          </linearGradient>
          <g id="about-tomato-plant">
            <path d="M0 0q1-15-2-24" fill="none" stroke="#3e6242" strokeWidth="2.8" />
            <path d="M0-5q-12 0-15-12Q-3-18 0-5Zm0-7q0-12 13-14-1 11-13 14Zm-1-6q-10 0-12-10 10 1 12 10Z" fill="#326641" />
            <circle cx="-6" cy="-13" r="4.1" fill="#d96c45" /><circle cx="4" cy="-9" r="4.5" fill="#ed8750" />
          </g>
          <g id="about-tomato-crate">
            <g fill="#d86640" stroke="#a74c31" strokeWidth=".8">
              <circle cx="-5" cy="-9" r="4" /><circle cx="1" cy="-12" r="4" /><circle cx="6" cy="-9" r="4" />
            </g>
            <path d="M-9-9H9L7 0H-7Z" fill="#edbf76" stroke="#704e32" strokeWidth="1.6" />
            <path d="M-6-5H6" stroke="#a57843" strokeWidth="1.5" />
          </g>
        </defs>
        <rect width="680" height="179" fill="url(#about-sky)" />
        <circle cx="406" cy="66" r="29" fill="#ffdf97" />
        <path d="M0 115q49-27 92-10t83 4q61-35 112-10t95 5q56-26 103-7t100-1q63-25 95-12v69H0Z" fill="#91b395" />
        <path d="M0 134q89-40 165-13t145-2q71-22 141 2t129-7q64-26 100-11v61H0Z" fill="#74997c" />
        <Birds />

        <rect y="135" width="680" height="185" fill="#9db166" />
        <path d="M358 135q-39 19-18 38 25 23-2 48-29 24-48 47-17 18-42 52h201q-57-31-35-56 26-37 10-56-12-16-50-30-50-20-2-43Z" fill="url(#about-water)" />
        <g fill="none" stroke="#c4e0c6" strokeWidth="2" strokeLinecap="round" opacity=".77">
          <path d="M302 270h28m8 0h8m-64 21h26m38-7h23m-60 22h42m18-55h12m-39-83h10" />
        </g>
        <path d="M231 229q19-5 39 0v12h-42Zm241-10q29 8 47 5 67-9 161 14v25q-87-28-146-21-42 6-67-8Z" fill="#d5bf8d" />
        <Fields />
        <MarketStall />
        <g transform="translate(136 23) scale(.70 .90)"><Bridge /></g>
        <HarvestCart />
      </svg>
      <figcaption><span>তিন ক্ষেতের ফসল</span><span className="about-crossing" aria-hidden="true" /><span>এক ক্রেতার অর্ডার</span></figcaption>
    </figure>
  );
}
