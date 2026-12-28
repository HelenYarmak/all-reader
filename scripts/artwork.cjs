// Original vector masters. Keep rendering out of the application bundle.
const { Resvg } = require('@resvg/resvg-js');
const { mkdirSync, writeFileSync } = require('node:fs');
mkdirSync('assets', { recursive: true });

function png(name, body, w, h, width) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render();
  writeFileSync(`assets/${name}.png`, image.asPng());
}

const mark = `
 <circle cx="59" cy="27" r="10" fill="#ffbf77"/>
 <path fill="#f3f4dc" d="M20 30Q38 30 48 43V76Q36 65 20 65Z"/>
 <path fill="#7ee0c1" d="M52 48Q63 37 80 37V68Q64 68 52 76Z"/>
 <path fill="#299c88" d="M52 62Q64 51 80 51V68Q64 68 52 76Z"/>
 <path fill="none" stroke="#7ee0c1" stroke-width="3" stroke-linecap="round" d="M20 72Q34 72 46 81M54 81Q66 75 80 75"/>`;
png('icon', `<rect width="100" height="100" fill="#102728"/>${mark}`, 100, 100, 1024);
png('foreground', `<g transform="translate(9 9) scale(.82)">${mark}</g>`, 100, 100, 1024);
png('mark', `<g transform="translate(-14 -14)">${mark}</g>`, 72, 72, 144);

const glyphs = {
  library: 'M4 4v16M8 4v16M12 5v15M16 4l4 15',
  vocabulary:
    'M6 4h13a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2ZM2 9v9q0 3 3 3h12M9 14l3.5-7 3.5 7m-5.8-2.5h4.6',
  settings:
    'M3 6h3m5 0h10M3 12h10m5 0h3M3 18h4m5 0h9M11 6a2.5 2.5 0 11-5 0 2.5 2.5 0 115 0ZM18 12a2.5 2.5 0 11-5 0 2.5 2.5 0 115 0ZM12 18a2.5 2.5 0 11-5 0 2.5 2.5 0 115 0Z',
  check: 'M5 12l5 5L20 7',
  moon: 'M20 15A9 9 0 019 3a9 9 0 1011 12Z',
  sun: 'M17 12a5 5 0 11-10 0 5 5 0 1110 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
};
for (const [name, d] of Object.entries(glyphs)) {
  png(
    name,
    `<path d="${d}" stroke="#fff" stroke-width="${name === 'check' ? 2.5 : 1.75}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
    24,
    24,
    96,
  );
}

const stars = [
  [42, 56, 4],
  [178, 23, 3],
  [228, 68, 6],
  [91, 18, 3],
  [211, 112, 3],
  [32, 110, 2],
]
  .map(
    ([x, y, r]) =>
      `<path transform="translate(${x} ${y}) scale(${r})" fill="#d89e59" d="M0 -1.5Q0 0 1.3 0Q0 0 0 1.5Q0 0 -1.3 0Q0 0 0 -1.5Z"/>`,
  )
  .join('');
const tree = (x, y, s, color) =>
  `<path transform="translate(${x} ${y}) scale(${s})" fill="${color}" d="M0 0l-7 19 4-2-8 17 6-2-9 16 13-2v10h2V46l13 2-9-16 6 2-8-17 4 2Z"/>`;
const sky = `<defs><linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
 <stop stop-color="#21494c"/><stop offset="1" stop-color="#5cae98"/></linearGradient>
 <clipPath id="window"><circle cx="130" cy="92" r="79"/></clipPath></defs>
 <g clip-path="url(#window)">
 <rect x="45" width="170" height="170" fill="url(#sky)"/>
 <circle cx="151" cy="50" r="19" fill="#ffc788"/>
 <path fill="#80cbb2" d="M45 95L90 47 127 85 168 63 212 90V155H45Z"/>
 <path fill="#e1edcf" d="M75 63L90 47 105 63 95 59 91 63 86 59Z"/>
 <path fill="#367f77" d="M39 106L81 81 110 96 156 71 209 100V160H39Z"/>
 <path fill="#215758" d="M46 81Q80 82 128 111Q168 87 213 87V172H45Z"/>
 <path fill="#94d5ba" d="M134 106q34 2 12 7l-30 4 25 6-63 2 39-11 24-3Z"/>
 <path stroke="#f8d7a1" stroke-linecap="round" fill="none" d="M110 32h17m-53 8h18m86 17h15"/>
 </g>${stars}`;
const grove =
  tree(58, 63, 1.4, '#286665') +
  tree(43, 89, 0.85, '#418777') +
  tree(200, 68, 1.16, '#255755') +
  tree(214, 84, 0.82, '#438778');
const pages = `
 <path d="M27 109Q82 96 130 133Q173 98 233 109L213 152Q175 141 130 164Q85 142 47 152Z" fill="#153d41" stroke="#65c6ac" stroke-width="3" stroke-linejoin="round"/>
 <path d="M34 106Q94 98 130 130Q180 98 226 106L211 145Q167 140 130 159Q89 140 49 145Z" fill="#85b8a2"/>
 <path fill="#e5e9cf" d="M42 100Q88 95 130 130V156Q91 134 54 138Z"/>
 <path fill="#faf2d9" d="M218 100Q166 95 130 130V156Q169 134 206 138Z"/>
 <path stroke="#91b7a3" stroke-width="1.6" fill="none" stroke-linecap="round" d="M59 111Q91 111 116 130M63 119Q88 119 111 134M67 127Q88 127 100 134M196 111Q172 111 144 130M192 119Q169 119 149 134M189 127Q172 127 160 134"/>
 <path fill="#e78b4b" d="M168 141l-3 23 8-7 6 4 2-23Z"/>`;
png('valley', sky + grove + pages, 260, 184, 1040);
png(
  'cards',
  sky +
    `
 <g transform="rotate(-13 130 114)"><rect x="58" y="61" width="143" height="90" rx="10" fill="#1e5653" stroke="#75c5aa" stroke-width="2"/></g>
 <g transform="rotate(7 130 110)"><rect x="60" y="74" width="144" height="90" rx="11" fill="#f4efd6" stroke="#2c635a" stroke-width="2"/>
 <path fill="#efaa69" d="M166 75v36l10-8 10 8V75Z"/>
 <path stroke="#30675d" fill="none" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" d="M82 130l14-33 14 33m-23-10h18"/>
 <path stroke="#80ab96" stroke-width="4" stroke-linecap="round" d="M126 120h52m-52 10h34"/>
 <path stroke="#e59750" stroke-width="3" fill="none" stroke-linecap="round" d="M80 143q14-5 33-3"/></g>`,
  260,
  184,
  1040,
);
