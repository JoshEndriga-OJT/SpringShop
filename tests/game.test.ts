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

describe('grid garden', () => {
  it('digs 1x1 plots with the shovel and grows 1 plant per plot', () => {
    const s = open();
    expect(R.plotCount(s)).toBe(0);
    expect(R.digPlots(s, [{ gx: 10, gy: 6 }])).toBe(1);
    const key = plotKey(10, 6);
    expect(R.plant(s, key, 0)).toBe(true);
    expect(s.seeds[0]).toBe(3);
    expect(R.plant(s, key, 0)).toBe(false);
    R.tick(s, 5, never);
    expect(s.plots[key]!.progress).toBe(0);
    R.tend(s, key, false); // Without watering can, can't water.
    expect(s.plots[key]!.watered).toBe(false);
    R.tend(s, key, true);
    R.tick(s, 10, never);
    expect(R.tend(s, key, false)?.type).toBe('harvest');
    expect(R.count(s.crate[0])).toBe(1);
  });

  it('reverts a plot back to grass after grass seed grows', () => {
    const s = open();
    const key = plotKey(10, 6);
    R.digPlots(s, [{ gx: 10, gy: 6 }]);
    expect(R.plant(s, key, GRASS_FLOWER)).toBe(true);
    expect(s.grassSeeds).toBe(0);
    R.tend(s, key, true);
    R.tick(s, GRASS_GROW_SECONDS, never);
    expect(Object.hasOwn(s.plots, key)).toBe(false);
  });

  it('drops and picks up seed packs on the grid', () => {
    const s = open();
    expect(R.dropSeedPack(s, 0, 12, 7)).toBe(true);
    expect(s.seeds[0]).toBe(3);
    expect(s.drops).toHaveLength(1);
    expect(R.pickUpDrop(s, s.drops[0].id)).toBe(0);
    expect(s.seeds[0]).toBe(4);
    expect(s.drops).toHaveLength(0);
  });

  it('gives free Mint pack when completely broke with nothing planted or held', () => {
    const s = open();
    s.coins = 0;
    s.seeds[0] = 0;
    expect(R.seedPackCost(s, 0)).toBe(0);
    expect(R.buySeed(s, 0)).toBe(true);
    expect(s.seeds[0]).toBe(1);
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
  it('round-trips v3 saves', () => {
    const s = open();
    R.digPlots(s, [{ gx: 10, gy: 6 }]);
    R.plant(s, plotKey(10, 6), 0);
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
    expect(s.version).toBe(3);
    expect(s.coins).toBe(1450); // 100 + 1200 (mist) + 150 (auto)
    expect(R.plotCount(s)).toBe(1);
    expect(s.devices).toHaveLength(0);
    expect(parseSave(JSON.stringify(s)).coins).toBe(1450);
  });
});

describe('world, shed and sprinklers', () => {
  it('requires buying the shed before buying structures', () => {
    const s = open();
    s.coins = 5000;
    expect(R.buyDevice(s, 'sprinkler')).toBe(false);
    expect(R.buyShed(s)).toBe(true);
    expect(R.buyDevice(s, 'sprinkler')).toBe(true);
    expect(s.devices).toHaveLength(1);
  });

  it('sprinklers water a circle grid of radius 3 in each direction', () => {
    const s = open();
    s.coins = 5000;
    R.buyShed(s);
    R.buyDevice(s, 'sprinkler');
    s.devices[0].at = { gx: 10, gy: 8 };
    const cov = R.coveredPlots(s);
    expect(cov.has(plotKey(13, 8))).toBe(true); // +3 east
    expect(cov.has(plotKey(7, 8))).toBe(true);  // -3 west
    expect(cov.has(plotKey(10, 11))).toBe(true); // +3 south
    expect(cov.has(plotKey(10, 5))).toBe(true); // -3 north
    expect(cov.has(plotKey(13, 11))).toBe(false); // corner outside circle
    expect(cov.has(plotKey(14, 8))).toBe(false); // 4 away
  });

  it('darkens only after midday', () => {
    expect(skyTint(0.3)[3]).toBe(0);
    expect(skyTint(0.75)[3]).toBeCloseTo(0.24);
    expect(skyTint(1)[3]).toBeCloseTo(0.5);
  });

  it('limits harvests to the basket size', () => {
    const s = open();
    const key = plotKey(10, 6);
    R.digPlots(s, [{ gx: 10, gy: 6 }]);
    R.plant(s, key, 0);
    s.plots[key]!.progress = 1;
    s.crate[0] = [R.basketSize(s), 0];
    expect(R.tend(s, key, false)).toBeNull();
    expect(W.prompt(s, { kind: 'plot', key, gx: 10, gy: 6 }, { kind: 'hands' }, false)?.label).toBe('Inventory full');
  });
});
