import { DAY_SECONDS, FLOWERS, TILE, type DeviceType } from '../game/data';
import * as R from '../game/rules';
import { GRASS_FLOWER, parsePlotKey, type DecorId, type State } from '../game/state';
import { decorAt, helperWorkTime, HOUSE, POND, SHED, SPOTS, STALL, TREES, WORLD, type Helper, type Point, type Rect, type Target, type TilePos } from '../game/world';
import { customerLook, flower, GARDENER, HELPER_COLORS, HELPER_IDLE, HELPER_STEP, person, sprite, type Facing, type Look } from './art';

type Ctx = CanvasRenderingContext2D;

export interface Walker { x: number; age: number; flower: number; text: string; look: number }

export interface Passerby {
  x: number;
  dir: 1 | -1;
  speed: number;
  look: number;
  state: 'walk' | 'look' | 'leave';
  lookFor: number;
  checkAt: number;
  note: string;
}

export interface Car {
  x: number;
  dir: 1 | -1;
  speed: number;
  color: string;
}

export interface Scene {
  player: Point;
  facing: Facing;
  moving: boolean;
  time: number;
  target: Target | null;
  helper: Helper;
  walkers: Walker[];
  passers: Passerby[];
  car: Car | null;
  slots: Map<number, number>;
  /** Walk-in animation state for special order customers walking from left/right edge. */
  orderWalk: Map<number, { x: number; dir: 1 | -1 }>;
  /** Structure or decoration being placed or moved: grid position and validity. */
  ghost: { type: DeviceType | DecorId; gx: number; gy: number; ok: boolean } | null;
  /** Tiles the shovel would dig right now. */
  digPreview: TilePos[];
  /** Active digging animation before plots finish forming. */
  digging: { tiles: TilePos[]; elapsed: number; duration: number } | null;
  /** Optional sky overlay during the night-to-day transition. */
  transitionTint: [number, number, number, number] | null;
  holdingCan: boolean;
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
  // Fixed speckle pattern for grass texture (no dirt paths).
  for (let i = 0; i < 560; i++) {
    const x = (i * 73) % WORLD.w;
    const y = (i * 151) % WORLD.h;
    box(ctx, i % 3 ? '#4f9a3f' : '#79c45c', x, y, 2, 1);
  }
  box(ctx, '#b9a894', -200, 282, WORLD.w + 400, 30);
  for (let x = 0; x < WORLD.w; x += 16) box(ctx, '#a3917d', x, 296, 8, 2);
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
  box(ctx, '#bfeeff', x + 8 + ripple, y + 10, 8, 1);
  box(ctx, '#bfeeff', x + 28 - ripple, y + 32, 10, 1);
  for (let i = 0; i < 40; i++) {
    const fx = (i * 97) % WORLD.w;
    if (fx < 80 || fx > 320) box(ctx, ['#fff1dc', '#ff8fb1', '#ffd95c'][i % 3], fx, 24 + ((i * 61) % 230), 2, 2);
  }
}

function trees(ctx: Ctx, behind: boolean, playerY: number): void {
  for (const t of TREES) {
    if ((t.y + t.h <= playerY) !== behind) continue;
    box(ctx, '#0003', t.x - 6, t.y + 6, 20, 3);
    box(ctx, '#7b4f2a', t.x + 1, t.y - 6, 6, 14);
    box(ctx, '#2f7d3c', t.x - 8, t.y - 20, 24, 16);
    box(ctx, '#2f7d3c', t.x - 4, t.y - 26, 16, 26);
    box(ctx, '#46a050', t.x - 3, t.y - 23, 9, 7);
  }
}

function device(ctx: Ctx, type: DeviceType, gx: number, gy: number, time: number): void {
  const x = gx * TILE + TILE / 2;
  const y = gy * TILE + TILE - 1;
  const drop = Math.floor(time * 6) % 3;
  if (type === 'sprinkler') {
    box(ctx, '#3a2233', x - 5, y - 3, 10, 4);
    box(ctx, '#e0566f', x - 4, y - 2, 8, 2);
    box(ctx, '#dfe6f5', x - 1, y - 8, 2, 6);
    for (const side of [-1, 1]) {
      box(ctx, '#bfeeff', x + side * (4 + drop * 2), y - 9 + drop, 2, 2);
      box(ctx, '#bfeeff', x + side * (2 + drop), y - 11 + drop, 1, 2);
    }
  } else if (type === 'well') {
    box(ctx, '#3a2233', x - 8, y - 10, 16, 10);
    box(ctx, '#a9a3b5', x - 7, y - 9, 14, 8);
    box(ctx, '#49b8ff', x - 5, y - 9, 10, 3);
    for (const dx of [-6, 5]) box(ctx, '#7b4f2a', x + dx, y - 19, 2, 10);
    box(ctx, '#d0484f', x - 9, y - 23, 18, 5);
  } else {
    box(ctx, '#3a2233', x - 7, y - 5, 14, 5);
    box(ctx, '#8d99b5', x - 6, y - 4, 12, 3);
    box(ctx, '#3fa37a', x - 3, y - 16, 6, 12);
    box(ctx, '#3fa37a', x + 3, y - 13, 5, 3);
    box(ctx, '#3a2233', x - 7, y - 18, 8, 3);
    box(ctx, '#bfeeff', x + 6, y - 10 + drop, 2, 2);
  }
}

function devices(ctx: Ctx, s: State, time: number): void {
  for (const d of s.devices) {
    if (!d.at) continue;
    device(ctx, d.type, d.at.gx, d.at.gy, time);
  }
}

function drawRadius(ctx: Ctx, s: State, type: DeviceType, gx: number, gy: number): void {
  if (type === 'sprinkler') {
    const r = R.sprinklerRadius(s);
    const r2 = r * r;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r2 && !(dx === 0 && dy === 0)) {
          box(ctx, '#7fe0ff44', (gx + dx) * TILE + 1, (gy + dy) * TILE + 1, TILE - 2, TILE - 2);
          box(ctx, '#7fe0ff99', (gx + dx) * TILE + 1, (gy + dy) * TILE + 1, TILE - 2, 1);
        }
      }
    }
  } else if (type === 'pump') {
    // Pump auto-fills within ~1.5 tiles (24px) around its center.
    const r = 1;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (!(dx === 0 && dy === 0)) {
          box(ctx, '#8dffab33', (gx + dx) * TILE + 1, (gy + dy) * TILE + 1, TILE - 2, TILE - 2);
        }
      }
    }
  } else if (type === 'well') {
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      box(ctx, '#7fe0ff33', (gx + dx) * TILE + 1, (gy + dy) * TILE + 1, TILE - 2, TILE - 2);
    }
  }
}

function groundDrops(ctx: Ctx, s: State, time: number): void {
  const bob = Math.round(Math.sin(time * 4)) > 0 ? -1 : 0;
  for (const d of s.drops) {
    const x = d.gx * TILE + 3;
    const y = d.gy * TILE + 3 + bob;
    box(ctx, '#0003', x + 1, d.gy * TILE + 12, 8, 2);
    if (d.kind === 'shovel') {
      // Pixel shovel lying on grass.
      box(ctx, '#7b4f2a', x + 4, y, 2, 6);
      box(ctx, '#c98b4f', x + 3, y - 1, 4, 2);
      box(ctx, '#3a2233', x + 2, y + 5, 6, 5);
      box(ctx, '#dfe6f5', x + 3, y + 6, 4, 3);
    } else if (d.kind === 'can') {
      // Pixel watering can lying on grass.
      box(ctx, '#3a2233', x + 1, y + 3, 7, 6);
      box(ctx, '#49b8ff', x + 2, y + 4, 5, 4);
      box(ctx, '#9fb3d9', x + 7, y + 3, 2, 2);
      box(ctx, '#9fb3d9', x + 2, y + 1, 4, 2);
      box(ctx, '#bfeeff', x + 8, y + 2, 1, 1);
    } else if (d.kind === 'product') {
      // Wrapped cut-flower bouquet so dropped products look distinct from planted flowers.
      const col = FLOWERS[d.flower ?? 0]?.color ?? '#ff8fb1';
      box(ctx, '#3a2233', x + 2, y + 4, 6, 6);
      box(ctx, '#f2e0c4', x + 3, y + 5, 4, 4); // paper cone wrap
      box(ctx, '#2f9e57', x + 2, y + 2, 6, 3); // leaf collar
      box(ctx, '#3a2233', x + 1, y - 1, 8, 4);
      box(ctx, col, x + 2, y, 6, 3); // bloom color
      box(ctx, '#fff8ec', x + 3, y, 2, 1); // highlight
      box(ctx, '#e8506e', x + 3, y + 6, 4, 1); // ribbon tie
      box(ctx, '#ffd95c', x + 4, y + 6, 2, 1); // knot
      if (d.qty > 1) {
        ctx.font = '7px "Pixelify Sans", monospace';
        ctx.fillStyle = '#fff8ec';
        ctx.fillText(String(d.qty), x + 9, y + 10);
      }
    } else {
      // Pixel seed pack.
      box(ctx, '#3a2233', x, y, 10, 10);
      box(ctx, '#e9d7b5', x + 1, y + 1, 8, 8);
      box(ctx, d.flower === GRASS_FLOWER ? '#46a050' : '#ffd95c', x + 2, y + 2, 6, 3);
      box(ctx, d.flower === GRASS_FLOWER ? '#2f7d3c' : '#e8506e', x + 3, y + 6, 4, 2);
      if (d.qty > 1) {
        ctx.font = '7px "Pixelify Sans", monospace';
        ctx.fillStyle = '#fff8ec';
        ctx.fillText(String(d.qty), x + 9, y + 10);
      }
    }
  }
}

function house(ctx: Ctx): void {
  const { x, y, w, h } = HOUSE;
  box(ctx, '#3a2233', x + 46, y - 20, 9, 14);
  box(ctx, '#a9a3b5', x + 47, y - 19, 7, 13);
  box(ctx, '#3a2233', x - 1, y - 10, w + 2, h + 11);
  box(ctx, '#b8714a', x, y + 10, w, h - 10);
  box(ctx, '#d0484f', x, y - 9, w, 19);
  for (let i = 0; i < 4; i++) box(ctx, '#a83442', x, y - 6 + i * 5, w, 1);
  box(ctx, '#5b3424', x + 25, y + 21, 14, h - 21);
  box(ctx, '#f2c14e', x + 35, y + 31, 2, 2);
  box(ctx, '#9fe0ff', x + 7, y + 18, 11, 10);
  box(ctx, '#9fe0ff', x + 46, y + 18, 11, 10);
  box(ctx, '#c98b4f', x + 23, y + h + 1, 18, 4);
}

function shed(ctx: Ctx): void {
  const { x, y, w, h } = SHED;
  box(ctx, '#3a2233', x - 1, y - 5, w + 2, h + 6);
  box(ctx, '#9e6b43', x, y + 5, w, h - 5);
  box(ctx, '#6b4226', x, y - 4, w, 9);
  for (let i = 0; i < 2; i++) box(ctx, '#4f2f1a', x, y - 1 + i * 3, w, 1);
  box(ctx, '#5b3424', x + 9, y + 9, 10, h - 9);
  box(ctx, '#dfe6f5', x + 16, y + 15, 2, 2);
  box(ctx, '#c98b4f', x + 7, y + h + 1, 14, 3);
}

function plotTile(ctx: Ctx, gx: number, gy: number, wet: boolean): void {
  const x = gx * TILE;
  const y = gy * TILE;
  box(ctx, '#3a2233', x, y, TILE, TILE);
  box(ctx, '#c98b4f', x + 1, y + 1, TILE - 2, TILE - 2);
  box(ctx, wet ? '#5b3626' : '#8d613f', x + 2, y + 2, TILE - 4, TILE - 4);
  for (let i = 5; i < TILE - 3; i += 4) box(ctx, '#0003', x + 3, y + i, TILE - 6, 1);
}

function plots(ctx: Ctx, s: State, time: number): void {
  for (const [key, p] of Object.entries(s.plots)) {
    const { gx, gy } = parsePlotKey(key);
    const x = gx * TILE;
    const y = gy * TILE;
    plotTile(ctx, gx, gy, !!p?.watered);
    if (s.upgrades.soil > 0) {
      for (let n = 0; n < s.upgrades.soil; n++) box(ctx, '#fff7a8', x + 2 + n * 3, y + 1, 2, 1);
    }
    if (!p) continue;
    if (p.flower === GRASS_FLOWER) {
      const tufts = p.progress >= 0.66 ? 4 : p.progress >= 0.33 ? 2 : 1;
      const pts = [[4, 5], [10, 6], [6, 10], [11, 11]];
      for (let i = 0; i < tufts; i++) {
        sprite(ctx, ['.g.', 'ggg'], { g: '#5fae4a' }, x + pts[i][0] - 1, y + pts[i][1] - 1);
      }
      box(ctx, '#2a1b2e', x + 1, y + TILE - 2, TILE - 2, 2);
      box(ctx, p.watered ? '#8dffab' : '#888', x + 1, y + TILE - 2, Math.round((TILE - 2) * p.progress), 1);
      if (!p.watered) sprite(ctx, ['..b..', '.bbb.', 'bbbbb', '.bbb.'], { b: '#49b8ff' }, x + 6, y - 5 + Math.round(Math.sin(time * 5)));
      continue;
    }
    const stage = p.progress >= 1 ? 3 : p.progress >= 0.55 ? 2 : p.progress >= 0.2 ? 1 : 0;
    const sway = stage === 3 ? Math.round(Math.sin(time * 3 + gx + gy)) : 0;
    flower(ctx, p.flower, stage, x + TILE / 2 + sway, y + 12);
    if (p.weed) {
      sprite(ctx, ['g...g', '.g.g.', 'ggggg'], { g: '#c6e04a' }, x + 3, y + 9);
    }
    if (stage < 3) {
      box(ctx, '#2a1b2e', x + 1, y + TILE - 2, TILE - 2, 2);
      box(ctx, p.watered ? '#7fe0ff' : '#888', x + 1, y + TILE - 2, Math.round((TILE - 2) * p.progress), 1);
    }
    if (!p.watered) sprite(ctx, ['..b..', '.bbb.', 'bbbbb', '.bbb.'], { b: '#49b8ff' }, x + 6, y - 5 + Math.round(Math.sin(time * 5)));
    else if (stage === 3 && Math.floor(time * 3) % 2) sprite(ctx, ['.w.', 'www', '.w.'], { w: '#fff7a8' }, x + TILE - 3, y - 4);
  }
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

function awning(ctx: Ctx, s: State): void {
  const color = ['#e8506e', '#f0923a', '#27a98e', '#7d69e0'][s.upgrades.awning];
  const { x, y, w } = STALL;
  box(ctx, '#6b4226', x - 3, y - 14, 3, 32);
  box(ctx, '#6b4226', x + w, y - 14, 3, 32);
  for (let n = 0; n < s.upgrades.shelf; n++) {
    for (const left of [x - 13, x + w + 3]) {
      box(ctx, '#c98b4f', left, y + 14 - n * 7, 10, 2);
      box(ctx, '#ff8fb1', left + 3, y + 11 - n * 7, 3, 3);
    }
  }
  for (let n = 0; n < s.upgrades.ribbon; n++) {
    for (const left of [x - 5, x + w - 2]) {
      box(ctx, '#ffd95c', left, y - 6 + n * 8, 7, 3);
      box(ctx, '#e8506e', left + 2, y - 5 + n * 8, 3, 5);
    }
  }
  for (let i = 0; i < 10; i++) {
    const stripe = i % 2 ? '#fff1dc' : color;
    box(ctx, stripe, x - 4 + i * 8, y - 22, 8, 8);
    box(ctx, stripe, x - 2 + i * 8, y - 14, 4, 2);
  }
}

function drawDecorPiece(ctx: Ctx, id: DecorId, gx: number, gy: number, time: number): void {
  const x = gx * TILE;
  const y = gy * TILE;
  if (id === 'pots') {
    box(ctx, '#c8693c', x + 3, y + 6, 10, 8);
    flower(ctx, 1, 3, x + 8, y + 7);
  } else if (id === 'lantern') {
    box(ctx, '#3a2233', x + 7, y + 6, 2, 10);
    box(ctx, '#ffd45e', x + 5, y, 6, 7);
  } else if (id === 'gnome') {
    sprite(ctx, ['..r..', '.rrr.', 'rrrrr', '.sss.', 'wwwww', '.www.', '.b.b.'], { r: '#d9363e', s: '#f4c39a', w: '#fff', b: '#3b3f6b' }, x + 5, y + 6);
  } else if (id === 'fountain') {
    box(ctx, '#8d99b5', x, y + 4, 16, 10);
    box(ctx, '#5cc8f5', x + 2, y + 6, 12, 5);
    box(ctx, '#8d99b5', x + 6, y - 4, 4, 12);
    const lift = Math.floor(time * 6) % 2;
    box(ctx, '#bfeeff', x + 3, y - 4 + lift, 3, 3);
    box(ctx, '#bfeeff', x + 10, y - 3 - lift, 3, 3);
  }
}

function decor(ctx: Ctx, s: State, time: number): void {
  for (const id of ['pots', 'lantern', 'gnome', 'fountain'] as DecorId[]) {
    if (!s.upgrades[id]) continue;
    const pos = decorAt(s, id);
    drawDecorPiece(ctx, id, pos.gx, pos.gy, time);
  }
}

function bubble(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const left = Math.min(WORLD.w - w - 2, Math.max(2, Math.round(x - w / 2)));
  box(ctx, '#3a2233', left - 1, y - 1, w + 2, h + 2);
  box(ctx, '#fff8ec', left, y, w, h);
  box(ctx, '#fff8ec', x - 1, y + h, 3, 2);
}

function weatherCustomerLook(s: State, n: number): Look {
  const base = customerLook(n);
  if (s.weather === 'rain') return { ...base, umbrella: ['#49b8ff', '#e8506e', '#ffd95c'][n % 3] };
  if (s.weather === 'sun') return { ...base, umbrella: '#fff1dc' };
  if (s.weather === 'cold') return { ...base, coldCoat: true };
  return base;
}

function orders(ctx: Ctx, s: State, scene: Scene): void {
  for (const o of s.orders) {
    const at = SPOTS[scene.slots.get(o.id) ?? 0];
    const walk = scene.orderWalk.get(o.id);
    if (walk) {
      const stepFrame = 1 + (Math.floor(scene.time * 7) % 2);
      person(ctx, weatherCustomerLook(s, o.id), walk.x, at.y, walk.dir === 1 ? 'right' : 'left', stepFrame);
      continue;
    }
    person(ctx, weatherCustomerLook(s, o.id), at.x, at.y, 'up', 0);
    const w = o.items.length * 17 + 2;
    const left = Math.min(WORLD.w - w - 2, Math.max(2, Math.round(at.x - w / 2)));
    bubble(ctx, at.x, at.y - 37, w, 19);
    o.items.forEach((item, n) => {
      flower(ctx, item.flower, 3, left + 7 + n * 17, at.y - 24);
      const have = R.haveForOrder(s, item.flower);
      for (let q = 0; q < item.qty; q++) {
        box(ctx, q < have ? '#2fb04f' : '#c9405a', left + 2 + n * 17 + q * 4, at.y - 22, 3, 2);
      }
    });
  }
}

function outline(ctx: Ctx, r: Rect, time: number): void {
  const grow = 2 + (Math.floor(time * 3) % 2);
  const x = r.x - grow;
  const y = r.y - grow;
  const w = r.w + grow * 2;
  const h = r.h + grow * 2;
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    box(ctx, '#fff', Math.min(cx, cx + sx * 4), cy, 4, 1);
    box(ctx, '#fff', cx, Math.min(cy, cy + sy * 4), 1, 4);
  }
}

function drawDigging(ctx: Ctx, digging: NonNullable<Scene['digging']>, time: number): void {
  const p = Math.min(1, Math.max(0, digging.elapsed / digging.duration));
  const eased = p * (2 - p);
  const size = Math.max(4, Math.round(4 + (TILE - 4) * eased));
  const alpha = 0.2 + 0.8 * p;
  for (const t of digging.tiles) {
    const cx = t.gx * TILE + TILE / 2;
    const cy = t.gy * TILE + TILE / 2;
    const x = Math.round(cx - size / 2);
    const y = Math.round(cy - size / 2);

    ctx.globalAlpha = alpha;
    box(ctx, '#3a2233', x, y, size, size);
    if (size >= 6) box(ctx, '#c98b4f', x + 1, y + 1, size - 2, size - 2);
    if (size >= 8) box(ctx, '#8d613f', x + 2, y + 2, size - 4, size - 4);
    if (size >= 11) {
      for (let i = 5; i < size - 3; i += 4) box(ctx, '#0003', x + 3, y + i, size - 6, 1);
    }
    ctx.globalAlpha = 1;

    // Small flying dirt specks while digging.
    const hop = Math.abs(Math.sin(time * 16 + t.gx + t.gy)) * 4;
    box(ctx, '#8d613f', cx - 3 + ((t.gx * 3 + Math.floor(time * 10)) % 3), cy - 2 - hop, 2, 2);
    box(ctx, '#c98b4f', cx + 2 - ((t.gy * 3 + Math.floor(time * 12)) % 3), cy - 1 - hop * 0.7, 2, 1);

    // Progress bar along the bottom edge of the tile.
    box(ctx, '#2a1b2e', t.gx * TILE + 1, t.gy * TILE + TILE - 2, TILE - 2, 2);
    box(ctx, '#ffd95c', t.gx * TILE + 1, t.gy * TILE + TILE - 2, Math.round((TILE - 2) * p), 1);
  }
}

function drawCar(ctx: Ctx, car: Car, time: number): void {
  const x = Math.round(car.x);
  const y = 294 + (Math.floor(time * 12) % 2 ? 0 : 1);
  // Shadow
  box(ctx, '#0004', x - 14, y + 8, 28, 3);
  // Wheels
  box(ctx, '#221c2a', x - 10, y + 6, 5, 4);
  box(ctx, '#221c2a', x + 5, y + 6, 5, 4);
  box(ctx, '#8d99b5', x - 9, y + 7, 2, 2);
  box(ctx, '#8d99b5', x + 6, y + 7, 2, 2);
  // Car body
  box(ctx, '#3a2233', x - 15, y + 1, 30, 7);
  box(ctx, car.color, x - 14, y + 2, 28, 5);
  // Roof & windshield
  box(ctx, '#3a2233', x - 9, y - 5, 18, 7);
  box(ctx, car.color, x - 8, y - 4, 16, 6);
  box(ctx, '#9fe0ff', x - 6, y - 3, 5, 4);
  box(ctx, '#9fe0ff', x + 1, y - 3, 5, 4);
  // Headlight / taillight
  if (car.dir === 1) {
    box(ctx, '#ffd95c', x + 12, y + 3, 2, 2);
    box(ctx, '#e8506e', x - 14, y + 3, 2, 2);
  } else {
    box(ctx, '#ffd95c', x - 14, y + 3, 2, 2);
    box(ctx, '#e8506e', x + 12, y + 3, 2, 2);
  }
}

export function drawScene(ctx: Ctx, s: State, scene: Scene, highlight: Rect | null): void {
  const { player, time } = scene;
  ground(ctx);
  scenery(ctx, time);
  decor(ctx, s, time);
  house(ctx);
  if (s.shed) shed(ctx);
  plots(ctx, s, time);
  groundDrops(ctx, s, time);

  if (scene.digging) {
    drawDigging(ctx, scene.digging, time);
  } else if (scene.digPreview.length) {
    for (const t of scene.digPreview) {
      box(ctx, '#8dffab44', t.gx * TILE + 1, t.gy * TILE + 1, TILE - 2, TILE - 2);
      box(ctx, '#8dffab', t.gx * TILE, t.gy * TILE, TILE, 1);
      box(ctx, '#8dffab', t.gx * TILE, t.gy * TILE + TILE - 1, TILE, 1);
      box(ctx, '#8dffab', t.gx * TILE, t.gy * TILE, 1, TILE);
      box(ctx, '#8dffab', t.gx * TILE + TILE - 1, t.gy * TILE, 1, TILE);
    }
  }

  devices(ctx, s, time);
  stall(ctx, s);

  trees(ctx, true, player.y);
  const frame = scene.moving ? 1 + (Math.floor(time * 7) % 2) : 0;
  const look: Look = {
    ...GARDENER,
    boots: ['#4a2c1c', '#3fa37a', '#ffb000'][s.upgrades.boots],
    can: scene.holdingCan ? ['#9fb3d9', '#3fa37a', '#49b8ff', '#ffd95c'][s.upgrades.can] : undefined,
    shears: s.upgrades.clip > 0,
    raincoat: s.weather === 'rain' && s.upgrades.raincoat > 0,
  };
  const me = () => person(ctx, look, player.x, player.y, scene.facing, frame);
  if (player.y < STALL.y + STALL.h) {
    me();
    awning(ctx, s);
  } else {
    awning(ctx, s);
    me();
  }

  if (s.upgrades.bot) {
    const h = scene.helper;
    const rows = h.moving && Math.floor(time * 7) % 2 ? HELPER_STEP : HELPER_IDLE;
    box(ctx, '#0003', h.x - 3, h.y - 1, 6, 2);
    sprite(ctx, rows, HELPER_COLORS, h.x - 4, h.y - 10);
    if (h.carrying !== null) {
      // Tiny carried flower above the kid helper on the way to the stall.
      const col = FLOWERS[h.carrying]?.color ?? '#ff8fb1';
      box(ctx, '#3a2233', h.x - 2, h.y - 15, 5, 4);
      box(ctx, col, h.x - 1, h.y - 14, 3, 2);
    } else if (h.work > 0 && h.action) {
      const pct = Math.min(1, h.work / helperWorkTime(s));
      box(ctx, '#2a1b2e', h.x - 5, h.y - 13, 10, 2);
      const barCol = h.action === 'water' ? '#7fe0ff' : h.action === 'plant' ? '#8dffab' : h.action === 'weed' ? '#c6e04a' : '#ffd95c';
      box(ctx, barCol, h.x - 4, h.y - 12, Math.max(1, Math.round(8 * pct)), 1);
    }
  }
  trees(ctx, false, player.y);
  const [r, g, b, alpha] = skyTint(s.phase === 'day' ? 1 - s.timeLeft / DAY_SECONDS : s.phase === 'evening' ? 1 : 0);
  if (alpha > 0) box(ctx, `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${alpha})`, -200, -200, WORLD.w + 400, WORLD.h + 400);
  orders(ctx, s, scene);

  for (const p of scene.passers) {
    const running = p.speed > 40;
    const stepFrame = p.state === 'look' ? 0 : 1 + (Math.floor(time * (running ? 11 : 6)) % 2);
    const facing: Facing = p.state === 'look' ? 'up' : p.dir === 1 ? 'right' : 'left';
    person(ctx, weatherCustomerLook(s, p.look), p.x, 276, facing, stepFrame);
    if (p.state === 'look' && p.note) {
      ctx.font = '7px "Pixelify Sans", monospace';
      const width = Math.ceil(ctx.measureText(p.note).width) + 8;
      bubble(ctx, p.x, 248, width, 11);
      ctx.fillStyle = '#2a1b2e';
      ctx.fillText(p.note, Math.round(p.x - width / 2) + 4, 256);
    }
  }

  for (const w of scene.walkers) {
    const moving = w.age < 1.5 || w.age > 2.5;
    person(ctx, weatherCustomerLook(s, w.look), w.x, 292, moving ? 'right' : 'up', moving ? 1 + (Math.floor(w.age * 7) % 2) : 0);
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

  if (scene.car) drawCar(ctx, scene.car, time);

  const ghost = scene.ghost;
  if (ghost) {
    const isDecor = ghost.type === 'pots' || ghost.type === 'lantern' || ghost.type === 'gnome' || ghost.type === 'fountain';
    if (!isDecor) drawRadius(ctx, s, ghost.type as DeviceType, ghost.gx, ghost.gy);
    ctx.globalAlpha = 0.7;
    if (isDecor) drawDecorPiece(ctx, ghost.type as DecorId, ghost.gx, ghost.gy, time);
    else device(ctx, ghost.type as DeviceType, ghost.gx, ghost.gy, time);
    ctx.globalAlpha = 1;
    box(ctx, ghost.ok ? '#8dffab' : '#ff5f6d', ghost.gx * TILE, ghost.gy * TILE + TILE - 2, TILE, 2);
  }
  if (highlight) outline(ctx, highlight, time);

  if (s.weather === 'rain') {
    for (let i = 0; i < 90; i++) {
      box(ctx, '#bfe4ff99', (i * 47 + time * 20) % WORLD.w, (i * 89 + time * 160) % WORLD.h, 1, 4);
    }
  } else if (s.weather === 'cold') {
    for (let i = 0; i < 65; i++) {
      box(ctx, '#ffffffbb', (i * 67 + Math.sin(time + i) * 6 + WORLD.w) % WORLD.w, (i * 53 + time * 24) % WORLD.h, 2, 2);
    }
  }
  if (scene.transitionTint && scene.transitionTint[3] > 0) {
    const [tr, tg, tb, ta] = scene.transitionTint;
    box(ctx, `rgba(${tr | 0}, ${tg | 0}, ${tb | 0}, ${ta})`, -200, -200, WORLD.w + 400, WORLD.h + 400);
  }
}
