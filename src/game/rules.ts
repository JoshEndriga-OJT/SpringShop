import {
  AWARDS, BED_PRICES, DAY_SECONDS, DEVICES, FLOWERS, GEAR_IDS, MAX_BEDS, PRICES, START_BEDS, UPGRADES,
  type DeviceType, type UpgradeId, type Weather,
} from './data';
import { emptyReport, type Device, type Order, type State, type Stock } from './state';

export const STREAK_SECONDS = 45;

export type Rng = () => number;

export type GameEvent =
  | { type: 'water' | 'harvest' | 'weed' | 'dayEnd' }
  | { type: 'customer'; flower: number; coins: number; bought: boolean }
  | { type: 'award'; id: string };

export const count = (s: Stock): number => s[0] + s[1];
export const total = (stocks: Stock[]): number => stocks.reduce((n, s) => n + count(s), 0);
export const basketSize = (s: State): number => 12 + 8 * s.upgrades.basket;
export const basketFull = (s: State): boolean => total(s.crate) >= basketSize(s);
export const canSize = (s: State): number => 4 + 4 * s.upgrades.can;
export const ownedDevices = (s: State, type: DeviceType): number => s.devices.filter((d) => d.type === type).length;
export const deviceOnPlot = (s: State, plot: number): Device | undefined => s.devices.find((d) => d.at === plot);

/** Plots that auto-water and sprinklers look after. Plots sit in rows of three. */
export function coveredPlots(s: State): Set<number> {
  const covered = new Set<number>();
  for (const d of s.devices) {
    if (typeof d.at !== 'number') continue;
    covered.add(d.at);
    if (d.type !== 'sprinkler') continue;
    if (d.at % 3 > 0) covered.add(d.at - 1);
    if (d.at % 3 < 2) covered.add(d.at + 1);
    covered.add(d.at - 3);
    covered.add(d.at + 3);
  }
  return covered;
}

export function buyDevice(s: State, type: DeviceType): boolean {
  const { price, max } = DEVICES[type];
  if (ownedDevices(s, type) >= max || s.coins < price) return false;
  s.coins -= price;
  s.devices.push({ id: s.nextDeviceId++, type, at: null });
  return true;
}

export function placeOnPlot(s: State, id: number, plot: number): boolean {
  const d = s.devices.find((x) => x.id === id);
  if (!d || !DEVICES[d.type].onPlot || plot < 0 || plot >= s.beds.length) return false;
  if (s.devices.some((x) => x !== d && x.at === plot)) return false;
  d.at = plot;
  return true;
}

export function fillCan(s: State): boolean {
  if (s.water >= canSize(s)) return false;
  s.water = canSize(s);
  return true;
}

export const stallSize = (s: State): number => 8 + 4 * s.upgrades.shelf;
export const seedCost = (s: State, flower: number): number =>
  flower === 0 && s.coins < FLOWERS[0].seed ? 0 : FLOWERS[flower].seed;
export const nextBedPrice = (s: State): number | null =>
  s.beds.length >= MAX_BEDS ? null : BED_PRICES[s.beds.length - START_BEDS];
export const nextUpgradePrice = (s: State, id: UpgradeId): number | null =>
  UPGRADES[id].prices[s.upgrades[id]] ?? null;
export const stallFee = (s: State): number =>
  Math.min(10 + 5 * (s.beds.length - START_BEDS), Math.max(0, s.coins - FLOWERS[0].seed));

const saleBonus = (s: State): number => 1 + 0.05 * (s.upgrades.ribbon + s.upgrades.pots);

export function salePrice(s: State, flower: number): number {
  const popular = flower === s.popular ? 1.25 : 1;
  return Math.round(FLOWERS[flower].sell * PRICES[s.price].mult * popular * saleBonus(s));
}

/** Takes one flower, oldest first. */
function take(stock: Stock): boolean {
  if (stock[1] > 0) stock[1]--;
  else if (stock[0] > 0) stock[0]--;
  else return false;
  return true;
}

export function plant(s: State, bed: number, flower: number): boolean {
  if (s.phase !== 'day' || s.beds[bed] !== null || flower < 0 || flower >= s.unlocked) return false;
  const cost = seedCost(s, flower);
  if (s.coins < cost) return false;
  s.coins -= cost;
  s.beds[bed] = { flower, watered: s.weather === 'rain', progress: 0, dryFor: 0, weed: false };
  return true;
}

/** One tap on a planted bed: weed, then harvest, then water. */
export function tend(s: State, bed: number): GameEvent | null {
  const p = s.beds[bed];
  if (s.phase !== 'day' || !p) return null;
  if (p.weed) {
    p.weed = false;
    return { type: 'weed' };
  }
  if (p.progress >= 1) {
    if (basketFull(s)) return null;
    s.beds[bed] = null;
    s.crate[p.flower][0]++;
    s.harvested[p.flower]++;
    s.report.picked++;
    return { type: 'harvest' };
  }
  if (!p.watered) {
    if (s.water <= 0) return null;
    s.water--;
    p.watered = true;
    return { type: 'water' };
  }
  return null;
}

export function waterAll(s: State): number {
  let n = 0;
  if (s.phase !== 'day') return n;
  for (const p of s.beds) {
    if (p && !p.watered) {
      p.watered = true;
      n++;
    }
  }
  return n;
}

export function stockStall(s: State, flower: number): boolean {
  if (total(s.stall) >= stallSize(s)) return false;
  const from = s.crate[flower];
  const age = from[1] > 0 ? 1 : 0;
  if (from[age] <= 0) return false;
  from[age]--;
  s.stall[flower][age]++;
  return true;
}

/** Fills the stall, most valuable first. */
export function stockAll(s: State): number {
  let n = 0;
  for (let i = FLOWERS.length - 1; i >= 0; i--) while (stockStall(s, i)) n++;
  return n;
}

export function unstock(s: State, flower: number): boolean {
  const from = s.stall[flower];
  const age = from[0] > 0 ? 0 : 1;
  if (from[age] <= 0) return false;
  from[age]--;
  s.crate[flower][age]++;
  return true;
}

export function quickSell(s: State, flower: number): number {
  if (!take(s.crate[flower])) return 0;
  const coins = FLOWERS[flower].sell;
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
  count(s.crate[flower]) + count(s.stall[flower]);

export const canFill = (s: State, o: Order): boolean =>
  o.items.every((i) => haveForOrder(s, i.flower) >= i.qty);

export function fillOrder(s: State, id: number): number {
  const order = s.orders.find((o) => o.id === id);
  if (s.phase !== 'day' || !order || !canFill(s, order)) return 0;
  const coins = orderPayout(s, order);
  for (const item of order.items) {
    for (let n = 0; n < item.qty; n++) {
      if (!take(s.stall[item.flower])) take(s.crate[item.flower]);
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

export function buyBed(s: State): boolean {
  const price = nextBedPrice(s);
  if (price === null || s.coins < price) return false;
  s.coins -= price;
  s.beds.push(null);
  return true;
}

export function buyFlower(s: State): boolean {
  const next = FLOWERS[s.unlocked];
  if (!next || s.coins < next.unlock) return false;
  s.coins -= next.unlock;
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

/** Picks tomorrow's weather and popular flower. */
export function prepareMorning(s: State, rng: Rng): void {
  const roll = rng();
  const weather: Weather = s.day === 1 ? 'clear' : roll < 0.25 ? 'rain' : roll < 0.5 ? 'sun' : 'clear';
  s.weather = weather;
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
  for (const stocks of [s.crate, s.stall]) {
    for (const stock of stocks) {
      s.report.wilted += stock[1];
      stock[1] = stock[0];
      stock[0] = 0;
    }
  }
  s.report.fee = stallFee(s);
  s.coins -= s.report.fee;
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
  const offered = s.stall.flatMap((stock, i) => (count(stock) > 0 ? (i === s.popular ? [i, i, i] : [i]) : []));
  if (offered.length === 0) return null;
  const flower = offered[Math.floor(rng() * offered.length)];
  const chance = PRICES[s.price].chance + (flower === s.popular ? 0.15 : 0);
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
  const speed = (s.weather === 'sun' ? 1.25 : 1) * (s.upgrades.fountain ? 1.1 : 1);
  const covered = coveredPlots(s);
  const weedRate = s.upgrades.gnome ? 0.002 : 0.004;

  s.beds.forEach((p, i) => {
    if (!p) return;
    if (!p.watered) {
      p.dryFor += step;
      if (s.weather === 'rain' || (covered.has(i) && p.dryFor >= 1)) p.watered = true;
      return;
    }
    if (p.progress < 1 && !p.weed) {
      const seconds = FLOWERS[p.flower].grow * (1 - 0.1 * s.upgrades.soil);
      p.progress = Math.min(1, p.progress + (step * speed) / seconds);
      // No weeds in the first day, so new players learn the basics first.
      if (s.day > 1 && p.progress < 1 && rng() < weedRate * step) p.weed = true;
    }
  });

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
  if (s.orders.length < 2) {
    s.orderIn -= step;
    if (s.orderIn <= 0) {
      s.orders.push(makeOrder(s, rng));
      s.orderIn = 25;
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
  beds: (s) => s.beds.length >= MAX_BEDS,
  all: (s) => s.unlocked >= FLOWERS.length,
  master: (s) =>
    s.unlocked >= FLOWERS.length && s.beds.length >= MAX_BEDS &&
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
