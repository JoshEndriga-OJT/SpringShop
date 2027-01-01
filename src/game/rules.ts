import {
  AWARDS, DAY_SECONDS, DEVICES, FLOWERS, GEAR_IDS, GRASS_GROW_SECONDS, GRASS_SEED_PRICE,
  PRICES, SHED_PRICE, UPGRADES,
  type DeviceType, type UpgradeId, type Weather,
} from './data';
import { emptyReport, GRASS_FLOWER, parsePlotKey, plotKey, type HeldItem, type Order, type State, type Stock } from './state';

export const STREAK_SECONDS = 45;

export type Rng = () => number;

export type GameEvent =
  | { type: 'water' | 'harvest' | 'weed' | 'dayEnd' }
  | { type: 'customer'; flower: number; coins: number; bought: boolean }
  | { type: 'award'; id: string };

export const count = (s: Stock): number => s[0] + s[1];
export const total = (stocks: Stock[]): number => stocks.reduce((n, s) => n + count(s), 0);
export const canSize = (s: State): number => 4 + 4 * s.upgrades.can;
export const plotCount = (s: State): number => Object.keys(s.plots).length;
export const ownedDevices = (s: State, type: DeviceType): number => s.devices.filter((d) => d.type === type).length;

/** Sprinkler radius in tiles (circle grid): starts at 1, upgrades to 2, then 3. */
export const sprinklerRadius = (s: State): number => Math.min(3, 1 + s.upgrades.sprinkler);

/** Shovel dig cooldown in seconds (slower at Lv 0 so upgrades matter). */
export const shovelSpeed = (s: State): number => [2.4, 1.4, 0.75, 0.3][s.upgrades.shovel] ?? 0.3;

/** Grid cells watered by placed sprinklers (circle grid using current sprinklerRadius). */
export function coveredPlots(s: State): Set<string> {
  const covered = new Set<string>();
  const radius = sprinklerRadius(s);
  const r2 = radius * radius;
  for (const d of s.devices) {
    if (d.type !== 'sprinkler' || !d.at) continue;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= r2) covered.add(plotKey(d.at.gx + dx, d.at.gy + dy));
      }
    }
  }
  return covered;
}

export function buyShed(s: State): boolean {
  if (s.shed || s.coins < SHED_PRICE) return false;
  s.coins -= SHED_PRICE;
  s.shed = true;
  return true;
}

export function buyDevice(s: State, type: DeviceType): boolean {
  if (!s.shed) return false;
  const { price, max } = DEVICES[type];
  if (ownedDevices(s, type) >= max || s.coins < price) return false;
  s.coins -= price;
  s.devices.push({ id: s.nextDeviceId++, type, at: null });
  return true;
}

export function fillCan(s: State): boolean {
  if (s.water >= canSize(s)) return false;
  s.water = canSize(s);
  return true;
}

export const stallSize = (s: State): number => 8 + 4 * s.upgrades.shelf;

export const heldSeedCount = (s: State, flower: number): number =>
  s.held.kind === 'seed' && s.held.flower === flower ? s.held.qty : 0;

export const heldProductCount = (s: State, flower: number): number =>
  s.held.kind === 'product' && s.held.flower === flower ? s.held.qty : 0;

function hasAnySeed(s: State, flower: number): boolean {
  if (heldSeedCount(s, flower) > 0) return true;
  return s.drops.some((d) => d.kind === 'seed' && d.flower === flower && d.qty > 0);
}

/** Mint seed packs are free if the player has no seeds, no products, no crops, and can't afford one. */
export function seedPackCost(s: State, flower: number): number {
  if (flower === GRASS_FLOWER) return GRASS_SEED_PRICE;
  if (
    flower === 0 &&
    s.coins < FLOWERS[0].seed &&
    !hasAnySeed(s, 0) &&
    s.held.kind !== 'product' &&
    !s.drops.some((d) => d.kind === 'product') &&
    total(s.stall) === 0 &&
    !Object.values(s.plots).some(Boolean)
  ) {
    return 0;
  }
  return FLOWERS[flower].seed;
}

function addGroundDrop(s: State, item: HeldItem, gx: number, gy: number): void {
  if (item.kind === 'hands') return;
  if (item.kind === 'seed' || item.kind === 'product') {
    const existing = s.drops.find(
      (d) => d.kind === item.kind && d.flower === item.flower && d.gx === gx && d.gy === gy,
    );
    if (existing) {
      existing.qty += item.qty;
      return;
    }
    s.drops.push({ id: s.nextDropId++, kind: item.kind, flower: item.flower, qty: item.qty, gx, gy });
    return;
  }
  s.drops.push({ id: s.nextDropId++, kind: item.kind, qty: 1, gx, gy });
}

export function buySeed(s: State, flower: number): boolean {
  const isGrass = flower === GRASS_FLOWER;
  if (!isGrass && (flower < 0 || flower >= s.unlocked)) return false;
  const cost = seedPackCost(s, flower);
  if (s.coins < cost) return false;
  s.coins -= cost;
  if (s.held.kind === 'hands') {
    s.held = { kind: 'seed', flower, qty: 1 };
  } else if (s.held.kind === 'seed' && s.held.flower === flower) {
    s.held.qty++;
  } else {
    addGroundDrop(s, { kind: 'seed', flower, qty: 1 }, 8, 4);
  }
  return true;
}

export function dropHeldItem(s: State, gx: number, gy: number): boolean {
  if (s.held.kind === 'hands') return false;
  addGroundDrop(s, s.held, gx, gy);
  s.held = { kind: 'hands' };
  return true;
}

/** Picks up a ground item. Stacks matching seeds/products; otherwise swaps onto the tile. */
export function pickUpDrop(s: State, id: number): boolean {
  const drop = s.drops.find((d) => d.id === id);
  if (!drop) return false;
  const prev = s.held;
  s.drops = s.drops.filter((d) => d.id !== id);
  if (drop.kind === 'seed' || drop.kind === 'product') {
    const flower = drop.flower ?? 0;
    if (prev.kind === drop.kind && prev.flower === flower) {
      s.held = { kind: drop.kind, flower, qty: prev.qty + drop.qty };
    } else {
      if (prev.kind !== 'hands') addGroundDrop(s, prev, drop.gx, drop.gy);
      s.held = { kind: drop.kind, flower, qty: drop.qty };
    }
  } else {
    if (prev.kind !== 'hands') addGroundDrop(s, prev, drop.gx, drop.gy);
    s.held = { kind: drop.kind };
  }
  return true;
}

export function digPlots(s: State, tiles: { gx: number; gy: number }[]): number {
  if (s.phase !== 'day' || s.held.kind !== 'shovel') return 0;
  let dug = 0;
  for (const t of tiles) {
    const key = plotKey(t.gx, t.gy);
    if (Object.hasOwn(s.plots, key)) continue;
    s.plots[key] = null;
    dug++;
  }
  return dug;
}

export const nextUpgradePrice = (s: State, id: UpgradeId): number | null =>
  UPGRADES[id].prices[s.upgrades[id]] ?? null;

export const stallFee = (s: State): number =>
  Math.min(10 + 2 * Math.max(0, plotCount(s) - 4), Math.max(0, s.coins - FLOWERS[0].seed));

const saleBonus = (s: State): number => 1 + 0.05 * (s.upgrades.ribbon + s.upgrades.pots);

export function salePrice(s: State, flower: number): number {
  return Math.round(FLOWERS[flower].sell * PRICES[s.price].mult * saleBonus(s));
}

function take(stock: Stock): boolean {
  if (stock[1] > 0) stock[1]--;
  else if (stock[0] > 0) stock[0]--;
  else return false;
  return true;
}

export function plant(s: State, key: string): boolean {
  if (s.phase !== 'day' || !Object.hasOwn(s.plots, key) || s.plots[key] !== null) return false;
  if (s.held.kind !== 'seed' || s.held.qty <= 0) return false;
  const flower = s.held.flower;
  if (flower !== GRASS_FLOWER && (flower < 0 || flower >= s.unlocked)) return false;
  s.held.qty--;
  if (s.held.qty <= 0) s.held = { kind: 'hands' };
  s.plots[key] = { flower, watered: s.weather === 'rain', progress: 0, dryFor: 0, weed: false };
  return true;
}

/** Plants 1 seed onto an empty plot from a dropped ground seed pack (used by the kid helper). */
export function helperPlant(s: State, key: string): boolean {
  if (s.phase !== 'day' || !Object.hasOwn(s.plots, key) || s.plots[key] !== null) return false;
  const drop = s.drops.find((d) => d.kind === 'seed' && typeof d.flower === 'number' && d.flower >= 0 && d.flower < s.unlocked && d.qty > 0);
  if (!drop || drop.flower === undefined) return false;
  const flower = drop.flower;
  drop.qty--;
  if (drop.qty <= 0) s.drops = s.drops.filter((d) => d !== drop);
  s.plots[key] = { flower, watered: s.weather === 'rain', progress: 0, dryFor: 0, weed: false };
  return true;
}

/** Harvests a ripe flower for the kid helper to carry to the stall. Returns the flower id or null. */
export function helperHarvest(s: State, key: string): number | null {
  const p = s.plots[key];
  if (s.phase !== 'day' || !p || p.weed || p.flower === GRASS_FLOWER || p.progress < 1) return null;
  if (total(s.stall) >= stallSize(s)) return null;
  const flower = p.flower;
  s.plots[key] = null;
  s.harvested[flower]++;
  s.report.picked++;
  return flower;
}

/** Places a flower carried by the kid helper onto the stall. */
export function helperStock(s: State, flower: number): boolean {
  if (total(s.stall) >= stallSize(s)) return false;
  s.stall[flower][0]++;
  return true;
}

/** Whether the player can pick up a ripe flower of type `flower` into their hands. */
export const canPickProduct = (s: State, flower: number): boolean =>
  s.held.kind === 'hands' || (s.held.kind === 'product' && s.held.flower === flower);

/** One action on a planted plot: weed, harvest into hands (or stack same product), or water with held can. */
export function tend(s: State, key: string, fromBot = false): GameEvent | null {
  const p = s.plots[key];
  if (s.phase !== 'day' || !p) return null;
  if (p.weed) {
    p.weed = false;
    return { type: 'weed' };
  }
  if (p.flower !== GRASS_FLOWER && p.progress >= 1) {
    if (fromBot) {
      if (total(s.stall) >= stallSize(s)) return null;
      s.plots[key] = null;
      s.stall[p.flower][0]++;
      s.harvested[p.flower]++;
      s.report.picked++;
      return { type: 'harvest' };
    }
    if (!canPickProduct(s, p.flower)) return null;
    s.plots[key] = null;
    if (s.held.kind === 'product' && s.held.flower === p.flower) s.held.qty++;
    else s.held = { kind: 'product', flower: p.flower, qty: 1 };
    s.harvested[p.flower]++;
    s.report.picked++;
    return { type: 'harvest' };
  }
  if (!p.watered && (fromBot || s.held.kind === 'can')) {
    if (!fromBot) {
      if (s.water <= 0) return null;
      s.water--;
    }
    p.watered = true;
    return { type: 'water' };
  }
  return null;
}

export function waterAll(s: State): number {
  let n = 0;
  if (s.phase !== 'day') return n;
  for (const p of Object.values(s.plots)) {
    if (p && !p.watered) {
      p.watered = true;
      n++;
    }
  }
  return n;
}

/** Places 1 held product onto the stall display. */
export function stockHeldStall(s: State): boolean {
  if (s.held.kind !== 'product' || s.held.qty <= 0) return false;
  if (total(s.stall) >= stallSize(s)) return false;
  s.stall[s.held.flower][0]++;
  s.held.qty--;
  if (s.held.qty <= 0) s.held = { kind: 'hands' };
  return true;
}

/** Places as many held products as fit onto the stall display. */
export function stockAllHeld(s: State): number {
  let n = 0;
  while (stockHeldStall(s)) n++;
  return n;
}

/** Takes 1 flower from the stall back into hands (only if hands are empty or holding same product). */
export function unstock(s: State, flower: number): boolean {
  if (!canPickProduct(s, flower)) return false;
  const from = s.stall[flower];
  const age = from[0] > 0 ? 0 : 1;
  if (from[age] <= 0) return false;
  from[age]--;
  if (s.held.kind === 'product' && s.held.flower === flower) s.held.qty++;
  else s.held = { kind: 'product', flower, qty: 1 };
  return true;
}

/** Quick-sells 1 held product for base value. */
export function quickSellHeld(s: State): number {
  if (s.held.kind !== 'product' || s.held.qty <= 0) return 0;
  const coins = FLOWERS[s.held.flower].sell;
  s.held.qty--;
  if (s.held.qty <= 0) s.held = { kind: 'hands' };
  s.coins += coins;
  s.report.quick += coins;
  s.report.sold++;
  s.soldTotal++;
  return coins;
}

export function makeOrder(s: State, rng: Rng): Order {
  const pool = Array.from({ length: s.unlocked }, (_, i) => i);
  const lines = 1 + Math.floor(rng() * Math.min(3, pool.length));
  const items = Array.from({ length: lines }, () => {
    const [flower] = pool.splice(Math.floor(rng() * pool.length), 1);
    return { flower, qty: 1 + Math.floor(rng() * 3) };
  });
  return { id: s.nextOrderId++, items };
}

export const streakMultiplier = (streak: number): number => Math.min(2, 1 + 0.1 * streak);

export const orderPayout = (s: State, o: Order): number =>
  Math.round(o.items.reduce((n, i) => n + FLOWERS[i.flower].sell * i.qty, 0) * 1.35 * streakMultiplier(s.streak));

export const haveForOrder = (s: State, flower: number): number =>
  count(s.stall[flower]) + heldProductCount(s, flower);

export const canFill = (s: State, o: Order): boolean =>
  o.items.every((i) => haveForOrder(s, i.flower) >= i.qty);

export function fillOrder(s: State, id: number): number {
  const order = s.orders.find((o) => o.id === id);
  if (s.phase !== 'day' || !order || !canFill(s, order)) return 0;
  const coins = orderPayout(s, order);
  for (const item of order.items) {
    for (let n = 0; n < item.qty; n++) {
      if (!take(s.stall[item.flower]) && s.held.kind === 'product' && s.held.flower === item.flower) {
        s.held.qty--;
        if (s.held.qty <= 0) s.held = { kind: 'hands' };
      }
    }
  }
  s.orders = s.orders.filter((o) => o !== order);
  s.coins += coins;
  s.report.orders += coins;
  s.ordersDone++;
  s.streak = Math.min(10, s.streak + 1);
  s.streakLeft = STREAK_SECONDS;
  return coins;
}

export function skipOrder(s: State, id: number): boolean {
  if (s.skipIn > 0 || !s.orders.some((o) => o.id === id)) return false;
  s.orders = s.orders.filter((o) => o.id !== id);
  s.skipIn = 30;
  return true;
}

export function buyFlower(s: State): boolean {
  const next = FLOWERS[s.unlocked];
  if (!next || s.coins < next.unlock) return false;
  s.coins -= next.unlock;
  const unlockedFlower = s.unlocked;
  if (s.held.kind === 'hands') s.held = { kind: 'seed', flower: unlockedFlower, qty: 2 };
  else addGroundDrop(s, { kind: 'seed', flower: unlockedFlower, qty: 2 }, 8, 4);
  s.unlocked++;
  return true;
}

export function buyUpgrade(s: State, id: UpgradeId): boolean {
  const price = nextUpgradePrice(s, id);
  if (price === null || s.coins < price) return false;
  s.coins -= price;
  s.upgrades[id]++;
  return true;
}

function rollWeather(rng: Rng): Weather {
  const roll = rng();
  return roll < 0.22 ? 'rain' : roll < 0.44 ? 'sun' : roll < 0.66 ? 'cold' : 'clear';
}

export function prepareMorning(s: State, rng: Rng): void {
  if (!Array.isArray(s.forecast)) s.forecast = [];
  if (s.day === 1) {
    s.weather = 'clear';
  } else {
    s.weather = s.forecast.shift() ?? rollWeather(rng);
  }
  while (s.forecast.length < 2) s.forecast.push(rollWeather(rng));
  s.popular = Math.floor(rng() * s.unlocked);
}

export function openShop(s: State): boolean {
  if (s.phase !== 'morning') return false;
  s.phase = 'day';
  s.timeLeft = DAY_SECONDS;
  s.report = emptyReport();
  s.customerIn = 4;
  if (s.weather === 'rain') waterAll(s);
  return true;
}

export function endDay(s: State): void {
  if (s.phase !== 'day') return;
  for (const stock of s.stall) {
    s.report.wilted += stock[1];
    stock[1] = stock[0];
    stock[0] = 0;
  }
  s.report.fee = stallFee(s);
  s.coins -= s.report.fee;
  s.orders = [];
  s.orderIn = 12;
  s.phase = 'evening';
  s.timeLeft = 0;
  s.streak = 0;
  s.streakLeft = 0;
}

export function sleep(s: State, rng: Rng): boolean {
  if (s.phase !== 'evening') return false;
  s.day++;
  s.phase = 'morning';
  prepareMorning(s, rng);
  return true;
}

function customer(s: State, rng: Rng): GameEvent | null {
  const offered = s.stall.flatMap((stock, i) => (count(stock) > 0 ? [i] : []));
  if (offered.length === 0) return null;
  const flower = offered[Math.floor(rng() * offered.length)];
  const chance = PRICES[s.price].chance;
  if (rng() >= chance) return { type: 'customer', flower, coins: 0, bought: false };
  const coins = salePrice(s, flower);
  take(s.stall[flower]);
  s.coins += coins;
  s.report.sales += coins;
  s.report.sold++;
  s.soldTotal++;
  return { type: 'customer', flower, coins, bought: true };
}

export function tick(s: State, dt: number, rng: Rng): GameEvent[] {
  const events: GameEvent[] = [];
  if (s.phase !== 'day') return events;
  const step = Math.min(dt, s.timeLeft);
  const weatherSpeed = s.weather === 'sun' ? 1.25 : s.weather === 'cold' ? 0.8 : 1;
  const speed = weatherSpeed * (s.upgrades.fountain ? 1.1 : 1);
  const covered = coveredPlots(s);
  const weedRate = s.upgrades.gnome ? 0.002 : 0.004;

  for (const key of Object.keys(s.plots)) {
    const p = s.plots[key];
    if (!p) continue;
    if (!p.watered) {
      p.dryFor += step;
      if (s.weather === 'rain' || (covered.has(key) && p.dryFor >= 1)) p.watered = true;
      continue;
    }
    if (p.flower === GRASS_FLOWER) {
      p.progress = Math.min(1, p.progress + (step * speed) / GRASS_GROW_SECONDS);
      if (p.progress >= 1) delete s.plots[key];
      continue;
    }
    if (p.progress < 1 && !p.weed) {
      const seconds = FLOWERS[p.flower].grow * (1 - 0.1 * s.upgrades.soil);
      p.progress = Math.min(1, p.progress + (step * speed) / seconds);
      if (s.day > 1 && p.progress < 1 && rng() < weedRate * step) p.weed = true;
    }
  }

  s.customerIn -= step;
  if (s.customerIn <= 0) {
    const pace = 1 + 0.25 * s.upgrades.awning + 0.15 * s.upgrades.lantern;
    s.customerIn = (4 + rng() * 4) / pace;
    const e = customer(s, rng);
    if (e) events.push(e);
  }

  s.skipIn = Math.max(0, s.skipIn - step);
  s.streakLeft = Math.max(0, s.streakLeft - step);
  if (s.streakLeft === 0) s.streak = 0;
  if (s.orders.length < 6) {
    s.orderIn -= step;
    if (s.orderIn <= 0) {
      s.orders.push(makeOrder(s, rng));
      s.orderIn = 22;
    }
  }

  s.timeLeft -= step;
  if (s.timeLeft <= 0) {
    endDay(s);
    events.push({ type: 'dayEnd' });
  }
  return events;
}

const EARNED: Record<string, (s: State) => boolean> = {
  first: (s) => s.soldTotal + s.ordersDone > 0,
  mint: (s) => s.harvested[0] >= 50,
  orders: (s) => s.ordersDone >= 10,
  harvest: (s) => s.harvested.reduce((a, b) => a + b, 0) >= 250,
  week: (s) => s.day > 7 || (s.day === 7 && s.phase === 'evening'),
  beds: (s) => plotCount(s) >= 12,
  all: (s) => s.unlocked >= FLOWERS.length,
  master: (s) =>
    s.unlocked >= FLOWERS.length && plotCount(s) >= 12 &&
    GEAR_IDS.every((id) => nextUpgradePrice(s, id) === null),
};

export function claimAwards(s: State): GameEvent[] {
  const events: GameEvent[] = [];
  for (const a of AWARDS) {
    if (!s.awards.includes(a.id) && EARNED[a.id](s)) {
      s.awards.push(a.id);
      s.coins += a.reward;
      events.push({ type: 'award', id: a.id });
    }
  }
  return events;
}

export { parsePlotKey };
