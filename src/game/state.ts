import { FLOWERS, START_BEDS, START_COINS, UPGRADE_IDS, type DeviceType, type PriceLevel, type UpgradeId, type Weather } from './data';

export interface Plant {
  flower: number;
  watered: boolean;
  /** 0..1, so upgrades and weather apply correctly mid-growth. */
  progress: number;
  dryFor: number;
  weed: boolean;
}

/** [picked today, picked yesterday] */
export type Stock = [number, number];

export interface Order {
  id: number;
  items: { flower: number; qty: number }[];
}

export interface DayReport {
  sales: number;
  orders: number;
  quick: number;
  sold: number;
  picked: number;
  wilted: number;
  fee: number;
}

/** `at` is a plot number, a ground position, or null while it is in the inventory. */
export interface Device {
  id: number;
  type: DeviceType;
  at: number | { x: number; y: number } | null;
}

export interface State {
  version: 2;
  water: number;
  devices: Device[];
  nextDeviceId: number;
  coins: number;
  day: number;
  phase: 'morning' | 'day' | 'evening';
  timeLeft: number;
  weather: Weather;
  popular: number;
  unlocked: number;
  beds: (Plant | null)[];
  upgrades: Record<UpgradeId, number>;
  crate: Stock[];
  stall: Stock[];
  price: PriceLevel;
  orders: Order[];
  nextOrderId: number;
  orderIn: number;
  skipIn: number;
  streak: number;
  streakLeft: number;
  customerIn: number;
  harvested: number[];
  soldTotal: number;
  ordersDone: number;
  awards: string[];
  report: DayReport;
  hints: boolean;
}

export const emptyStocks = (): Stock[] => FLOWERS.map(() => [0, 0]);

export const emptyReport = (): DayReport => ({ sales: 0, orders: 0, quick: 0, sold: 0, picked: 0, wilted: 0, fee: 0 });

export function newGame(): State {
  return {
    version: 2,
    water: 4,
    devices: [],
    nextDeviceId: 1,
    coins: START_COINS,
    day: 1,
    phase: 'morning',
    timeLeft: 0,
    weather: 'clear',
    popular: 0,
    unlocked: 1,
    beds: Array<Plant | null>(START_BEDS).fill(null),
    upgrades: Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<UpgradeId, number>,
    crate: emptyStocks(),
    stall: emptyStocks(),
    price: 'fair',
    orders: [],
    nextOrderId: 1,
    orderIn: 20,
    skipIn: 0,
    streak: 0,
    streakLeft: 0,
    customerIn: 4,
    harvested: FLOWERS.map(() => 0),
    soldTotal: 0,
    ordersDone: 0,
    awards: [],
    report: emptyReport(),
    hints: true,
  };
}
