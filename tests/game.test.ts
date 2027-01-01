import { describe, expect, it } from 'vitest';
import { GRASS_GROW_SECONDS } from '../src/game/data';
import * as R from '../src/game/rules';
import { parseSave } from '../src/game/save';
import { GRASS_FLOWER, newGame, plotKey, type State } from '../src/game/state';
import * as W from '../src/game/world';
import { skyTint } from '../src/ui/scene';

const never = () => 0.999;
const open = (): State => {
  const s = newGame();
  R.openShop(s);
  return s;
};

describe('single held item & droppable tools/seeds/products', () => {
  it('starts with hands empty and all starter items dropped on the ground', () => {
    const s = newGame();
    expect(s.held).toEqual({ kind: 'hands' });
    expect(s.drops.some((d) => d.kind === 'shovel')).toBe(true);
    expect(s.drops.some((d) => d.kind === 'can')).toBe(true);
    expect(s.drops.some((d) => d.kind === 'seed' && d.flower === 0 && d.qty === 4)).toBe(true);
    expect(s.drops.some((d) => d.kind === 'seed' && d.flower === GRASS_FLOWER && d.qty === 1)).toBe(true);
  });

  it('picks up, swaps, and drops tools and seed packs', () => {
    const s = open();
    const shovel = s.drops.find((d) => d.kind === 'shovel')!;
    const can = s.drops.find((d) => d.kind === 'can')!;
    expect(R.pickUpDrop(s, shovel.id)).toBe(true);
    expect(s.held).toEqual({ kind: 'shovel' });
    expect(R.pickUpDrop(s, can.id)).toBe(true);
    expect(s.held).toEqual({ kind: 'can' });
    expect(s.drops.some((d) => d.kind === 'shovel')).toBe(true);
    expect(R.dropHeldItem(s, 10, 7)).toBe(true);
    expect(s.held).toEqual({ kind: 'hands' });
    expect(s.drops.some((d) => d.kind === 'can' && d.gx === 10 && d.gy === 7)).toBe(true);
  });

  it('requires empty hands (or same product) to harvest and stacks matching products', () => {
    const s = open();
    const a = plotKey(10, 6);
    const b = plotKey(11, 6);
    s.held = { kind: 'shovel' };
    R.digPlots(s, [{ gx: 10, gy: 6 }, { gx: 11, gy: 6 }]);
    s.held = { kind: 'seed', flower: 0, qty: 2 };
    R.plant(s, a);
    R.plant(s, b);
    s.plots[a]!.progress = 1;
    s.plots[b]!.progress = 1;
    // Holding a shovel blocks harvesting.
    s.held = { kind: 'shovel' };
    expect(R.tend(s, a)).toBeNull();
    // Empty hands picks up the first flower.
    s.held = { kind: 'hands' };
    expect(R.tend(s, a)?.type).toBe('harvest');
    expect(s.held).toEqual({ kind: 'product', flower: 0, qty: 1 });
    // Holding the same flower stacks it.
    expect(R.tend(s, b)?.type).toBe('harvest');
    expect(s.held).toEqual({ kind: 'product', flower: 0, qty: 2 });
    // Can stock directly onto stall from hands.
    expect(R.stockAllHeld(s)).toBe(2);
    expect(s.held).toEqual({ kind: 'hands' });
    expect(R.count(s.stall[0])).toBe(2);
  });
});

describe('grid garden', () => {
  it('digs slowly at level 0 and faster with upgrades', () => {
    const s = open();
    const t0 = R.shovelSpeed(s);
    s.upgrades.shovel = 1;
    const t1 = R.shovelSpeed(s);
    s.upgrades.shovel = 3;
    const t3 = R.shovelSpeed(s);
    expect(t0).toBeGreaterThan(t1);
    expect(t1).toBeGreaterThan(t3);
    expect(t0).toBeGreaterThanOrEqual(2);
  });

  it('reverts a plot back to grass after grass seed grows', () => {
    const s = open();
    const key = plotKey(10, 6);
    s.held = { kind: 'shovel' };
    R.digPlots(s, [{ gx: 10, gy: 6 }]);
    s.held = { kind: 'seed', flower: GRASS_FLOWER, qty: 1 };
    expect(R.plant(s, key)).toBe(true);
    expect(s.held).toEqual({ kind: 'hands' });
    s.held = { kind: 'can' };
    R.tend(s, key);
    R.tick(s, GRASS_GROW_SECONDS, never);
    expect(Object.hasOwn(s.plots, key)).toBe(false);
  });

  it('expands shovel dig area with upgrade levels', () => {
    const s = open();
    expect(W.digTiles(s, { x: 160, y: 120 }, { x: 0, y: 1 })).toHaveLength(1);
    s.upgrades.shovel = 1;
    expect(W.digTiles(s, { x: 160, y: 120 }, { x: 0, y: 1 })).toHaveLength(2);
    s.upgrades.shovel = 2;
    expect(W.digTiles(s, { x: 160, y: 120 }, { x: 0, y: 1 })).toHaveLength(4);
    s.upgrades.shovel = 3;
    expect(W.digTiles(s, { x: 160, y: 120 }, { x: 0, y: 1 })).toHaveLength(9);
  });
});

describe('selling and days', () => {
  it('fills orders from the stall first, then held product', () => {
    const s = open();
    s.stall[0] = [2, 0];
    s.held = { kind: 'product', flower: 0, qty: 1 };
    s.orders = [{ id: 1, items: [{ flower: 0, qty: 3 }] }];
    expect(R.haveForOrder(s, 0)).toBe(3);
    expect(R.canFill(s, s.orders[0])).toBe(true);
    expect(R.fillOrder(s, 1)).toBe(101);
    expect(R.count(s.stall[0])).toBe(0);
    expect(s.held).toEqual({ kind: 'hands' });
  });

  it('wilts stall flowers after two days and never takes the last seed money', () => {
    const s = open();
    s.coins = 12;
    s.stall[0] = [2, 0];
    R.endDay(s);
    expect(s.coins).toBe(10);
    expect(s.stall[0]).toEqual([0, 2]);
    R.sleep(s, never);
    R.openShop(s);
    R.endDay(s);
    expect(R.count(s.stall[0])).toBe(0);
    expect(s.report.wilted).toBe(2);
  });
});

describe('saves', () => {
  it('round-trips v5 saves', () => {
    const s = open();
    s.held = { kind: 'shovel' };
    R.digPlots(s, [{ gx: 10, gy: 6 }]);
    expect(parseSave(JSON.stringify(s))).toEqual(s);
  });

  it('upgrades old saves and refunds removed auto-mist and auto-water', () => {
    const old = JSON.stringify({
      version: 1,
      beds: [{ flower: 0 }],
      coins: 100,
      upgrades: { mist: 1 },
      devices: [{ id: 1, type: 'auto', at: 0 }],
    });
    const s = parseSave(old);
    expect(s.version).toBe(5);
    expect(s.coins).toBe(1450);
    expect(R.plotCount(s)).toBe(1);
    expect(s.devices).toHaveLength(0);
    expect(s.drops.some((d) => d.kind === 'shovel')).toBe(true);
  });
});

describe('world, shed and sprinklers', () => {
  it('keeps the shed smaller than the house', () => {
    expect(W.SHED.w).toBeLessThan(W.HOUSE.w);
    expect(W.SHED.h).toBeLessThan(W.HOUSE.h);
  });

  it('starts sprinkler at radius 1 and upgrades to radius 3 circle', () => {
    const s = open();
    s.coins = 9999;
    R.buyShed(s);
    R.buyDevice(s, 'sprinkler');
    s.devices[0].at = { gx: 10, gy: 8 };
    expect(R.sprinklerRadius(s)).toBe(1);
    expect(R.coveredPlots(s).has(plotKey(11, 8))).toBe(true);
    expect(R.coveredPlots(s).has(plotKey(12, 8))).toBe(false);
    R.buyUpgrade(s, 'sprinkler');
    expect(R.sprinklerRadius(s)).toBe(2);
    expect(R.coveredPlots(s).has(plotKey(12, 8))).toBe(true);
    expect(R.coveredPlots(s).has(plotKey(13, 8))).toBe(false);
    R.buyUpgrade(s, 'sprinkler');
    expect(R.sprinklerRadius(s)).toBe(3);
    expect(R.coveredPlots(s).has(plotKey(13, 8))).toBe(true);
    expect(R.coveredPlots(s).has(plotKey(13, 11))).toBe(false);
  });

  it('darkens only after midday', () => {
    expect(skyTint(0.3)[3]).toBe(0);
    expect(skyTint(0.75)[3]).toBeCloseTo(0.24);
    expect(skyTint(1)[3]).toBeCloseTo(0.5);
  });

  it('tracks and shifts a 2-day weather forecast', () => {
    const s = newGame();
    expect(s.forecast).toHaveLength(2);
    const tomorrow = s.forecast[0];
    const dayAfter = s.forecast[1];
    R.openShop(s);
    R.endDay(s);
    R.sleep(s, () => 0.1); // rain
    expect(s.weather).toBe(tomorrow);
    expect(s.forecast[0]).toBe(dayAfter);
    expect(s.forecast[1]).toBe('rain');
  });

  it('blocks digging under a dropped item and prioritizes picking up drops over plots', () => {
    const s = open();
    const drop = s.drops.find((d) => d.kind === 'shovel')!;
    expect(W.canDigTile(s, drop.gx, drop.gy)).toBe(false);
    // Even if a plot and drop share a tile, nearest() chooses the drop so it stays pickable.
    s.plots[plotKey(drop.gx, drop.gy)] = null;
    const target = W.nearest(W.tileCenter(drop.gx, drop.gy), { x: 0, y: 1 }, W.spots(s, new Map()));
    expect(target).toEqual({ kind: 'drop', id: drop.id });
  });
});
