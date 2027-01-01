import { AWARDS, DAY_SECONDS, DEVICES, DEVICE_TYPES, FLOWERS, PRICES, TILE, UPGRADES, UPGRADE_IDS, WEATHER } from './data';
import { STREAK_SECONDS } from './rules';
import { emptyReport, GRASS_FLOWER, newGame, plotKey, type DecorId, type Device, type GroundDrop, type HeldItem, type Plant, type State, type Stock } from './state';

export const SAVE_KEY = 'springshop.save.v1';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, fallback: number, min = 0, max = 1e12): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const int = (v: unknown, fallback: number, min = 0, max = 1e12): number => Math.floor(num(v, fallback, min, max));

function stocks(v: unknown): Stock[] {
  const a = list(v);
  return FLOWERS.map((_, i) => [int(list(a[i])[0], 0, 0, 1e6), int(list(a[i])[1], 0, 0, 1e6)]);
}

/** Coins given back when an old save owned removed items (Auto-Mist, Auto-Water). */
export function refundFor(text: string): number {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw)) return 0;
  let refund = 0;
  if (raw.version === 1 && isObj(raw.upgrades) && int(raw.upgrades.mist, 0) > 0) refund += 1200;
  if (raw.version === 1 || raw.version === 2) {
    refund += list(raw.devices).filter((d) => isObj(d) && d.type === 'auto').length * 150;
  }
  return refund;
}

function legacyBedPos(i: number): { gx: number; gy: number } {
  const x = 140 + (i % 3) * 48;
  const y = 92 + Math.floor(i / 3) * 36;
  return { gx: Math.round(x / TILE), gy: Math.round(y / TILE) };
}

function parsePlant(b: unknown, unlocked: number): Plant | null {
  if (!isObj(b)) return null;
  const flower = b.flower === GRASS_FLOWER ? GRASS_FLOWER : int(b.flower, 0, 0, unlocked - 1);
  return {
    flower,
    watered: b.watered === true,
    progress: num(b.progress, 0, 0, 1),
    dryFor: num(b.dryFor, 0),
    weed: b.weed === true,
  };
}

function devices(v: unknown): Device[] {
  const out: Device[] = [];
  for (const item of list(v).filter(isObj)) {
    const type = DEVICE_TYPES.find((t) => t === item.type);
    if (!type || out.filter((d) => d.type === type).length >= DEVICES[type].max) continue;
    let at: Device['at'] = null;
    if (isObj(item.at)) {
      if (typeof item.at.gx === 'number' && typeof item.at.gy === 'number') {
        at = { gx: int(item.at.gx, 1, 1, 23), gy: int(item.at.gy, 4, 4, 14) };
      } else if (typeof item.at.x === 'number' && typeof item.at.y === 'number') {
        at = { gx: int(Math.round(item.at.x / TILE), 1, 1, 23), gy: int(Math.round(item.at.y / TILE), 4, 4, 14) };
      }
    } else if (typeof item.at === 'number') {
      at = legacyBedPos(int(item.at, 0, 0, 11));
    }
    out.push({ id: out.length + 1, type, at });
  }
  return out;
}

function parseHeld(v: unknown, unlocked: number): HeldItem {
  if (!isObj(v)) return { kind: 'hands' };
  if (v.kind === 'shovel' || v.kind === 'can') return { kind: v.kind };
  if (v.kind === 'seed') {
    const flower = v.flower === GRASS_FLOWER ? GRASS_FLOWER : int(v.flower, 0, 0, unlocked - 1);
    const qty = int(v.qty, 1, 1, 1e5);
    return { kind: 'seed', flower, qty };
  }
  if (v.kind === 'product') {
    const flower = int(v.flower, 0, 0, unlocked - 1);
    const qty = int(v.qty, 1, 1, 1e5);
    return { kind: 'product', flower, qty };
  }
  return { kind: 'hands' };
}

/** Rebuilds a state field by field, so edited or imported saves can't inject bad values. */
export function parseSave(text: string): State {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw) || (raw.version !== 1 && raw.version !== 2 && raw.version !== 3 && raw.version !== 4 && raw.version !== 5)) {
    throw new Error('Not a Spring Shop save');
  }
  const s = newGame();
  const unlocked = int(raw.unlocked, 1, 1, FLOWERS.length);

  const plots: Record<string, Plant | null> = {};
  if (isObj(raw.plots)) {
    for (const [key, val] of Object.entries(raw.plots)) {
      const m = /^(\d+),(\d+)$/.exec(key);
      if (!m) continue;
      const gx = Number(m[1]);
      const gy = Number(m[2]);
      if (gx < 1 || gx >= 24 || gy < 4 || gy >= 15) continue;
      plots[plotKey(gx, gy)] = parsePlant(val, unlocked);
    }
  } else if (Array.isArray(raw.beds)) {
    list(raw.beds).slice(0, 12).forEach((b, i) => {
      const { gx, gy } = legacyBedPos(i);
      plots[plotKey(gx, gy)] = parsePlant(b, unlocked);
    });
  }

  const upgrades = isObj(raw.upgrades) ? raw.upgrades : {};
  for (const id of UPGRADE_IDS) s.upgrades[id] = int(upgrades[id], 0, 0, UPGRADES[id].prices.length);

  const placed = devices(raw.devices);
  const report = emptyReport();
  const savedReport = isObj(raw.report) ? raw.report : {};
  for (const key of Object.keys(report) as (keyof typeof report)[]) report[key] = int(savedReport[key], 0);

  let drops: GroundDrop[] = [];
  let held: HeldItem = { kind: 'hands' };
  if (raw.version === 4 || raw.version === 5) {
    held = parseHeld(raw.held, unlocked);
    drops = list(raw.drops).filter(isObj).slice(0, 120).map((d, idx) => {
      const kind = d.kind === 'shovel' || d.kind === 'can' || d.kind === 'product' ? d.kind : 'seed';
      return {
        id: idx + 1,
        kind,
        ...(kind === 'seed' || kind === 'product'
          ? { flower: kind === 'seed' && d.flower === GRASS_FLOWER ? GRASS_FLOWER : int(d.flower, 0, 0, unlocked - 1) }
          : {}),
        qty: int(d.qty, 1, 1, 1e5),
        gx: int(d.gx, 12, 1, 23),
        gy: int(d.gy, 6, 4, 15),
      };
    });
  } else {
    // Migrate older versions: drop starter tools and any carried seeds onto the grass.
    drops.push(
      { id: 1, kind: 'shovel', qty: 1, gx: 10, gy: 6 },
      { id: 2, kind: 'can', qty: 1, gx: 11, gy: 6 },
    );
    const oldSeeds = list(raw.seeds);
    FLOWERS.forEach((_, i) => {
      const qty = int(oldSeeds[i], i === 0 ? 4 : 0, 0, 1e5);
      if (qty > 0) drops.push({ id: drops.length + 1, kind: 'seed', flower: i, qty, gx: 13 + (i % 4), gy: 6 + Math.floor(i / 4) });
    });
    const grassQty = int(raw.grassSeeds, 1, 0, 1e5);
    if (grassQty > 0) drops.push({ id: drops.length + 1, kind: 'seed', flower: GRASS_FLOWER, qty: grassQty, gx: 14, gy: 6 });
  }

  const decorPos: State['decorPos'] = {};
  if (isObj(raw.decorPos)) {
    for (const id of ['pots', 'lantern', 'gnome', 'fountain'] as DecorId[]) {
      const pos = raw.decorPos[id];
      if (isObj(pos)) decorPos[id] = { gx: int(pos.gx, 10, 1, 23), gy: int(pos.gy, 6, 2, 15) };
    }
  }

  const harvested = list(raw.harvested);
  return {
    ...s,
    coins: int(raw.coins, s.coins) + refundFor(text),
    shed: raw.shed === true || placed.length > 0,
    devices: placed,
    nextDeviceId: placed.length + 1,
    decorPos,
    plots,
    held,
    drops,
    nextDropId: drops.length + 1,
    water: int(raw.water, 4 + 4 * s.upgrades.can, 0, 4 + 4 * s.upgrades.can),
    day: int(raw.day, 1, 1),
    phase: raw.phase === 'day' || raw.phase === 'evening' ? raw.phase : 'morning',
    timeLeft: num(raw.timeLeft, 0, 0, DAY_SECONDS),
    weather: typeof raw.weather === 'string' && Object.hasOwn(WEATHER, raw.weather) ? (raw.weather as State['weather']) : 'clear',
    forecast: Array.from({ length: 2 }, (_, i) => {
      const f = list(raw.forecast)[i];
      return typeof f === 'string' && Object.hasOwn(WEATHER, f) ? (f as State['weather']) : (i === 0 ? 'clear' : 'sun');
    }),
    popular: int(raw.popular, 0, 0, unlocked - 1),
    unlocked,
    stall: stocks(raw.stall),
    price: typeof raw.price === 'string' && Object.hasOwn(PRICES, raw.price) ? (raw.price as State['price']) : 'fair',
    orders: list(raw.orders).filter(isObj).slice(0, 6).map((o, n) => ({
      id: n + 1,
      items: list(o.items).filter(isObj).slice(0, 3).map((i) => ({
        flower: int(i.flower, 0, 0, unlocked - 1),
        qty: int(i.qty, 1, 1, 3),
      })),
    })).filter((o) => o.items.length > 0),
    nextOrderId: Math.min(6, list(raw.orders).length) + 1,
    orderIn: num(raw.orderIn, 20, 0, 60),
    skipIn: num(raw.skipIn, 0, 0, 30),
    streak: int(raw.streak, 0, 0, 10),
    streakLeft: num(raw.streakLeft, 0, 0, STREAK_SECONDS),
    customerIn: num(raw.customerIn, 4, 0, 30),
    harvested: FLOWERS.map((_, i) => int(harvested[i], 0)),
    soldTotal: int(raw.soldTotal, 0),
    ordersDone: int(raw.ordersDone, 0),
    awards: AWARDS.map((a) => a.id).filter((id) => list(raw.awards).includes(id)),
    report,
    hints: raw.hints !== false,
  };
}
