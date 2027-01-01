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

describe('single held item & droppable tools/seeds', () => {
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
    // Picking up the can swaps the shovel onto the ground.
    expect(R.pickUpDrop(s, can.id)).toBe(true);
    expect(s.held).toEqual({ kind: 'can' });
    expect(s.drops.some((d) => d.kind === 'shovel')).toBe(true);
    // Dropping the can leaves hands empty.
    expect(R.dropHeldItem(s, 10, 7)).toBe(true);
    expect(s.held).toEqual({ kind: 'hands' });
    expect(s.drops.some((d) => d.kind === 'can' && d.gx === 10 && d.gy === 7)).toBe(true);
  });
});

describe('grid garden', () => {
  it('digs 1x1 plots with held shovel and grows 1 plant per plot', () => {
    const s = open();
    const key = plotKey(10, 6);
    s.held = { kind: 'shovel' };
    expect(R.digPlots(s, [{ gx: 10, gy: 6 }])).toBe(1);
    s.held = { kind: 'seed', flower: 0, qty: 2 };
    expect(R.plant(s, key)).toBe(true);
    expect(s.held).toEqual({ kind: 'seed', flower: 0, qty: 1 });
    expect(R.plant(s, key)).toBe(false);
    R.tick(s, 5, never);
    expect(s.plots[key]!.progress).toBe(0);
    R.tend(s, key); // Without holding watering can, won't water.
    expect(s.plots[key]!.watered).toBe(false);
    s.held = { kind: 'can' };
    R.tend(s, key);
    expect(s.plots[key]!.watered).toBe(true);
    R.tick(s, 10, never);
    expect(R.tend(s, key)?.type).toBe('harvest');
    expect(R.count(s.crate[0])).toBe(1);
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
  it('round-trips v4 saves', () => {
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
    expect(s.version).toBe(4);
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

  it('targets placed structures for moving when hands are empty', () => {
    const s = open();
    s.coins = 5000;
    R.buyShed(s);
    R.buyDevice(s, 'sprinkler');
    s.devices[0].at = { gx: 10, gy: 8 };
    s.held = { kind: 'hands' };
    const found = W.spots(s, new Map()).find((x) => x.target.kind === 'device');
    expect(found?.target).toEqual({ kind: 'device', id: 1 });
    expect(W.prompt(s, found!.target, false)?.label).toBe('Move');
  });

  it('darkens only after midday', () => {
    expect(skyTint(0.3)[3]).toBe(0);
    expect(skyTint(0.75)[3]).toBeCloseTo(0.24);
    expect(skyTint(1)[3]).toBeCloseTo(0.5);
  });
});
