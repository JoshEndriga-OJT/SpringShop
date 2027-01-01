import { FLOWERS } from '../game/data';

/** All art is original pixel data: one character per pixel, '.' is transparent. */
type Palette = Record<string, string>;
type Ctx = CanvasRenderingContext2D;

export function sprite(ctx: Ctx, rows: string[], palette: Palette, x: number, y: number, flip = false): void {
  const left = Math.round(x);
  const top = Math.round(y);
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const color = palette[row[i]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(left + (flip ? row.length - 1 - i : i), top + j, 1, 1);
    }
  });
}

const BODY: Record<'down' | 'up' | 'side', string[]> = {
  down: [
    '...kkkkkk...', '..kttttttk..', 'kttttttttttk', '.kkhhhhhhkk.', '..hssssssh..', '..hsesseSh..', '..sssssssS..',
    '...ssssss...', '..cAAccAAc..', '.sccAAAAccs.', '.s.cAAAAc.s.', '...cAAAAc...', '...pppppp...',
  ],
  up: [
    '...kkkkkk...', '..kttttttk..', 'kttttttttttk', '.kkhhhhhhkk.', '..hhhhhhhh..', '..hhhhhhhh..', '..shhhhhhs..',
    '...ssssss...', '..cAccccAc..', '.sccAccAccs.', '.s.ccAAcc.s.', '...cccccc...', '...pppppp...',
  ],
  side: [
    '...kkkkkk...', '..kttttttk..', '.kttttttttkk', '..khhhhhhk..', '..hhhsssss..', '..hhhsssse..', '..hhssssss..',
    '...ssssss...', '...cccAAc...', '...ccsAAc...', '...ccsAAc...', '...cccAAc...', '...pppppp...',
  ],
};
const LEGS = [
  ['...pp..pp...', '...bb..bb...'],
  ['...pp..bb...', '...bb.......'],
  ['...bb..pp...', '.......bb...'],
];

export type Facing = 'down' | 'up' | 'left' | 'right';

export interface Look { shirt: string; hair: string; hat?: string; boots?: string; pack?: number; can?: string; shears?: boolean; raincoat?: boolean; coldCoat?: boolean; umbrella?: string }

export const GARDENER: Look = { shirt: '#e0566f', hair: '#6b3f22', hat: '#f2c14e' };
export const customerLook = (n: number): Look => ({
  shirt: ['#5b8def', '#9a6ee8', '#2fb589', '#ef8a3c', '#d9569b'][n % 5],
  hair: ['#3b2416', '#c97b2d', '#26222b', '#e7c873'][n % 4],
});

/** `frame` 0 stands still, 1 and 2 step. (x, y) is the point between the feet. */
export function person(ctx: Ctx, look: Look, x: number, y: number, facing: Facing, frame: number): void {
  const view = facing === 'left' || facing === 'right' ? 'side' : facing;
  const palette: Palette = {
    k: look.raincoat ? '#c89a1e' : (look.coldCoat ? '#4b5e8a' : (look.hat ? '#8a5a1f' : look.hair)),
    t: look.raincoat ? '#ffd95c' : (look.coldCoat ? '#6e84b8' : (look.hat ?? look.hair)),
    h: look.raincoat ? '#e5b832' : (look.coldCoat ? '#5a6fa0' : look.hair),
    s: '#f4c39a',
    S: '#d99a72',
    e: '#2a1b2e',
    c: look.raincoat ? '#ffd95c' : (look.coldCoat ? '#6e84b8' : look.shirt),
    A: look.raincoat ? '#ffe88a' : (look.coldCoat ? '#d9566e' : (look.hat ? '#3f6fb5' : '#ffffff55')),
    p: look.raincoat ? '#c89a1e' : '#3b3f6b',
    b: look.boots ?? '#4a2c1c',
  };
  ctx.fillStyle = '#0003';
  ctx.fillRect(Math.round(x) - 5, Math.round(y) - 1, 10, 2);
  sprite(ctx, [...BODY[view], ...LEGS[frame]], palette, x - 6, y - 15, facing === 'left');
  if (look.umbrella) {
    const ux = Math.round(x);
    const uy = Math.round(y) - 19;
    ctx.fillStyle = '#3a2233';
    ctx.fillRect(ux, uy + 2, 1, 8); // handle
    ctx.fillRect(ux - 6, uy - 1, 13, 3); // canopy outline
    ctx.fillRect(ux - 4, uy - 3, 9, 2);
    ctx.fillStyle = look.umbrella;
    ctx.fillRect(ux - 5, uy, 11, 2);
    ctx.fillRect(ux - 3, uy - 2, 7, 2);
    ctx.fillStyle = '#fff8ec88';
    ctx.fillRect(ux - 2, uy - 2, 3, 1);
  }
  gear(ctx, look, Math.round(x), Math.round(y), facing);
}

/** Bought gear shows on the gardener: a backpack, a watering can and shears. */
function gear(ctx: Ctx, look: Look, x: number, y: number, facing: Facing): void {
  const fill = (color: string, left: number, top: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(left, top, w, h);
  };
  const side = facing === 'left' ? -1 : 1;
  if (look.pack && facing !== 'down') {
    const size = 4 + look.pack;
    const left = facing === 'up' ? x - Math.ceil(size / 2) : x - side * 4 - (side > 0 ? size - 2 : 2);
    fill('#3a2233', left - 1, y - 8, size + 2, size + 1);
    fill('#b5793c', left, y - 7, size, size - 1);
  }
  if (look.can) {
    const left = x + side * 5 - (side > 0 ? 0 : 4);
    fill(look.can, left, y - 5, 4, 4);
    fill(look.can, left + (side > 0 ? 4 : -2), y - 5, 2, 1);
    fill('#3a2233', left + 1, y - 6, 2, 1);
  }
  if (look.shears && facing !== 'up') fill('#dfe6f5', x - side * 3, y - 4, 2, 2);
}

/** Small kid employee sprite (shorter and narrower than the adult gardener). */
export const HELPER_IDLE = [
  '..cccc..',
  '.cccccc.',
  '.cchhcc.',
  '..ssss..',
  '..sese..',
  '..aaaa..',
  '.saaaas.',
  '..aaaa..',
  '..pp.p..',
  '..b..b..',
];
export const HELPER_STEP = [
  '..cccc..',
  '.cccccc.',
  '.cchhcc.',
  '..ssss..',
  '..sese..',
  '..aaaa..',
  '.saaaas.',
  '..aaaa..',
  '..p..pp.',
  '..b...b.',
];
export const HELPER_COLORS: Palette = {
  c: '#3fa37a', // green cap
  h: '#6b3f22', // hair
  s: '#f4c39a', // skin
  e: '#2a1b2e', // eyes
  a: '#ffd95c', // apron/shirt
  p: '#3b3f6b', // shorts
  b: '#4a2c1c', // shoes
};

const HEADS: string[][] = [
  ['...ooo...', '...ooo...', 'ooo.w.ooo', 'ooowwwooo', 'ooo.w.ooo', '...ooo...', '...ooo...'],
  ['.o..o..o.', '..ooooo..', '.ooyyyoo.', 'oooyyyooo', '.ooyyyoo.', '..ooooo..', '.o..o..o.'],
  ['...ooo...', '..ooooo..', '...owo...', '.oo.w.oo.', 'ooooooooo', 'ooo...ooo', '.o.....o.'],
  ['..oo.oo..', '.ooooooo.', 'oooodoooo', 'oooddoooo', '.ooodooo.', '.ooooooo.', '..ooooo..'],
  ['....o....', '..oo.oo..', 'ooo.o.ooo', '...ooo...', '.ooo.ooo.', '....o....', '..ooooo..'],
  ['..o.o.o..', '.ooooooo.', 'ooyoooyoo', '.ooyyyoo.', 'ooyoooyoo', '.ooooooo.', '..o.o.o..'],
  ['.........', '..oo.oo..', '.oyooyoo.', 'ooooooooo', 'oyooooyoo', '.ooooooo.', '..dd.dd..'],
  ['....o....', '...oyo...', '...ooo...', '..oyooo..', '..oooyo..', '...oyo...', '....o....'],
  ['...ooo...', '....o....', 'oo.oyo.oo', 'ooooyoooo', '.oo.d.oo.', '...ddd...', '....d....'],
  ['....w....', '.o.owo.o.', '.ooooooo.', 'oowowowoo', 'ooowwwooo', '.ooooooo.', '...ooo...'],
];
const flowerColors = (i: number): Palette => ({ o: FLOWERS[i].color, w: '#ffffff', y: '#ffb000', d: '#6d2d52', g: '#2f9e57', G: '#55c977' });

const STEM = ['....g....', '.GG.g.GG.', '..GGgGG..', '....g....', '....g....'];
const SPROUT = ['.GG...GG.', '..GG.GG..', '....g....', '....g....'];
const BUD = ['...ooo...', '...ooo...', '....g....', '..G.g.G..', '...GgG...', '....g....'];

/** stage: 0 seed, 1 sprout, 2 bud, 3 bloom. (x, y) is the bottom centre. */
export function flower(ctx: Ctx, i: number, stage: number, x: number, y: number): void {
  const colors = flowerColors(i);
  if (stage === 0) sprite(ctx, ['.oo.', 'oooo'], { o: '#e8c88f' }, x - 2, y - 2);
  else if (stage === 1) sprite(ctx, SPROUT, colors, x - 4, y - 4);
  else if (stage === 2) sprite(ctx, BUD, colors, x - 4, y - 6);
  else {
    sprite(ctx, STEM, colors, x - 4, y - 5);
    sprite(ctx, HEADS[i], colors, x - 4, y - 11);
  }
}

const icons = new Map<number, string>();
export function flowerIcon(i: number): string {
  let url = icons.get(i);
  if (!url) {
    const canvas = document.createElement('canvas');
    canvas.width = 11;
    canvas.height = 13;
    flower(canvas.getContext('2d')!, i, 3, 5, 12);
    url = canvas.toDataURL();
    icons.set(i, url);
  }
  return `<img class="flower" src="${url}" alt="">`;
}
