import { FLOWERS } from '../game/data';

const svg = (box: string, body: string, cls = ''): string =>
  `<svg viewBox="${box}" class="${cls}" aria-hidden="true" focusable="false">${body}</svg>`;

const ring = (n: number, cy: number, draw: (a: number) => string): string =>
  Array.from({ length: n }, (_, i) => `<g transform="rotate(${(360 / n) * i} 32 ${cy})">${draw(i)}</g>`).join('');

/** Bloom drawn around (32,24) for each of the ten flowers. */
function bloom(i: number): string {
  const c = FLOWERS[i].color;
  const petals = (n: number, rx: number, ry: number) =>
    ring(n, 24, () => `<ellipse cx="32" cy="${24 - ry}" rx="${rx}" ry="${ry}" fill="${c}" stroke="#0003"/>`);
  const core = (fill: string, r = 4) => `<circle cx="32" cy="24" r="${r}" fill="${fill}"/>`;
  switch (i) {
    case 0: return petals(4, 6, 9) + core('#d9ffe9', 3);
    case 1: return petals(12, 3, 9) + core('#f29111', 6);
    case 2: return petals(3, 9, 8) + core('#eaf5ff', 3);
    case 3: return petals(5, 9, 9) + core('#2b1620', 5);
    case 4: return [0, 1, 2, 3].map((k) =>
      `<path d="M32 ${12 + k * 7}q-14-6-16 4q10 3 16-2q6 5 16 2q-2-10-16-4z" fill="${c}"/>`).join('');
    case 5: return petals(10, 6, 9) + petals(6, 4, 6) + core('#c65d00');
    case 6: return [[24, 27, 9], [40, 27, 9], [32, 19, 11], [32, 30, 8]].map(([x, y, r]) =>
      `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#7a4e12"/>`).join('');
    case 7: return [[32, 8], [27, 15], [37, 15], [31, 22], [39, 26], [25, 26], [32, 31]].map(([x, y]) =>
      `<circle cx="${x}" cy="${y}" r="5" fill="${c}"/>`).join('');
    case 8: return petals(5, 5, 11) + `<path d="M32 24q-10 6 0 14q10-8 0-14z" fill="#7b2e9e"/>` + core('#ffe1ff', 3);
    default: return petals(8, 5, 12) + petals(5, 4, 8) + core('#fff', 4);
  }
}

const stem = `<path d="M32 58V28" stroke="#3fae6b" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M32 46q-14 2-16-10q13-1 16 10zM32 40q14 2 16-10q-13-1-16 10z" fill="#4cc47d"/>`;

export const flowerIcon = (i: number): string => svg('0 0 64 64', stem + bloom(i), 'flower');

/** stage: 0 seed, 1 sprout, 2 bud, 3 bloom */
export function bedArt(flower: number | null, stage: number, watered: boolean, weed: boolean): string {
  const top = watered ? '#5a3a2a' : '#8a6448';
  const block = `<ellipse cx="60" cy="92" rx="52" ry="7" fill="#0004"/>
<path d="M8 66L20 46H100L112 66Z" fill="${top}"/>
<path d="M8 66H112V84Q112 90 106 90H14Q8 90 8 84Z" fill="#a9713f"/>
<path d="M8 66H112M8 78H112" stroke="#7b4f2a" stroke-width="2"/>
<path d="M26 54H94M20 60H100" stroke="#0003" stroke-width="2"/>`;
  let grown = '';
  if (flower !== null) {
    if (stage === 0) grown = '<ellipse cx="60" cy="58" rx="6" ry="4" fill="#d8b27a"/>';
    else if (stage === 1) grown = '<path d="M60 60V46M60 50q-10 0-11-9q9-1 11 9zM60 48q10 0 11-9q-9-1-11 9z" stroke="#4cc47d" stroke-width="3" fill="#4cc47d"/>';
    else if (stage === 2) grown = `<g transform="translate(28 2)">${stem}<circle cx="32" cy="26" r="8" fill="${FLOWERS[flower].color}"/></g>`;
    else grown = `<g transform="translate(28 2)"><g class="sway">${stem}${bloom(flower)}</g></g>`;
  }
  const weeds = weed
    ? '<path d="M24 66l-6-22 10 14 2-20 5 22 9-14-5 20zM84 66l-4-18 8 11 4-19 3 21 10-12-7 17z" fill="#9bbf2f" stroke="#4d6212"/>'
    : '';
  return svg('0 0 120 100', block + grown + weeds, 'bed-art');
}

export function customerArt(seed: number): string {
  const shirt = ['#ff8a80', '#80b3ff', '#ffd166', '#b794f6', '#6ee7b7'][seed % 5];
  const hair = ['#3b2416', '#b5651d', '#222', '#e0c068'][seed % 4];
  return svg('0 0 40 60', `<ellipse cx="20" cy="56" rx="14" ry="3" fill="#0004"/>
<path d="M8 55V36q0-10 12-10t12 10v19z" fill="${shirt}"/>
<circle cx="20" cy="17" r="11" fill="#f2c29b"/>
<path d="M9 17q0-13 11-13t11 13q-6-7-11-6t-11 6z" fill="${hair}"/>
<circle cx="16" cy="18" r="1.5" fill="#222"/><circle cx="24" cy="18" r="1.5" fill="#222"/>`, 'person');
}

export function stallArt(awning: number): string {
  const c = ['#ff6f91', '#ffa53b', '#35c4a5', '#8d7bff'][awning];
  const stripes = Array.from({ length: 8 }, (_, i) =>
    `<path d="M${20 + i * 35} 10h35l4 34q-19.500 14-39 0z" fill="${i % 2 ? '#fff4e6' : c}"/>`).join('');
  return svg('0 0 320 120', `<path d="M32 40h8v80h-8zM280 40h8v80h-8z" fill="#7b4f2a"/>${stripes}
<path d="M20 92L34 76H286L300 92Z" fill="#c98f55"/><path d="M20 92H300V118H20Z" fill="#a9713f"/>
<path d="M20 104H300" stroke="#7b4f2a" stroke-width="2"/>`, 'stall-art');
}

export function decorArt(owned: { pots: number; lantern: number; gnome: number; fountain: number }): string {
  const items: string[] = [];
  if (owned.pots) items.push(svg('0 0 40 40', '<path d="M8 20h24l-4 18H12z" fill="#c8693c"/><circle cx="14" cy="15" r="6" fill="#ff8fb1"/><circle cx="26" cy="14" r="7" fill="#ffd166"/>'));
  if (owned.lantern) items.push(svg('0 0 40 40', '<path d="M20 2v8" stroke="#888" stroke-width="3"/><rect x="11" y="10" width="18" height="24" rx="6" fill="#ffcf5c" stroke="#7b4f2a" stroke-width="3"/>'));
  if (owned.gnome) items.push(svg('0 0 40 40', '<path d="M20 2l11 18H9z" fill="#e5484d"/><circle cx="20" cy="23" r="7" fill="#f2c29b"/><path d="M11 24q9 18 18 0l3 15H8z" fill="#f4f4f4"/>'));
  if (owned.fountain) items.push(svg('0 0 40 40', '<ellipse cx="20" cy="33" rx="17" ry="6" fill="#8aa0b8"/><path d="M18 14h4v18h-4z" fill="#8aa0b8"/><path d="M20 14q-12-10-13 10M20 14q12-10 13 10" stroke="#8fe3ff" stroke-width="3" fill="none"/>'));
  return items.join('');
}
