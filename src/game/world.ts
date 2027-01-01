import { FLOWERS, TILE } from './data';
import * as R from './rules';
import { DEFAULT_DECOR_POS, GRASS_FLOWER, parsePlotKey, plotKey, type DecorId, type State } from './state';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export interface TilePos { gx: number; gy: number }

export const WORLD = { w: 400, h: 320 };
export const GRID_W = Math.floor(WORLD.w / TILE);
export const GRID_H = Math.floor(WORLD.h / TILE);
export const SPAWN: Point = { x: 200, y: 84 };
/** Larger house so the shed reads clearly as a small side structure. */
export const HOUSE: Rect = { x: 96, y: 18, w: 64, h: 42 };
export const SHED: Rect = { x: 248, y: 34, w: 28, h: 22 };
export const STALL: Rect = { x: 164, y: 244, w: 72, h: 18 };
export const FOUNTAIN: Rect = { x: 292, y: 40, w: 22, h: 14 };
/** Up to 3 waiting customers on the left and 3 on the right of the stall. */
export const SPOTS: Point[] = [
  { x: 132, y: 264 }, { x: 112, y: 264 }, { x: 92, y: 264 },
  { x: 268, y: 264 }, { x: 288, y: 264 }, { x: 308, y: 264 },
];

export const DECOR_IDS: readonly DecorId[] = ['pots', 'lantern', 'gnome', 'fountain'];

export const decorAt = (s: State, id: DecorId): TilePos => s.decorPos?.[id] ?? DEFAULT_DECOR_POS[id];

export const decorRect = (s: State, id: DecorId): Rect => {
  const { gx, gy } = decorAt(s, id);
  return tileRect(gx, gy);
};

export const HELPER_HOME: Point = { x: 120, y: 74 };
export const POND: Rect = { x: 320, y: 144, w: 48, h: 48 };
/** Trunk rectangles; the leaves are drawn above them. */
export const TREES: Rect[] = [[30, 52], [72, 112], [24, 170], [62, 232], [328, 56], [368, 100], [336, 232], [376, 204]]
  .map(([x, y]) => ({ x, y, w: 8, h: 8 }));

const REACH = 14;

export const tileRect = (gx: number, gy: number): Rect => ({ x: gx * TILE, y: gy * TILE, w: TILE, h: TILE });
export const tileCenter = (gx: number, gy: number): Point => ({ x: gx * TILE + TILE / 2, y: gy * TILE + TILE / 2 });
export const tileAt = (p: Point): TilePos => ({
  gx: Math.min(GRID_W - 1, Math.max(0, Math.floor(p.x / TILE))),
  gy: Math.min(GRID_H - 1, Math.max(0, Math.floor(p.y / TILE))),
});

export const frontTile = (p: Point, facing: Point): TilePos => tileAt({
  x: p.x + facing.x * TILE,
  y: p.y - 3 + facing.y * TILE,
});

const hits = (p: Point, r: Rect): boolean => p.x + 4 > r.x && p.x - 4 < r.x + r.w && p.y > r.y && p.y - 5 < r.y + r.h;
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const placedDevices = (s: State) =>
  s.devices.flatMap((d) => (d.at ? [{ id: d.id, type: d.type, at: d.at }] : []));

export const deviceRect = (gx: number, gy: number): Rect => tileRect(gx, gy);

function blockedRects(s: State, ignoreDeviceId = -1): Rect[] {
  return [
    { x: HOUSE.x - 2, y: HOUSE.y - 8, w: HOUSE.w + 4, h: HOUSE.h + 16 },
    { x: SHED.x - 2, y: SHED.y - 6, w: SHED.w + 4, h: SHED.h + 14 },
    { x: STALL.x - 6, y: STALL.y - 24, w: STALL.w + 12, h: STALL.h + 24 },
    POND, ...TREES, FOUNTAIN,
    ...SPOTS.map((at) => ({ x: at.x - 10, y: at.y - 14, w: 20, h: 16 })),
    ...placedDevices(s).filter((d) => d.id !== ignoreDeviceId).map((d) => deviceRect(d.at.gx, d.at.gy)),
  ];
}

export function canPlaceDevice(s: State, id: number, gx: number, gy: number): boolean {
  if (gx < 1 || gx >= GRID_W - 1 || gy < 4 || gy >= 15) return false;
  const r = tileRect(gx, gy);
  if (blockedRects(s, id).some((t) => overlap(r, t))) return false;
  const plant = s.plots[plotKey(gx, gy)];
  return !plant;
}

export function canDigTile(s: State, gx: number, gy: number): boolean {
  if (gx < 1 || gx >= GRID_W - 1 || gy < 4 || gy >= 15) return false;
  const key = plotKey(gx, gy);
  if (Object.hasOwn(s.plots, key)) return false;
  if (s.drops.some((d) => d.gx === gx && d.gy === gy)) return false;
  const r = tileRect(gx, gy);
  return !blockedRects(s).some((t) => overlap(r, t));
}

/** Whether a held/pickable item can be dropped on this tile (never on plots, water, or structures). */
export function canDropAt(s: State, gx: number, gy: number): boolean {
  if (gx < 1 || gx >= GRID_W - 1 || gy < 4 || gy >= 16) return false;
  if (Object.hasOwn(s.plots, plotKey(gx, gy))) return false;
  const r = tileRect(gx, gy);
  return !blockedRects(s).some((t) => overlap(r, t));
}

export function digTiles(s: State, p: Point, facing: Point): TilePos[] {
  const origin = frontTile(p, facing);
  const lv = s.upgrades.shovel;
  const offsets: TilePos[] = [];
  if (lv === 0) {
    offsets.push({ gx: 0, gy: 0 });
  } else if (lv === 1) {
    offsets.push({ gx: 0, gy: 0 });
    if (Math.abs(facing.x) >= Math.abs(facing.y)) offsets.push({ gx: facing.x >= 0 ? 1 : -1, gy: 0 });
    else offsets.push({ gx: 0, gy: facing.y >= 0 ? 1 : -1 });
  } else if (lv === 2) {
    const sx = facing.x < 0 ? -1 : 1;
    const sy = facing.y < 0 ? -1 : 1;
    for (const dy of [0, sy]) for (const dx of [0, sx]) offsets.push({ gx: dx, gy: dy });
  } else {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) offsets.push({ gx: dx, gy: dy });
  }
  return offsets
    .map((o) => ({ gx: origin.gx + o.gx, gy: origin.gy + o.gy }))
    .filter((t) => canDigTile(s, t.gx, t.gy));
}

export const ghostSpot = (p: Point, facing: Point): TilePos => frontTile(p, facing);

export function solids(s: State): Rect[] {
  return [
    HOUSE,
    ...(s.shed ? [SHED] : []),
    STALL,
    POND,
    ...TREES,
    ...DECOR_IDS.filter((id) => s.upgrades[id] > 0 && id === 'fountain').map((id) => decorRect(s, id)),
    ...placedDevices(s).map((d) => deviceRect(d.at.gx, d.at.gy)),
  ];
}

export function move(from: Point, dx: number, dy: number, walls: Rect[]): Point {
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const out = { ...from };
  const x = { x: clamp(out.x + dx, 6, WORLD.w - 6), y: out.y };
  if (!walls.some((r) => hits(x, r))) out.x = x.x;
  const y = { x: out.x, y: clamp(out.y + dy, 18, WORLD.h - 4) };
  if (!walls.some((r) => hits(y, r))) out.y = y.y;
  return out;
}

export type Target =
  | { kind: 'plot'; key: string; gx: number; gy: number }
  | { kind: 'drop'; id: number }
  | { kind: 'device'; id: number }
  | { kind: 'decor'; id: DecorId }
  | { kind: 'stall' }
  | { kind: 'house' }
  | { kind: 'shed' }
  | { kind: 'water'; id?: number }
  | { kind: 'order'; id: number };

export interface Spot { target: Target; rect: Rect }

export function spots(s: State, slots: Map<number, number>): Spot[] {
  const list: Spot[] = [];
  // Drops go before plots so an item resting on a plot can always be picked up.
  for (const drop of s.drops) {
    list.push({ target: { kind: 'drop', id: drop.id }, rect: tileRect(drop.gx, drop.gy) });
  }
  for (const key of Object.keys(s.plots)) {
    const { gx, gy } = parsePlotKey(key);
    list.push({ target: { kind: 'plot', key, gx, gy }, rect: tileRect(gx, gy) });
  }
  list.push(
    { target: { kind: 'stall' }, rect: STALL },
    { target: { kind: 'house' }, rect: HOUSE },
    { target: { kind: 'water' }, rect: POND },
  );
  if (s.shed) list.push({ target: { kind: 'shed' }, rect: SHED });
  for (const d of placedDevices(s)) {
    const rect = deviceRect(d.at.gx, d.at.gy);
    // While hands are empty, interacting with a placed structure moves it.
    if (s.held.kind === 'hands') {
      list.push({ target: { kind: 'device', id: d.id }, rect });
    } else if (d.type === 'well' || d.type === 'pump') {
      list.push({ target: { kind: 'water', id: d.id }, rect });
    }
  }
  if (s.held.kind === 'hands') {
    for (const id of DECOR_IDS) {
      if (s.upgrades[id] > 0) list.push({ target: { kind: 'decor', id }, rect: decorRect(s, id) });
    }
  }
  for (const o of s.orders) {
    const at = SPOTS[slots.get(o.id) ?? 0];
    list.push({ target: { kind: 'order', id: o.id }, rect: { x: at.x - 6, y: at.y - 10, w: 12, h: 10 } });
  }
  return list;
}

export function nearest(p: Point, facing: Point, list: Spot[]): Target | null {
  let best: Target | null = null;
  let bestScore = Infinity;
  const me = { x: p.x, y: p.y - 3 };
  for (const { target, rect } of list) {
    const gap = Math.hypot(
      Math.max(rect.x - me.x, 0, me.x - rect.x - rect.w),
      Math.max(rect.y - me.y, 0, me.y - rect.y - rect.h),
    );
    if (gap > REACH) continue;
    const cx = rect.x + rect.w / 2 - me.x;
    const cy = rect.y + rect.h / 2 - me.y;
    const ahead = (cx * facing.x + cy * facing.y) / (Math.hypot(cx, cy) || 1);
    const priority = target.kind === 'drop' ? 2 : 0;
    const score = gap - ahead * 4 - priority;
    if (score < bestScore) {
      bestScore = score;
      best = target;
    }
  }
  return best;
}

export interface Prompt { label: string; enabled: boolean }

export function prompt(s: State, t: Target | null, canDig: boolean): Prompt | null {
  const p = (label: string, enabled = true): Prompt => ({ label, enabled });
  if (!t) return s.held.kind === 'shovel' && canDig ? p('Dig plot') : null;
  if (t.kind === 'stall') return p('Stall');
  if (t.kind === 'house') return p('House');
  if (t.kind === 'shed') return p('Shed');
  if (t.kind === 'device') return p('Move');
  if (t.kind === 'decor') return p('Move');
  if (t.kind === 'drop') {
    const d = s.drops.find((x) => x.id === t.id);
    if (!d) return p('Pick up');
    if (d.kind === 'shovel') return p('Pick up Shovel');
    if (d.kind === 'can') return p('Pick up Can');
    const name = d.flower === GRASS_FLOWER ? 'Grass' : FLOWERS[d.flower ?? 0].name.split(' ').pop();
    return p(`Pick up ${name}${d.kind === 'product' ? '' : ' seed'}`);
  }
  if (t.kind === 'water') {
    if (s.held.kind !== 'can') return p('Equip can', false);
    return s.water >= R.canSize(s) ? p('Can is full', false) : p('Fill can');
  }
  if (t.kind === 'order') {
    const order = s.orders.find((o) => o.id === t.id);
    return p(order && R.canFill(s, order) ? 'Deliver' : 'See order');
  }
  const plant = s.plots[t.key];
  if (!plant) {
    if (s.held.kind === 'seed') {
      const name = s.held.flower === GRASS_FLOWER ? 'Grass' : FLOWERS[s.held.flower].name.split(' ').pop();
      return p(`Plant ${name}`, s.held.qty > 0);
    }
    if (s.held.kind === 'shovel' && canDig) return p('Dig plot');
    return p('Hold seed pack', false);
  }
  if (plant.weed) return p('Pull weeds');
  if (plant.flower === GRASS_FLOWER) {
    if (!plant.watered) return s.held.kind === 'can' ? (s.water > 0 ? p('Water') : p('Can is empty', false)) : p('Hold can', false);
    return p(`Grass ${Math.floor(plant.progress * 100)}%`, false);
  }
  if (plant.progress >= 1) return R.canPickProduct(s, plant.flower) ? p('Pick up') : p('Empty hands first', false);
  if (!plant.watered) {
    if (s.held.kind !== 'can') return p('Hold can', false);
    return s.water > 0 ? p('Water') : p('Can is empty', false);
  }
  return p(`Growing ${Math.floor(plant.progress * 100)}%`, false);
}

export type HelperAction = 'harvest' | 'water' | 'weed' | 'plant' | 'stock';
export interface Helper extends Point {
  key: string | null;
  action: HelperAction | null;
  work: number;
  moving: boolean;
  carrying: number | null;
}

/** Kid helper walks slower than the player (58 px/s) and speeds up with Helper Training. */
export const helperSpeed = (s: State): number => [28, 38, 48, 56][s.upgrades.helper] ?? 56;

/** Seconds the kid helper spends working on a plot before finishing the task. */
export const helperWorkTime = (s: State): number => [1.8, 1.2, 0.75, 0.4][s.upgrades.helper] ?? 0.4;

function hasGroundFlowerSeed(s: State): boolean {
  return s.drops.some((d) => d.kind === 'seed' && typeof d.flower === 'number' && d.flower >= 0 && d.flower < s.unlocked && d.qty > 0);
}

function helperTask(s: State, key: string): HelperAction | null {
  if (!Object.hasOwn(s.plots, key)) return null;
  const p = s.plots[key];
  if (!p) return hasGroundFlowerSeed(s) ? 'plant' : null;
  if (p.weed) return 'weed';
  if (p.flower !== GRASS_FLOWER && p.progress >= 1 && R.total(s.stall) < R.stallSize(s)) return 'harvest';
  if (!p.watered) return 'water';
  return null;
}

export function moveHelper(s: State, helper: Helper, dt: number): { key: string; action: HelperAction } | null {
  // If carrying a harvested flower, walk straight to the stall to stock it.
  if (helper.carrying !== null) {
    const goal: Point = { x: STALL.x + STALL.w / 2, y: STALL.y - 2 };
    const distance = Math.hypot(goal.x - helper.x, goal.y - helper.y);
    const step = helperSpeed(s) * dt;
    if (distance > step) {
      helper.x += ((goal.x - helper.x) / distance) * step;
      helper.y += ((goal.y - helper.y) / distance) * step;
      helper.moving = true;
      return null;
    }
    helper.x = goal.x;
    helper.y = goal.y;
    helper.moving = false;
    return { key: '', action: 'stock' };
  }

  const at = (key: string): Point => {
    const { gx, gy } = parsePlotKey(key);
    return { x: gx * TILE + TILE / 2, y: gy * TILE + TILE + 2 };
  };
  if (helper.key === null || !helperTask(s, helper.key)) {
    const far = (key: string) => Math.hypot(at(key).x - helper.x, at(key).y - helper.y);
    const open = Object.keys(s.plots).filter((k) => helperTask(s, k) !== null);
    helper.key = open.length ? open.reduce((a, b) => (far(a) <= far(b) ? a : b)) : null;
    helper.action = helper.key ? helperTask(s, helper.key) : null;
    helper.work = 0;
  }
  const goal = helper.key === null ? HELPER_HOME : at(helper.key);
  const distance = Math.hypot(goal.x - helper.x, goal.y - helper.y);
  const step = helperSpeed(s) * dt;
  if (distance > step) {
    helper.x += ((goal.x - helper.x) / distance) * step;
    helper.y += ((goal.y - helper.y) / distance) * step;
    helper.moving = true;
    return null;
  }
  helper.x = goal.x;
  helper.y = goal.y;
  helper.moving = false;
  if (helper.key === null || helper.action === null) return null;
  helper.work += dt;
  if (helper.work < helperWorkTime(s)) return null;
  const done = { key: helper.key, action: helper.action };
  helper.key = null;
  helper.action = null;
  helper.work = 0;
  return done;
}
