import { FLOWERS, START_COINS, UPGRADE_IDS, type DeviceType, type PriceLevel, type UpgradeId, type Weather } from './data';

/** `flower` is a flower index, or `-1` for a grass seed that reverts the plot to grass. */
export const GRASS_FLOWER = -1;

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

/** `at` is a grid cell `{ gx, gy }`, or null while stored in the shed. */
export interface Device {
  id: number;
  type: DeviceType;
  at: { gx: number; gy: number } | null;
}

/** A seed pack lying on a grass or plot tile. */
export interface SeedDrop {
  id: number;
  flower: number; // 0..FLOWERS.length-1, or GRASS_FLOWER (-1)
  qty: number;
  gx: number;
  gy: number;
}

export type HeldItem =
  | { kind: 'hands' }
  | { kind: 'shovel' }
  | { kind: 'can' }
  | { kind: 'seed'; flower: number };

export interface State {
  version: 3;
  water: number;
  shed: boolean;
  devices: Device[];
  nextDeviceId: number;
  /** Map of `"gx,gy"` -> Plant or null (empty dug 1x1 plot). */
  plots: Record<string, Plant | null>;
  /** Seed packs carried in inventory, indexed by flower id. */
  seeds: number[];
  /** Grass seed packs carried in inventory. */
  grassSeeds: number;
  /** Seed packs dropped on the ground grid. */
  drops: SeedDrop[];
  nextDropId: number;
  coins: number;
  day: number;
  phase: 'morning' | 'day' | 'evening';
  timeLeft: number;
  weather: Weather;
  popular: number;
  unlocked: number;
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

export const plotKey = (gx: number, gy: number): string => `${gx},${gy}`;

export function parsePlotKey(key: string): { gx: number; gy: number } {
  const [x, y] = key.split(',');
  return { gx: Number(x), gy: Number(y) };
}

export const emptyStocks = (): Stock[] => FLOWERS.map(() => [0, 0]);

export const emptyReport = (): DayReport => ({ sales: 0, orders: 0, quick: 0, sold: 0, picked: 0, wilted: 0, fee: 0 });

export function newGame(): State {
  const seeds = FLOWERS.map(() => 0);
  seeds[0] = 4; // Starter Mint Shoot seed pack so players can plant right away.
  return {
    version: 3,
    water: 4,
    shed: false,
    devices: [],
    nextDeviceId: 1,
    plots: {},
    seeds,
    grassSeeds: 1,
    drops: [],
    nextDropId: 1,
    coins: START_COINS,
    day: 1,
    phase: 'morning',
    timeLeft: 0,
    weather: 'clear',
    popular: 0,
    unlocked: 1,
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
