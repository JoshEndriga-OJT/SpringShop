import { describe, expect, it } from 'vitest';
import * as R from '../src/game/rules';
import { parseSave } from '../src/game/save';
import { newGame, type State } from '../src/game/state';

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
