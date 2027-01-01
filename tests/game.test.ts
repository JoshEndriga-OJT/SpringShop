import { describe, expect, it } from 'vitest';
import * as R from '../src/game/rules';
import { parseSave } from '../src/game/save';
import { newGame, type State } from '../src/game/state';
import * as W from '../src/game/world';
import { skyTint } from '../src/ui/scene';

const never = () => 0.999;
const open = (): State => {
  const s = newGame();
  R.openShop(s);
  return s;
};

describe('garden', () => {
  it('grows only after watering, then harvests into the crate', () => {
    const s = open();
    expect(R.plant(s, 0, 0)).toBe(true);
    expect(s.coins).toBe(40);
    R.tick(s, 5, never);
    expect(s.beds[0]!.progress).toBe(0);
    R.tend(s, 0);
    R.tick(s, 10, never);
    expect(R.tend(s, 0)?.type).toBe('harvest');
    expect(R.count(s.crate[0])).toBe(1);
  });

  it('rejects locked flowers and occupied beds', () => {
    const s = open();
    expect(R.plant(s, 0, 1)).toBe(false);
    R.plant(s, 0, 0);
    expect(R.plant(s, 0, 0)).toBe(false);
  });

  it('gives free Mint when broke', () => {
    const s = open();
    s.coins = 3;
    expect(R.plant(s, 0, 0)).toBe(true);
    expect(s.coins).toBe(3);
  });
});

describe('selling and days', () => {
  it('pays orders with a growing streak', () => {
    const s = open();
    s.crate[0] = [4, 0];
    s.orders = [
      { id: 1, items: [{ flower: 0, qty: 2 }] },
      { id: 2, items: [{ flower: 0, qty: 2 }] },
    ];
    expect(R.fillOrder(s, 1)).toBe(68);
    expect(R.fillOrder(s, 2)).toBe(74);
  });

  it('fills orders from the stall first, then the crate', () => {
    const s = open();
    s.stall[0] = [2, 0];
    s.crate[0] = [1, 0];
    s.orders = [{ id: 1, items: [{ flower: 0, qty: 3 }] }];
    expect(R.haveForOrder(s, 0)).toBe(3);
    expect(R.canFill(s, s.orders[0])).toBe(true);
    expect(R.fillOrder(s, 1)).toBe(101);
    expect(R.count(s.stall[0])).toBe(0);
    expect(R.count(s.crate[0])).toBe(0);
  });

  it('sells from the stall', () => {
    const s = open();
    s.stall[0] = [1, 0];
    s.customerIn = 0;
    const events = R.tick(s, 0.1, () => 0);
    expect(events.some((e) => e.type === 'customer' && e.bought)).toBe(true);
    expect(R.total(s.stall)).toBe(0);
  });

  it('wilts flowers after two days and never takes the last seed money', () => {
    const s = open();
    s.coins = 12;
    s.crate[0] = [2, 0];
    R.endDay(s);
    expect(s.coins).toBe(10);
    expect(s.crate[0]).toEqual([0, 2]);
    R.sleep(s, never);
    R.openShop(s);
    R.endDay(s);
    expect(R.count(s.crate[0])).toBe(0);
    expect(s.report.wilted).toBe(2);
  });
});

describe('saves', () => {
  it('round-trips', () => {
    const s = open();
    R.plant(s, 0, 0);
    expect(parseSave(JSON.stringify(s))).toEqual(s);
  });

  it('clamps tampered values and rejects other files', () => {
    const s = parseSave(JSON.stringify({ version: 1, beds: [{ flower: 99 }], coins: '<img>', unlocked: 500, weather: 'toString' }));
    expect(s.coins).toBe(50);
    expect(s.unlocked).toBe(10);
    expect(s.beds[0]!.flower).toBe(9);
    expect(s.beds).toHaveLength(4);
    expect(s.weather).toBe('clear');
    expect(() => parseSave('{}')).toThrow();
  });
});

describe('world', () => {
  it('stops the player at solid things and lets them slide', () => {
    const s = open();
    const stall = W.STALL;
    const p = W.move({ x: stall.x + 12, y: stall.y - 1 }, 3, 6, W.solids(s));
    expect(p).toEqual({ x: stall.x + 15, y: stall.y - 1 });
  });

  it('lets the player walk over plots and offers no locked plot', () => {
    const s = open();
    const bed = W.BEDS[0];
    const p = W.move({ x: bed.x + 12, y: bed.y - 1 }, 0, 6, W.solids(s));
    expect(p.y).toBe(bed.y + 5);
    expect(W.spots(s, new Map()).filter((x) => x.target.kind === 'bed')).toHaveLength(4);
  });

  it('darkens only after midday', () => {
    expect(skyTint(0.3)[3]).toBe(0);
    expect(skyTint(0.75)[3]).toBeCloseTo(0.24);
    expect(skyTint(1)[3]).toBeCloseTo(0.5);
  });

  it('targets the nearest thing and names the action', () => {
    const s = open();
    const bed = W.BEDS[0];
    const t = W.nearest({ x: bed.x + 12, y: bed.y - 2 }, { x: 0, y: 1 }, W.spots(s, new Map()));
    expect(t).toEqual({ kind: 'bed', index: 0 });
    expect(W.prompt(s, t!, 0).label).toBe('Plant Shoot');
    expect(W.nearest({ x: 200, y: 70 }, { x: 0, y: 1 }, W.spots(s, new Map()))).toBeNull();
  });

  it('limits harvests to the basket size', () => {
    const s = open();
    R.plant(s, 0, 0);
    s.beds[0]!.progress = 1;
    s.crate[0] = [R.basketSize(s), 0];
    expect(R.tend(s, 0)).toBeNull();
    expect(W.prompt(s, { kind: 'bed', index: 0 }, 0).label).toBe('Inventory full');
  });

  it('sends the helper to a ripe flower', () => {
    const s = open();
    R.plant(s, 2, 0);
    s.beds[2]!.progress = 1;
    const helper = { x: 24, y: 70, bed: null };
    let reached: number | null = null;
    for (let i = 0; i < 100 && reached === null; i++) reached = W.moveHelper(s, helper, 0.1);
    expect(reached).toBe(2);
  });
});

describe('water and equipment', () => {
  const dry = (s: State, i: number) => {
    R.plant(s, i, 0);
    return s.beds[i]!;
  };

  it('uses can charges and refills', () => {
    const s = open();
    s.coins = 999;
    s.water = 1;
    const a = dry(s, 0);
    const b = dry(s, 1);
    R.tend(s, 0);
    expect(a.watered).toBe(true);
    expect(R.tend(s, 1)).toBeNull();
    expect(b.watered).toBe(false);
    expect(R.fillCan(s)).toBe(true);
    expect(s.water).toBe(4);
  });

  it('waters one plot with auto-water and neighbours with a sprinkler', () => {
    const s = open();
    s.coins = 9999;
    s.beds = Array(12).fill(null);
    R.buyDevice(s, 'auto');
    R.buyDevice(s, 'sprinkler');
    expect(R.placeOnPlot(s, 1, 11)).toBe(true);
    expect(R.placeOnPlot(s, 2, 11)).toBe(false);
    expect([...R.coveredPlots(s)]).toEqual([11]);
    R.placeOnPlot(s, 2, 4);
    const near = dry(s, 3);
    const far = dry(s, 0);
    R.tick(s, 1, never);
    expect(near.watered).toBe(true);
    expect(far.watered).toBe(false);
  });

  it('keeps wells off plots and buildings', () => {
    const s = open();
    s.coins = 999;
    R.buyDevice(s, 'well');
    expect(R.buyDevice(s, 'well')).toBe(false);
    expect(W.canPlaceGround(s, 1, { x: W.BEDS[0].x + 5, y: W.BEDS[0].y + 8 })).toBe(false);
    expect(W.canPlaceGround(s, 1, { x: W.HOUSE.x + 10, y: W.HOUSE.y + 20 })).toBe(false);
    expect(W.canPlaceGround(s, 1, { x: 100, y: 130 })).toBe(true);
  });

  it('upgrades an old save once and refunds Auto-Mist', () => {
    const old = JSON.stringify({ version: 1, beds: [], coins: 100, upgrades: { mist: 1 } });
    const s = parseSave(old);
    expect(s.coins).toBe(1300);
    expect(s.version).toBe(2);
    expect(parseSave(JSON.stringify(s)).coins).toBe(1300);
  });
});

it('a placed well or pump is in reach from where it was set down', () => {
  const me = { x: 100, y: 150 };
  for (const facing of [{ x: 0, y: 1 }, { x: 0, y: -1 }, { x: -1, y: 0 }, { x: 1, y: 0 }]) {
    const spot = W.ghostSpot(me, facing);
    const target = W.nearest(me, facing, [{ target: { kind: 'water', id: 1 }, rect: W.deviceRect(spot) }]);
    expect(target).toEqual({ kind: 'water', id: 1 });
  }
});
