import { AWARDS, DAY_SECONDS, FLOWERS, MAX_BEDS, PRICES, START_BEDS, UPGRADES, UPGRADE_IDS, WEATHER } from './data';
import { STREAK_SECONDS } from './rules';
import { emptyReport, newGame, type Plant, type State, type Stock } from './state';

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

/** Rebuilds a state field by field, so edited or imported saves can't inject bad values. */
export function parseSave(text: string): State {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw) || raw.version !== 1 || !Array.isArray(raw.beds)) {
    throw new Error('Not a Spring Shop save');
  }
  const s = newGame();
  const unlocked = int(raw.unlocked, 1, 1, FLOWERS.length);
  const beds = list(raw.beds).slice(0, MAX_BEDS).map((b): Plant | null =>
    isObj(b)
      ? {
          flower: int(b.flower, 0, 0, unlocked - 1),
          watered: b.watered === true,
          progress: num(b.progress, 0, 0, 1),
          dryFor: num(b.dryFor, 0),
          weed: b.weed === true,
        }
      : null,
  );
  while (beds.length < START_BEDS) beds.push(null);

  const upgrades = isObj(raw.upgrades) ? raw.upgrades : {};
  for (const id of UPGRADE_IDS) s.upgrades[id] = int(upgrades[id], 0, 0, UPGRADES[id].prices.length);

  const report = emptyReport();
  const savedReport = isObj(raw.report) ? raw.report : {};
  for (const key of Object.keys(report) as (keyof typeof report)[]) report[key] = int(savedReport[key], 0);

  const harvested = list(raw.harvested);
  return {
    ...s,
    coins: int(raw.coins, s.coins),
    day: int(raw.day, 1, 1),
    phase: raw.phase === 'day' || raw.phase === 'evening' ? raw.phase : 'morning',
    timeLeft: num(raw.timeLeft, 0, 0, DAY_SECONDS),
    weather: typeof raw.weather === 'string' && Object.hasOwn(WEATHER, raw.weather) ? (raw.weather as State['weather']) : 'clear',
    popular: int(raw.popular, 0, 0, unlocked - 1),
    unlocked,
    beds,
    crate: stocks(raw.crate),
    stall: stocks(raw.stall),
    price: typeof raw.price === 'string' && Object.hasOwn(PRICES, raw.price) ? (raw.price as State['price']) : 'fair',
    orders: list(raw.orders).filter(isObj).slice(0, 2).map((o, n) => ({
      id: n + 1,
      items: list(o.items).filter(isObj).slice(0, 3).map((i) => ({
        flower: int(i.flower, 0, 0, unlocked - 1),
        qty: int(i.qty, 1, 1, 3),
      })),
    })).filter((o) => o.items.length > 0),
    nextOrderId: Math.min(2, list(raw.orders).length) + 1,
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
