import { DAY_SECONDS } from '../game/data';
import * as R from '../game/rules';
import type { State } from '../game/state';
import { BEDS, FOUNTAIN, POND, SHED, SPOTS, STALL, TREES, WORLD, type Helper, type Point, type Rect, type Target } from '../game/world';
import { customerLook, flower, GARDENER, HELPER, HELPER_COLORS, person, sprite, type Facing } from './art';

type Ctx = CanvasRenderingContext2D;

export interface Walker { x: number; age: number; flower: number; text: string; look: number }

export interface Scene {
  player: Point;
  facing: Facing;
  moving: boolean;
  time: number;
  target: Target | null;
  helper: Helper;
  walkers: Walker[];
  slots: Map<number, number>;
}

export const WALK_SECONDS = 4;
/** Customers walk in to the stall, pause, then leave. */
export const walkerX = (age: number): number =>
  age < 1.5 ? 80 + (age / 1.5) * 120 : age < 2.5 ? 200 : 200 + ((age - 2.5) / 1.5) * 120;

const TINTS: [number, number[]][] = [[0, [255, 150, 60, 0]], [0.5, [255, 150, 60, 0]], [0.75, [255, 110, 50, 0.24]], [1, [30, 26, 84, 0.5]]];

/** Colour laid over the world: clear until midday, then sunset, then dusk. `t` is the share of the day used. */
export function skyTint(t: number): number[] {
  const at = Math.min(1, Math.max(0, t));
  const next = TINTS.findIndex(([stop]) => stop >= at);
  if (next <= 0) return TINTS[0][1];
  const [from, a] = TINTS[next - 1];
  const [to, b] = TINTS[next];
  const mix = (at - from) / (to - from);
  return a.map((v, i) => v + (b[i] - v) * mix);
}

const box = (ctx: Ctx, color: string, x: number, y: number, w: number, h: number): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
};

function ground(ctx: Ctx): void {
  box(ctx, '#5fae4a', -200, -200, WORLD.w + 400, WORLD.h + 400);
  // Fixed speckle pattern for grass texture.
  for (let i = 0; i < 520; i++) {
    const x = (i * 73) % WORLD.w;
    const y = (i * 151) % WORLD.h;
    box(ctx, i % 3 ? '#4f9a3f' : '#79c45c', x, y, 2, 1);
  }
  box(ctx, '#d9b77a', 116, 68, 168, 14);
  // Vertical paths run through the gaps between plot columns.
  for (const x of [170, 218]) box(ctx, '#d9b77a', x, 68, 12, 176);
  box(ctx, '#b9a894', -200, 270, WORLD.w + 400, 26);
  for (let x = 0; x < WORLD.w; x += 16) box(ctx, '#a3917d', x, 282, 8, 2);
  for (let x = 4; x < WORLD.w; x += 12) {
    box(ctx, '#e9d7b5', x, 6, 4, 10);
    box(ctx, '#c9b08a', x - 4, 9, 12, 2);
  }
}

function scenery(ctx: Ctx, time: number): void {
  const { x, y, w, h } = POND;
  box(ctx, '#8d99b5', x + 4, y - 2, w - 8, h + 4);
  box(ctx, '#8d99b5', x - 2, y + 4, w + 4, h - 8);
  box(ctx, '#4bb4e6', x + 4, y, w - 8, h);
  box(ctx, '#4bb4e6', x, y + 4, w, h - 8);
  const ripple = Math.floor(time * 2) % 4;
  box(ctx, '#bfeeff', x + 10 + ripple, y + 10, 8, 1);
  box(ctx, '#bfeeff', x + 32 - ripple, y + 27, 10, 1);
  for (let i = 0; i < 40; i++) {
    const fx = (i * 97) % WORLD.w;
    if (fx < 100 || fx > 300) box(ctx, ['#fff1dc', '#ff8fb1', '#ffd95c'][i % 3], fx, 24 + ((i * 61) % 230), 2, 2);
  }
}

function trees(ctx: Ctx, behind: boolean, playerY: number): void {
  for (const t of TREES) {
    // Trees lower than the gardener are drawn after them.
    if ((t.y + t.h <= playerY) !== behind) continue;
    box(ctx, '#0003', t.x - 6, t.y + 6, 20, 3);
    box(ctx, '#7b4f2a', t.x + 1, t.y - 6, 6, 14);
    box(ctx, '#2f7d3c', t.x - 8, t.y - 20, 24, 16);
    box(ctx, '#2f7d3c', t.x - 4, t.y - 26, 16, 26);
    box(ctx, '#46a050', t.x - 3, t.y - 23, 9, 7);
  }
}

function shed(ctx: Ctx): void {
  const { x, y, w, h } = SHED;
  box(ctx, '#3a2233', x - 1, y - 9, w + 2, h + 10);
  box(ctx, '#b8714a', x, y + 8, w, h - 8);
  box(ctx, '#d0484f', x, y - 8, w, 16);
  for (let i = 0; i < 4; i++) box(ctx, '#a83442', x, y - 5 + i * 4, w, 1);
  box(ctx, '#5b3424', x + 18, y + 15, 12, h - 15);
  box(ctx, '#f2c14e', x + 27, y + 24, 2, 2);
  box(ctx, '#9fe0ff', x + 5, y + 14, 8, 8);
  box(ctx, '#9fe0ff', x + 35, y + 14, 8, 8);
}

function bed(ctx: Ctx, r: Rect, wet: boolean): void {
  box(ctx, '#3a2233', r.x - 1, r.y - 1, r.w + 2, r.h + 4);
  box(ctx, '#c98b4f', r.x, r.y, r.w, r.h + 2);
  box(ctx, wet ? '#5b3626' : '#8d613f', r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  for (let i = 4; i < r.h - 3; i += 4) box(ctx, '#0003', r.x + 3, r.y + i, r.w - 6, 1);
}

function beds(ctx: Ctx, s: State, time: number): void {
  BEDS.forEach((r, i) => {
    if (i >= s.beds.length) return;
    const p = s.beds[i];
    bed(ctx, r, !!p?.watered);
    if (!p) return;
    const stage = p.progress >= 1 ? 3 : p.progress >= 0.55 ? 2 : p.progress >= 0.2 ? 1 : 0;
    const sway = stage === 3 ? Math.round(Math.sin(time * 3 + i)) : 0;
    for (const dx of [6, 18]) flower(ctx, p.flower, stage, r.x + dx + sway, r.y + 12);
    if (p.weed) {
      for (const dx of [2, 11, 19]) sprite(ctx, ['g...g', '.g.g.', 'ggggg'], { g: '#c6e04a' }, r.x + dx, r.y + 10);
    }
    if (stage < 3) {
      box(ctx, '#2a1b2e', r.x, r.y + r.h + 4, r.w, 3);
      box(ctx, p.watered ? '#7fe0ff' : '#888', r.x + 1, r.y + r.h + 5, Math.round((r.w - 2) * p.progress), 1);
    }
    if (!p.watered) sprite(ctx, ['..b..', '.bbb.', 'bbbbb', '.bbb.'], { b: '#49b8ff' }, r.x + 10, r.y - 6 + Math.round(Math.sin(time * 5)));
    else if (stage === 3 && Math.floor(time * 3) % 2) sprite(ctx, ['.w.', 'www', '.w.'], { w: '#fff7a8' }, r.x + r.w - 2, r.y - 8);
  });
}

function stall(ctx: Ctx, s: State): void {
  const { x, y, w, h } = STALL;
  box(ctx, '#3a2233', x - 1, y - 1, w + 2, h + 2);
  box(ctx, '#c98b4f', x, y, w, h);
  box(ctx, '#8e5a33', x, y + 11, w, h - 11);
  let slot = 0;
  s.stall.forEach((stock, i) => {
    for (let n = 0; n < R.count(stock) && slot < R.stallSize(s); n++, slot++) {
      flower(ctx, i, 3, x + 6 + (slot % 10) * 7, y + 10 + Math.floor(slot / 10) * 6);
    }
  });
}

function awning(ctx: Ctx, level: number): void {
  const color = ['#e8506e', '#f0923a', '#27a98e', '#7d69e0'][level];
  const { x, y, w } = STALL;
  // Posts sit at the sides so the counter stays visible.
  box(ctx, '#6b4226', x - 3, y - 14, 3, 32);
  box(ctx, '#6b4226', x + w, y - 14, 3, 32);
  for (let i = 0; i < 10; i++) {
    const stripe = i % 2 ? '#fff1dc' : color;
    box(ctx, stripe, x - 4 + i * 8, y - 22, 8, 8);
    box(ctx, stripe, x - 2 + i * 8, y - 14, 4, 2);
  }
}

function decor(ctx: Ctx, s: State, time: number): void {
  if (s.upgrades.pots) {
    for (const x of [146, 254]) {
      box(ctx, '#c8693c', x, 248, 10, 8);
      flower(ctx, x === 146 ? 1 : 3, 3, x + 5, 249);
    }
  }
  if (s.upgrades.lantern) {
    for (const x of [182, 214]) {
      box(ctx, '#3a2233', x + 2, 62, 2, 12);
      box(ctx, '#ffd45e', x, 56, 6, 7);
    }
  }
  if (s.upgrades.gnome) sprite(ctx, ['..r..', '.rrr.', 'rrrrr', '.sss.', 'wwwww', '.www.', '.b.b.'], { r: '#d9363e', s: '#f4c39a', w: '#fff', b: '#3b3f6b' }, 108, 200);
  if (s.upgrades.fountain) {
    const { x, y, w, h } = FOUNTAIN;
    box(ctx, '#8d99b5', x, y + 4, w, h - 4);
    box(ctx, '#5cc8f5', x + 2, y + 6, w - 4, h - 9);
    box(ctx, '#8d99b5', x + 9, y - 6, 4, 14);
    const lift = Math.floor(time * 6) % 2;
    box(ctx, '#bfeeff', x + 5, y - 6 + lift, 3, 3);
    box(ctx, '#bfeeff', x + 14, y - 5 - lift, 3, 3);
  }
}

function bubble(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const left = Math.min(WORLD.w - w - 2, Math.max(2, Math.round(x - w / 2)));
  box(ctx, '#3a2233', left - 1, y - 1, w + 2, h + 2);
  box(ctx, '#fff8ec', left, y, w, h);
  box(ctx, '#fff8ec', x - 1, y + h, 3, 2);
}

function orders(ctx: Ctx, s: State, scene: Scene): void {
  for (const o of s.orders) {
    const at = SPOTS[scene.slots.get(o.id) ?? 0];
    person(ctx, customerLook(o.id), at.x, at.y, 'up', 0);
    const w = o.items.length * 17 + 2;
    const left = Math.min(WORLD.w - w - 2, Math.max(2, Math.round(at.x - w / 2)));
    bubble(ctx, at.x, at.y - 37, w, 19);
    o.items.forEach((item, n) => {
      flower(ctx, item.flower, 3, left + 7 + n * 17, at.y - 24);
      // One pip per flower wanted, green once it is in the basket.
      for (let q = 0; q < item.qty; q++) {
        box(ctx, q < R.count(s.crate[item.flower]) ? '#2fb04f' : '#c9405a', left + 2 + n * 17 + q * 4, at.y - 22, 3, 2);
      }
    });
  }
}

function outline(ctx: Ctx, r: Rect, time: number): void {
  const grow = 3 + (Math.floor(time * 3) % 2);
  const x = r.x - grow;
  const y = r.y - grow;
  const w = r.w + grow * 2;
  const h = r.h + grow * 2;
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    box(ctx, '#fff', Math.min(cx, cx + sx * 5), cy, 5, 1);
    box(ctx, '#fff', cx, Math.min(cy, cy + sy * 5), 1, 5);
  }
}

export function drawScene(ctx: Ctx, s: State, scene: Scene, highlight: Rect | null): void {
  const { player, time } = scene;
  ground(ctx);
  scenery(ctx, time);
  decor(ctx, s, time);
  shed(ctx);
  beds(ctx, s, time);
  stall(ctx, s);

  trees(ctx, true, player.y);
  const frame = scene.moving ? 1 + (Math.floor(time * 7) % 2) : 0;
  const me = () => person(ctx, GARDENER, player.x, player.y, scene.facing, frame);
  // Draw order follows depth: the awning covers the gardener only when they stand behind the stall.
  if (player.y < STALL.y + STALL.h) {
    me();
    awning(ctx, s.upgrades.awning);
  } else {
    awning(ctx, s.upgrades.awning);
    me();
  }

  if (s.upgrades.bot) sprite(ctx, HELPER, HELPER_COLORS, scene.helper.x - 5, scene.helper.y - 11 + Math.round(Math.sin(time * 6)));
  trees(ctx, false, player.y);
  // Tint the world first so customers, bubbles and the highlight stay readable.
  const [r, g, b, alpha] = skyTint(s.phase === 'day' ? 1 - s.timeLeft / DAY_SECONDS : s.phase === 'evening' ? 1 : 0);
  if (alpha > 0) box(ctx, `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${alpha})`, -200, -200, WORLD.w + 400, WORLD.h + 400);
  orders(ctx, s, scene);

  for (const w of scene.walkers) {
    const moving = w.age < 1.5 || w.age > 2.5;
    person(ctx, customerLook(w.look), w.x, 292, moving ? 'right' : 'up', moving ? 1 + (Math.floor(w.age * 7) % 2) : 0);
    if (!moving) {
      ctx.font = '8px "Pixelify Sans", monospace';
      const width = Math.ceil(ctx.measureText(w.text).width) + 16;
      bubble(ctx, w.x, 260, width, 13);
      const left = Math.round(w.x - width / 2);
      flower(ctx, w.flower, 3, left + 6, 272);
      ctx.fillStyle = '#2a1b2e';
      ctx.fillText(w.text, left + 13, 270);
    }
  }

  if (highlight) outline(ctx, highlight, time);

  if (s.weather === 'rain') {
    for (let i = 0; i < 90; i++) {
      box(ctx, '#bfe4ff99', (i * 47 + time * 20) % WORLD.w, (i * 89 + time * 160) % WORLD.h, 1, 4);
    }
  }
}
