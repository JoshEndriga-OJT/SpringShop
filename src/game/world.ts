import { DEVICES, FLOWERS, MAX_BEDS, type DeviceType } from './data';
import * as R from './rules';
import type { State } from './state';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

export const WORLD = { w: 400, h: 320 };
export const SPAWN: Point = { x: 200, y: 80 };
export const HOUSE: Rect = { x: 108, y: 22, w: 48, h: 34 };
export const STALL: Rect = { x: 164, y: 244, w: 72, h: 18 };
export const FOUNTAIN: Rect = { x: 268, y: 40, w: 22, h: 14 };
export const SPOTS: Point[] = [{ x: 132, y: 264 }, { x: 268, y: 264 }];
export const BEDS: Rect[] = Array.from({ length: MAX_BEDS }, (_, i) => ({
  x: 140 + (i % 3) * 48,
  y: 92 + Math.floor(i / 3) * 36,
  w: 24,
  h: 16,
}));

export const HELPER_HOME: Point = { x: 120, y: 70 };
export const POND: Rect = { x: 316, y: 150, w: 56, h: 40 };
/** Trunk rectangles; the leaves are drawn above them. */
export const TREES: Rect[] = [[30, 52], [72, 112], [24, 170], [62, 232], [318, 56], [366, 100], [330, 236], [376, 204]]
  .map(([x, y]) => ({ x, y, w: 8, h: 8 }));

const REACH = 13;

/** The player's collision box is around their feet. */
const hits = (p: Point, r: Rect): boolean => p.x + 4 > r.x && p.x - 4 < r.x + r.w && p.y > r.y && p.y - 5 < r.y + r.h;

/** The space a well or pump takes, from the point at its base. */
export const deviceRect = (p: Point): Rect => ({ x: p.x - 8, y: p.y - 10, w: 16, h: 10 });

const groundDevices = (s: State) =>
  s.devices.flatMap((d) => (typeof d.at === 'object' && d.at ? [{ id: d.id, type: d.type, at: d.at }] : []));

const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A well or pump can't cover buildings, plots (locked ones too), customers or the road. */
export function canPlaceGround(s: State, id: number, p: Point): boolean {
  const r = deviceRect(p);
  if (r.x < 4 || r.x + r.w > WORLD.w - 4 || r.y < 24 || r.y + r.h > 262) return false;
  const taken: Rect[] = [
    { x: HOUSE.x - 2, y: HOUSE.y - 8, w: HOUSE.w + 4, h: HOUSE.h + 16 },
    { x: STALL.x - 6, y: STALL.y - 24, w: STALL.w + 12, h: STALL.h + 24 },
    POND, ...TREES, ...BEDS,
    ...SPOTS.map((at) => ({ x: at.x - 10, y: at.y - 14, w: 20, h: 16 })),
    ...groundDevices(s).filter((d) => d.id !== id).map((d) => deviceRect(d.at)),
  ];
  return !taken.some((t) => overlap(r, t));
}

/** Where a carried well or pump would go: just in front of the player. */
export const ghostSpot = (p: Point, facing: Point): Point => ({
  x: Math.round(p.x + facing.x * 18),
  y: Math.round(p.y + facing.y * (facing.y > 0 ? 18 : 14)), // close enough to use straight away
});

export function solids(s: State): Rect[] {
  return [HOUSE, STALL, POND, ...TREES, ...(s.upgrades.fountain ? [FOUNTAIN] : []), ...groundDevices(s).map((d) => deviceRect(d.at))];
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
  | { kind: 'bed'; index: number }
  | { kind: 'stall' }
  | { kind: 'house' }
  | { kind: 'water'; id?: number }
  | { kind: 'order'; id: number };

export interface Spot { target: Target; rect: Rect }

/** `slots` maps a waiting order's id to the place its customer stands. */
export function spots(s: State, slots: Map<number, number>): Spot[] {
  const list: Spot[] = s.beds.map((_, i) => ({ target: { kind: 'bed', index: i }, rect: BEDS[i] }));
  list.push({ target: { kind: 'stall' }, rect: STALL }, { target: { kind: 'house' }, rect: HOUSE }, { target: { kind: 'water' }, rect: POND });
  for (const d of groundDevices(s)) list.push({ target: { kind: 'water', id: d.id }, rect: deviceRect(d.at) });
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

export function prompt(s: State, t: Target, seed: number): Prompt {
  const p = (label: string, enabled = true): Prompt => ({ label, enabled });
  if (t.kind === 'stall') return p('Stall');
  if (t.kind === 'house') return p('House');
  if (t.kind === 'water') return s.water >= R.canSize(s) ? p('Can is full', false) : p('Fill can');
  if (t.kind === 'order') {
    const order = s.orders.find((o) => o.id === t.id);
    return p(order && R.canFill(s, order) ? 'Deliver' : 'See order');
  }
  const plant = s.beds[t.index];
  if (!plant) {
    const cost = R.seedCost(s, seed);
    return p(`Plant ${FLOWERS[seed].name.split(' ').pop()}`, s.coins >= cost);
  }
  if (plant.weed) return p('Pull weeds');
  if (plant.progress >= 1) return R.basketFull(s) ? p('Inventory full', false) : p('Harvest');
  if (!plant.watered) return s.water > 0 ? p('Water') : p('Can is empty', false);
  return p(`Growing ${Math.floor(plant.progress * 100)}%`, false);
}

/** The device the player can pick up from where they stand. */
export function deviceAt(s: State, t: Target | null): number | null {
  if (t?.kind === 'bed') return R.deviceOnPlot(s, t.index)?.id ?? null;
  return t?.kind === 'water' ? (t.id ?? null) : null;
}

export const isPlotDevice = (type: DeviceType): boolean => DEVICES[type].onPlot;

export interface Helper extends Point { bed: number | null }

/** Walks the helper to the closest ripe flower. Returns the bed it reached. */
export function moveHelper(s: State, helper: Helper, dt: number): number | null {
  const ripe = (i: number) => {
    const plant = s.beds[i];
    return !!plant && plant.progress >= 1 && !plant.weed;
  };
  const at = (i: number): Point => ({ x: BEDS[i].x + 12, y: BEDS[i].y + 20 });
  if (helper.bed === null || !ripe(helper.bed)) {
    const far = (i: number) => Math.hypot(at(i).x - helper.x, at(i).y - helper.y);
    const open = s.beds.map((_, i) => i).filter(ripe);
    helper.bed = open.length && !R.basketFull(s) ? open.reduce((a, b) => (far(a) <= far(b) ? a : b)) : null;
  }
  const goal = helper.bed === null ? HELPER_HOME : at(helper.bed);
  const distance = Math.hypot(goal.x - helper.x, goal.y - helper.y);
  const step = 36 * dt;
  if (distance > step) {
    helper.x += ((goal.x - helper.x) / distance) * step;
    helper.y += ((goal.y - helper.y) / distance) * step;
    return null;
  }
  helper.x = goal.x;
  helper.y = goal.y;
  const reached = helper.bed;
  helper.bed = null;
  return reached;
}
