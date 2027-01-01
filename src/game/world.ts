import { FLOWERS, TILE } from './data';
import * as R from './rules';
import { GRASS_FLOWER, parsePlotKey, plotKey, type HeldItem, type State } from './state';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export interface TilePos { gx: number; gy: number }

export const WORLD = { w: 400, h: 320 };
export const GRID_W = Math.floor(WORLD.w / TILE);
export const GRID_H = Math.floor(WORLD.h / TILE);
export const SPAWN: Point = { x: 200, y: 88 };
export const HOUSE: Rect = { x: 108, y: 22, w: 48, h: 34 };
export const SHED: Rect = { x: 244, y: 26, w: 36, h: 30 };
export const STALL: Rect = { x: 164, y: 244, w: 72, h: 18 };
export const FOUNTAIN: Rect = { x: 292, y: 40, w: 22, h: 14 };
export const SPOTS: Point[] = [{ x: 132, y: 264 }, { x: 268, y: 264 }];

export const HELPER_HOME: Point = { x: 120, y: 72 };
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

/** Tile directly in front of the player. */
export const frontTile = (p: Point, facing: Point): TilePos => tileAt({
  x: p.x + facing.x * TILE,
  y: p.y - 3 + facing.y * TILE,
});

/** The player's collision box is around their feet. */
const hits = (p: Point, r: Rect): boolean => p.x + 4 > r.x && p.x - 4 < r.x + r.w && p.y > r.y && p.y - 5 < r.y + r.h;

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** All placed structures in the world. */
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

/** Whether a 1×1 grid cell can hold a placed structure (sprinkler, well, pump). */
export function canPlaceDevice(s: State, id: number, gx: number, gy: number): boolean {
  if (gx < 1 || gx >= GRID_W - 1 || gy < 4 || gy >= 15) return false;
  const r = tileRect(gx, gy);
  if (blockedRects(s, id).some((t) => overlap(r, t))) return false;
  const plant = s.plots[plotKey(gx, gy)];
  return !plant;
}

/** Whether a 1×1 grid cell can be dug into a new plot with the shovel. */
export function canDigTile(s: State, gx: number, gy: number): boolean {
  if (gx < 1 || gx >= GRID_W - 1 || gy < 4 || gy >= 15) return false;
  const key = plotKey(gx, gy);
  if (Object.hasOwn(s.plots, key)) return false;
  const r = tileRect(gx, gy);
  return !blockedRects(s).some((t) => overlap(r, t));
}

/** Candidate grid cells dug by one swing of the shovel (grows with upgrade level). */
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

/** Where a carried structure would snap on the grid in front of the player. */
export const ghostSpot = (p: Point, facing: Point): TilePos => frontTile(p, facing);

export function solids(s: State): Rect[] {
  return [
    HOUSE,
    ...(s.shed ? [SHED] : []),
    STALL,
    POND,
    ...TREES,
    ...(s.upgrades.fountain ? [FOUNTAIN] : []),
    ...placedDevices(s).map((d) => deviceRect(d.at.gx, d.at.gy)),
  ];
}

/** Moves one axis at a time so the player slides along walls. */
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
  | { kind: 'stall' }
  | { kind: 'house' }
  | { kind: 'shed' }
  | { kind: 'water'; id?: number }
  | { kind: 'order'; id: number };

export interface Spot { target: Target; rect: Rect }

/** `slots` maps a waiting order's id to the place its customer stands. */
export function spots(s: State, slots: Map<number, number>): Spot[] {
  const list: Spot[] = Object.keys(s.plots).map((key) => {
    const { gx, gy } = parsePlotKey(key);
    return { target: { kind: 'plot', key, gx, gy }, rect: tileRect(gx, gy) };
  });
  for (const drop of s.drops) {
    list.push({ target: { kind: 'drop', id: drop.id }, rect: tileRect(drop.gx, drop.gy) });
  }
  list.push(
    { target: { kind: 'stall' }, rect: STALL },
    { target: { kind: 'house' }, rect: HOUSE },
    { target: { kind: 'water' }, rect: POND },
  );
  if (s.shed) list.push({ target: { kind: 'shed' }, rect: SHED });
  for (const d of placedDevices(s)) {
    if (d.type === 'well' || d.type === 'pump') {
      list.push({ target: { kind: 'water', id: d.id }, rect: deviceRect(d.at.gx, d.at.gy) });
    }
  }
  for (const o of s.orders) {
    const at = SPOTS[slots.get(o.id) ?? 0];
    list.push({ target: { kind: 'order', id: o.id }, rect: { x: at.x - 6, y: at.y - 10, w: 12, h: 10 } });
  }
  return list;
}

/** Nearest thing in reach, preferring what the player faces. */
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
    const score = gap - ahead * 4;
    if (score < bestScore) {
      bestScore = score;
      best = target;
    }
  }
  return best;
}

export interface Prompt { label: string; enabled: boolean }

export function prompt(s: State, t: Target | null, held: HeldItem, canDig: boolean): Prompt | null {
  const p = (label: string, enabled = true): Prompt => ({ label, enabled });
  if (!t) return held.kind === 'shovel' && canDig ? p('Dig plot') : null;
  if (t.kind === 'stall') return p('Stall');
  if (t.kind === 'house') return p('House');
  if (t.kind === 'shed') return p('Shed');
  if (t.kind === 'drop') return p('Pick up');
  if (t.kind === 'water') return s.water >= R.canSize(s) ? p('Can is full', false) : p('Fill can');
  if (t.kind === 'order') {
    const order = s.orders.find((o) => o.id === t.id);
    return p(order && R.canFill(s, order) ? 'Deliver' : 'See order');
  }
  const plant = s.plots[t.key];
  if (!plant) {
    if (held.kind === 'seed') {
      const qty = R.seedCount(s, held.flower);
      const name = held.flower === GRASS_FLOWER ? 'Grass' : FLOWERS[held.flower].name.split(' ').pop();
      return p(`Plant ${name}`, qty > 0);
    }
    if (held.kind === 'shovel' && canDig) return p('Dig plot');
    return p('Hold seed pack', false);
  }
  if (plant.weed) return p('Pull weeds');
  if (plant.flower === GRASS_FLOWER) {
    if (!plant.watered) return held.kind === 'can' ? (s.water > 0 ? p('Water') : p('Can is empty', false)) : p('Equip can', false);
    return p(`Grass ${Math.floor(plant.progress * 100)}%`, false);
  }
  if (plant.progress >= 1) return R.basketFull(s) ? p('Inventory full', false) : p('Harvest');
  if (!plant.watered) {
    if (held.kind !== 'can') return p('Equip can', false);
    return s.water > 0 ? p('Water') : p('Can is empty', false);
  }
  return p(`Growing ${Math.floor(plant.progress * 100)}%`, false);
}

export interface Helper extends Point { key: string | null }

/** Walks the helper to the closest ripe flower. Returns the plot key it reached. */
export function moveHelper(s: State, helper: Helper, dt: number): string | null {
  const ripe = (key: string) => {
    const plant = s.plots[key];
    return !!plant && plant.flower !== GRASS_FLOWER && plant.progress >= 1 && !plant.weed;
  };
  const at = (key: string): Point => {
    const { gx, gy } = parsePlotKey(key);
    return { x: gx * TILE + TILE / 2, y: gy * TILE + TILE + 2 };
  };
  if (helper.key === null || !ripe(helper.key)) {
    const far = (key: string) => Math.hypot(at(key).x - helper.x, at(key).y - helper.y);
    const open = Object.keys(s.plots).filter(ripe);
    helper.key = open.length && !R.basketFull(s) ? open.reduce((a, b) => (far(a) <= far(b) ? a : b)) : null;
  }
  const goal = helper.key === null ? HELPER_HOME : at(helper.key);
  const distance = Math.hypot(goal.x - helper.x, goal.y - helper.y);
  const step = 36 * dt;
  if (distance > step) {
    helper.x += ((goal.x - helper.x) / distance) * step;
    helper.y += ((goal.y - helper.y) / distance) * step;
    return null;
  }
  helper.x = goal.x;
  helper.y = goal.y;
  const reached = helper.key;
  helper.key = null;
  return reached;
}
