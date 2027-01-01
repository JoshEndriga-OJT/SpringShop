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

/** Any item lying on the ground grid (tool, seed pack, or harvested product). */
export interface GroundDrop {
  id: number;
  kind: 'shovel' | 'can' | 'seed' | 'product';
  flower?: number; // 0..FLOWERS.length-1, or GRASS_FLOWER (-1) for grass seed
  qty: number;
  gx: number;
  gy: number;
}

export type HeldItem =
  | { kind: 'hands' }
  | { kind: 'shovel' }
  | { kind: 'can' }
  | { kind: 'seed'; flower: number; qty: number }
  | { kind: 'product'; flower: number; qty: number };

export type DecorId = 'pots' | 'lantern' | 'gnome' | 'fountain';

export const DEFAULT_DECOR_POS: Record<DecorId, { gx: number; gy: number }> = {
  pots: { gx: 9, gy: 15 },
  lantern: { gx: 11, gy: 4 },
  gnome: { gx: 7, gy: 12 },
  fountain: { gx: 18, gy: 2 },
};

export interface State {
  version: 5;
  water: number;
  shed: boolean;
  devices: Device[];
  nextDeviceId: number;
  /** Custom grid positions for owned movable decorations. */
  decorPos: Partial<Record<DecorId, { gx: number; gy: number }>>;
  /** Map of `"gx,gy"` -> Plant or null (empty dug 1x1 plot). */
  plots: Record<string, Plant | null>;
  /** The single item currently held by the player (hands = empty). */
  held: HeldItem;
  /** All items dropped on the ground grid (tools, seed packs, products). */
  drops: GroundDrop[];
  nextDropId: number;
  coins: number;
  day: number;
  phase: 'morning' | 'day' | 'evening';
  timeLeft: number;
  weather: Weather;
  /** Upcoming 2 days of weather shown by the Weather Report upgrade. */
  forecast: Weather[];
  popular: number;
  unlocked: number;
  upgrades: Record<UpgradeId, number>;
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
  return {
    version: 5,
    water: 4,
    shed: false,
    devices: [],
    nextDeviceId: 1,
    decorPos: {},
    plots: {},
    held: { kind: 'hands' },
    drops: [
      { id: 1, kind: 'shovel', qty: 1, gx: 10, gy: 6 },
      { id: 2, kind: 'can', qty: 1, gx: 11, gy: 6 },
      { id: 3, kind: 'seed', flower: 0, qty: 4, gx: 13, gy: 6 },
      { id: 4, kind: 'seed', flower: GRASS_FLOWER, qty: 1, gx: 14, gy: 6 },
    ],
    nextDropId: 5,
    coins: START_COINS,
    day: 1,
    phase: 'morning',
    timeLeft: 0,
    weather: 'clear',
    forecast: ['clear', 'sun'],
    popular: 0,
    unlocked: 1,
    upgrades: Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<UpgradeId, number>,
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
