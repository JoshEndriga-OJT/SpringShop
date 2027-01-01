import './style.css';
import { AWARDS, DAY_SECONDS, UPGRADES, UPGRADE_IDS, WEATHER, type DeviceType, type PriceLevel, type UpgradeId, type Weather } from './game/data';
import * as R from './game/rules';
import { parseSave, refundFor, SAVE_KEY } from './game/save';
import { newGame, type DecorId, type Device, type State } from './game/state';
import * as W from './game/world';
import { isMuted, play, toggleMute, type Sound } from './ui/audio';
import { createInput, type Command } from './ui/input';
import { drawScene, WALK_SECONDS, walkerX, type Scene } from './ui/scene';
import * as V from './ui/views';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const dayDialog = $<HTMLDialogElement>('day-dialog');
const panel = $<HTMLDialogElement>('panel');
const canvas = $<HTMLCanvasElement>('world');
const ctx = canvas.getContext('2d')!;
const rng = Math.random;

type Panel =
  | { kind: 'house' | 'shed' | 'guide' | 'stall' | 'menu' | 'settings' | 'help' | 'achievements' }
  | { kind: 'order'; id: number; remote: boolean };

let state: State | null = null;
let inMenu = true;
let openKind: Panel | null = null;
let toastTimer = 0;
let saveFailed = false;
let busy = 0;
let houseTab: V.HouseTab = 'seeds';
/** Structure currently being placed/moved, and where to put it back if canceled. */
let placing: { id: number; from: Device['at'] } | null = null;
/** Decoration currently being moved, and where to put it back if canceled. */
let placingDecor: { id: DecorId; from: { gx: number; gy: number } } | null = null;
let autoOpened: 'house' | 'stall' | 'shed' | null = null;
let zoom = 1;
let dayTransition: { night: boolean; elapsed: number; duration: number } | null = null;
let bannerTimer = 0;

const clampZoom = (z: number): number => Math.min(3, Math.max(1, Math.round(z * 100) / 100));

const scene: Scene = {
  player: { ...W.SPAWN },
  facing: 'down',
  moving: false,
  time: 0,
  target: null,
  helper: { ...W.HELPER_HOME, key: null, action: null, work: 0, moving: false, carrying: null },
  walkers: [],
  passers: [],
  car: null,
  slots: new Map(),
  orderWalk: new Map(),
  ghost: null,
  digPreview: [],
  digging: null,
  transitionTint: null,
  holdingCan: false,
};

function resetScene(): void {
  scene.player = { ...W.SPAWN };
  scene.facing = 'down';
  scene.walkers = [];
  scene.passers = [];
  scene.car = null;
  scene.slots.clear();
  scene.orderWalk.clear();
  scene.helper = { ...W.HELPER_HOME, key: null, action: null, work: 0, moving: false, carrying: null };
  busy = 0;
  placing = null;
  placingDecor = null;
  scene.ghost = null;
  scene.digPreview = [];
  scene.digging = null;
  scene.transitionTint = null;
  scene.holdingCan = false;
  autoOpened = null;
  dayTransition = null;
  $('day-banner').classList.remove('show');
}

function showDayBanner(s: State): void {
  const el = $('day-banner');
  if (s.upgrades.weather) {
    const w = WEATHER[s.weather];
    const next = s.forecast.slice(0, 2).map((f, i) => `Day ${s.day + i + 1}: ${WEATHER[f].icon}`).join(' · ');
    el.innerHTML = `Day ${s.day}<small>${w.icon} ${w.name} · ${next}</small>`;
  } else {
    el.textContent = `Day ${s.day}`;
  }
  el.classList.add('show');
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => el.classList.remove('show'), 2600);
}

function startDayTransition(s: State, night: boolean): void {
  // Position gardener at the house door so they walk out at the start of every day.
  scene.player = { x: W.HOUSE.x + W.HOUSE.w / 2, y: W.HOUSE.y + W.HOUSE.h + 2 };
  scene.facing = 'down';
  autoOpened = 'house'; // Don't immediately pop open the House modal while walking out.
  dayTransition = { night, elapsed: 0, duration: night ? 2.1 : 1.0 };
  showDayBanner(s);
}

/** Replaces markup only when it changes, so taps and focus aren't lost. */
const cache = new Map<string, string>();
function html(el: HTMLElement, markup: string): void {
  if (cache.get(el.id) === markup) return;
  cache.set(el.id, markup);
  el.innerHTML = markup;
}

function toast(message: string): void {
  const el = $('toast');
  (panel.open ? panel : dayDialog.open ? dayDialog : $('app')).append(el);
  el.textContent = message;
  el.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200);
}

function save(): void {
  if (!state) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    saveFailed = false;
  } catch (error) {
    console.error('Save failed', error);
    if (!saveFailed) toast('Could not save. Export your save from the menu.');
    saveFailed = true;
  }
}

function load(): void {
  let text: string | null = null;
  try {
    text = localStorage.getItem(SAVE_KEY);
    if (text) {
      state = parseSave(text);
      const refund = refundFor(text);
      if (refund) {
        save();
        toast(`Old watering gear was removed. ${refund} coins refunded.`);
      }
    }
  } catch (error) {
    console.error('Load failed', error);
    let message = 'Saving is blocked in this browser, so progress will be lost.';
    if (text) {
      message = 'Your save is damaged and could not be loaded. A backup copy was kept.';
      try {
        localStorage.setItem(`${SAVE_KEY}.backup`, text);
      } catch (backupError) {
        console.error('Backup failed', backupError);
        message = 'Your save is damaged and could not be loaded.';
      }
    }
    $('save-error').textContent = message;
    $('save-error').hidden = false;
  }
}

const playing = (): boolean => !!state && !inMenu && !panel.open && !dayDialog.open && state.phase === 'day' && !dayTransition;

const FACING = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

function seat(s: State): void {
  for (const id of scene.slots.keys()) {
    if (!s.orders.some((o) => o.id === id)) {
      scene.slots.delete(id);
      scene.orderWalk.delete(id);
    }
  }
  for (const o of s.orders) {
    if (!scene.slots.has(o.id)) {
      const used = new Set(scene.slots.values());
      let slot = 0;
      for (let i = 0; i < W.SPOTS.length; i++) {
        if (!used.has(i)) { slot = i; break; }
      }
      scene.slots.set(o.id, slot);
      // Left-side slots (0..2) walk in from left edge; right-side slots (3..5) walk in from right edge.
      const dir: 1 | -1 = slot < 3 ? 1 : -1;
      scene.orderWalk.set(o.id, { x: dir === 1 ? -16 : W.WORLD.w + 16, dir });
    }
  }
}

function render(): void {
  $('menu').hidden = !inMenu;
  $('game').hidden = inMenu;
  $('continue').hidden = !state;
  const s = state;
  if (!s || inMenu) {
    if (dayDialog.open) dayDialog.close();
    return;
  }

  html($('coins'), V.coin(s.coins));
  const w = WEATHER[s.weather];
  html($('status'), s.upgrades.weather ? `Day ${s.day} <span title="${w.name}">${w.icon}</span>` : `Day ${s.day}`);
  const hasClock = s.upgrades.clock > 0;
  $('dial').hidden = !hasClock;
  if (hasClock) {
    const dayUsed = s.phase === 'day' ? 1 - s.timeLeft / DAY_SECONDS : s.phase === 'evening' ? 1 : 0;
    ($('dial').firstElementChild as HTMLElement).style.transform = `rotate(${Math.round(dayUsed * 180)}deg)`;
    $('dial').setAttribute('aria-label', dayUsed < 0.5 ? 'Morning' : dayUsed < 0.75 ? 'Afternoon' : 'Evening');
  }
  html($('hint'), V.hint(s));
  html($('orderlist'), V.orderList(s));
  html($('hotbar'), V.hotbar(s));

  const digList = s.held.kind === 'shovel' ? W.digTiles(s, scene.player, FACING[scene.facing]) : [];
  const prompt = W.prompt(s, scene.target, digList.length > 0);
  const button = $<HTMLButtonElement>('interact');
  const heldDev = heldDevice();
  const isMovingSomething = !!heldDev || !!placingDecor;
  const decorOk = placingDecor ? W.canPlaceDevice(s, -1, W.ghostSpot(scene.player, FACING[scene.facing]).gx, W.ghostSpot(scene.player, FACING[scene.facing]).gy) : false;
  html(button, isMovingSomething ? 'Place' : scene.digging ? 'Digging…' : prompt ? prompt.label : '…');
  button.disabled = heldDev ? !placeTarget(s, heldDev).ok : placingDecor ? !decorOk : !!scene.digging || !prompt?.enabled;

  const move = $<HTMLButtonElement>('move');
  move.hidden = !isMovingSomething;
  html(move, 'Cancel');

  const dropBtn = $<HTMLButtonElement>('drop');
  dropBtn.hidden = isMovingSomething || s.held.kind === 'hands';
  $('hotbar').hidden = isMovingSomething;

  if (s.phase !== 'evening') {
    if (dayDialog.open) dayDialog.close();
  } else {
    html($('day-body'), V.evening(s));
    if (!dayDialog.open && !panel.open) dayDialog.showModal();
  }
  if (panel.open && openKind) {
    const k = openKind;
    const views = {
      house: () => V.house(s, houseTab),
      shed: () => V.shed(s),
      guide: () => V.guide(s),
      stall: () => V.stall(s),
      menu: () => V.menu(),
      settings: () => V.settings(s, isMuted()),
      help: () => V.help(s),
      achievements: () => V.achievements(s),
    };
    html($('panel-body'), k.kind === 'order' ? V.order(s, k.id, k.remote) : views[k.kind]());
    const closeBtn = panel.querySelector<HTMLButtonElement>(':scope > [data-act="close"]');
    if (closeBtn) closeBtn.hidden = k.kind === 'menu';
  }
}

const heldDevice = (): Device | undefined => (placing ? state?.devices.find((d) => d.id === placing!.id) : undefined);

function placeTarget(s: State, d: Device): { gx: number; gy: number; ok: boolean } {
  const { gx, gy } = W.ghostSpot(scene.player, FACING[scene.facing]);
  return { gx, gy, ok: W.canPlaceDevice(s, d.id, gx, gy) };
}

function startPlacing(s: State, id: number): void {
  const d = s.devices.find((x) => x.id === id);
  if (!d) return;
  cancelPlacing();
  placing = { id, from: d.at };
  d.at = null;
  play('tap');
}

function cancelPlacing(): void {
  const d = heldDevice();
  if (d && placing) d.at = placing.from;
  placing = null;
  if (placingDecor && state) {
    state.decorPos[placingDecor.id] = placingDecor.from;
    placingDecor = null;
  }
}

function openPanel(next: Panel): void {
  openKind = next;
  cache.delete('panel-body');
  $('panel-body').scrollTop = 0;
  input.reset();
  if (dayDialog.open) dayDialog.close();
  if (!panel.open) panel.showModal();
  render();
  focusMove(0);
}

function announce(events: R.GameEvent[]): void {
  for (const e of events) {
    if (e.type === 'award') {
      const a = AWARDS.find((x) => x.id === e.id)!;
      toast(a.id === 'master' ? '👑 Master Gardener! You completed Spring Shop. Keep playing as long as you like.' : `🏆 ${a.name}: +${a.reward} coins`);
      play('unlock');
    } else if (e.type === 'customer') {
      scene.walkers.push({ x: -12, age: 0, flower: e.flower, text: e.bought ? `+${e.coins}` : 'Pricey!', look: Math.floor(rng() * 20) });
      if (e.bought) play('coin');
    } else if (e.type === 'dayEnd') {
      cancelPlacing();
      scene.digging = null;
      scene.slots.clear();
      scene.orderWalk.clear();
      scene.passers = [];
      scene.car = null;
      panel.close();
      input.reset();
      play('unlock');
    }
  }
}

function done(ok: unknown, sound: Sound, fail = ''): void {
  if (ok) {
    play(sound);
    save();
  } else if (fail) toast(fail);
}

const POOR = 'Not enough coins.';

function dropCurrentItem(): void {
  const s = state;
  if (!s || !playing() || placing || s.held.kind === 'hands') return;
  const spot = W.frontTile(scene.player, FACING[scene.facing]);
  if (!W.canDropAt(s, spot.gx, spot.gy)) {
    toast("Can't drop on a plot, water, or structure.");
    return;
  }
  if (R.dropHeldItem(s, spot.gx, spot.gy)) {
    done(true, 'tap');
    toast('Dropped item.');
    render();
  }
}

function startDigging(s: State): boolean {
  const tiles = W.digTiles(s, scene.player, FACING[scene.facing]);
  if (!tiles.length) return false;
  const duration = R.shovelSpeed(s);
  scene.digging = { tiles, elapsed: 0, duration };
  busy = duration;
  play('tap');
  return true;
}

function interact(): void {
  const s = state;
  const t = scene.target;
  if (!s || busy > 0 || !playing()) return;
  const heldDev = heldDevice();
  if (heldDev) {
    const spot = placeTarget(s, heldDev);
    if (!spot.ok) return;
    heldDev.at = { gx: spot.gx, gy: spot.gy };
    placing = null;
    done(true, 'plant');
    return render();
  }
  if (placingDecor) {
    const { gx, gy } = W.ghostSpot(scene.player, FACING[scene.facing]);
    if (!W.canPlaceDevice(s, -1, gx, gy)) return;
    s.decorPos[placingDecor.id] = { gx, gy };
    placingDecor = null;
    done(true, 'plant');
    return render();
  }
  if (!t) {
    if (s.held.kind === 'shovel') startDigging(s);
    return render();
  }
  if (t.kind === 'house') return openPanel({ kind: 'house' });
  if (t.kind === 'shed') return openPanel({ kind: 'shed' });
  if (t.kind === 'device') {
    if (s.held.kind === 'hands') {
      startPlacing(s, t.id);
      render();
    }
    return;
  }
  if (t.kind === 'decor') {
    if (s.held.kind === 'hands') {
      cancelPlacing();
      placingDecor = { id: t.id, from: W.decorAt(s, t.id) };
      play('tap');
      render();
    }
    return;
  }
  if (t.kind === 'drop') {
    done(R.pickUpDrop(s, t.id), 'pop');
    return render();
  }
  if (t.kind === 'water') {
    if (s.held.kind === 'can') done(R.fillCan(s), 'water');
    return render();
  }
  if (t.kind === 'stall') return openPanel({ kind: 'stall' });
  if (t.kind === 'order') {
    const order = s.orders.find((o) => o.id === t.id);
    if (!order || !R.canFill(s, order)) return openPanel({ kind: 'order', id: t.id, remote: false });
    done(R.fillOrder(s, t.id), 'coin');
  } else {
    const p = s.plots[t.key];
    if (!p) {
      if (s.held.kind === 'seed') {
        done(R.plant(s, t.key), 'plant', 'No seeds left.');
        busy = s.upgrades.clip ? 0.18 : 0.35;
      } else if (s.held.kind === 'shovel') {
        startDigging(s);
      }
    } else {
      const e = R.tend(s, t.key);
      if (!e) return;
      done(e, e.type === 'water' ? 'water' : 'pop');
      busy = s.upgrades.clip ? 0.18 : 0.35;
    }
  }
  announce(R.claimAwards(s));
  render();
}

const HOUSE_TABS: readonly V.HouseTab[] = ['seeds', 'upgrades'];

function cycleHouseTab(step: number): void {
  houseTab = HOUSE_TABS[(HOUSE_TABS.indexOf(houseTab) + step + HOUSE_TABS.length) % HOUSE_TABS.length];
  play('tap');
  $('panel-body').scrollTop = 0;
  render();
  focusMove(0);
}

function focusMove(step: number): void {
  const root = panel.open ? panel : dayDialog.open ? dayDialog : $('menu');
  const list = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => !b.hidden);
  if (!list.length) return;
  const at = list.indexOf(document.activeElement as HTMLButtonElement);
  if (step === 0) list[at >= 0 ? at : 0].focus();
  else list[at < 0 ? 0 : (at + step + list.length) % list.length].focus();
}

function command(c: Command): void {
  if (playing()) {
    if (c === 'interact') interact();
    else if (c === 'drop') dropCurrentItem();
    else if (c === 'back') cancelPlacing();
  } else if (c === 'up') focusMove(-1);
  else if (c === 'down') focusMove(1);
  else if (c === 'prevSeed' && panel.open && openKind?.kind === 'house') cycleHouseTab(-1);
  else if (c === 'nextSeed' && panel.open && openKind?.kind === 'house') cycleHouseTab(1);
  else if (c === 'back') panel.close();
  else if (c === 'interact') {
    const el = document.activeElement;
    if (el instanceof HTMLButtonElement) el.click();
    else focusMove(1);
  }
}

const input = createInput($('stick'), $('knob'), command, playing);

const actions: Record<string, (s: State, arg: string) => void> = {
  stock: (s) => done(R.stockHeldStall(s), 'tap', 'The stall is full.'),
  stockAll: (s) => done(R.stockAllHeld(s), 'tap', 'Nothing to add, or the stall is full.'),
  unstock: (s, arg) => done(R.unstock(s, Number(arg)), 'tap', 'Empty hands first (or hold same flower).'),
  quick: (s) => done(R.quickSellHeld(s), 'coin'),
  price: (s, arg) => { s.price = arg as PriceLevel; done(true, 'tap'); },
  fill: (s, arg) => { done(R.fillOrder(s, Number(arg)), 'coin'); panel.close(); },
  skip: (s, arg) => { done(R.skipOrder(s, Number(arg)), 'tap'); panel.close(); },
  open: (s) => {
    if (R.openShop(s)) {
      play('unlock');
      save();
      (document.activeElement as HTMLElement | null)?.blur();
      startDayTransition(s, false);
    }
  },
  sleep: (s) => {
    if (R.sleep(s, rng)) {
      R.openShop(s);
      play('unlock');
      save();
      (document.activeElement as HTMLElement | null)?.blur();
      startDayTransition(s, true);
    }
  },
  buySeed: (s, arg) => {
    const wasHolding = s.held.kind !== 'hands';
    const ok = R.buySeed(s, Number(arg));
    done(ok, 'coin', POOR);
    if (ok && wasHolding && s.held.kind !== 'seed') toast('Hands full — pack dropped by the house door.');
  },
  buyFlower: (s) => done(R.buyFlower(s), 'unlock', POOR),
  buyShed: (s) => {
    const ok = R.buyShed(s);
    done(ok, 'unlock', POOR);
    if (ok) toast('Garden Shed built! Walk right of the house to open it.');
  },
  buyDevice: (s, arg) => {
    const ok = R.buyDevice(s, arg as DeviceType);
    done(ok, 'unlock', POOR);
    if (ok) toast('Stored in the Shed. Press Place to put it on the grid.');
  },
  place: (s, arg) => {
    if (s.phase !== 'day') return toast('Open the shop first, then place it.');
    panel.close();
    startPlacing(s, Number(arg));
  },
  buyUp: (s, arg) => done(R.buyUpgrade(s, arg as UpgradeId), 'unlock', POOR),
  devCoins: (s, arg) => {
    const delta = Number(arg);
    s.coins = Math.max(0, s.coins + delta);
    done(true, 'coin');
    toast(`${delta >= 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('en-US')} coins`);
  },
  devWeather: (s, arg) => {
    s.weather = arg as Weather;
    if (s.weather === 'rain' && s.phase === 'day') R.waterAll(s);
    done(true, 'tap');
    toast(`Weather set to ${WEATHER[s.weather].name}.`);
  },
  devMaxUpgrades: (s) => {
    for (const id of UPGRADE_IDS) s.upgrades[id] = UPGRADES[id].prices.length;
    s.shed = true;
    done(true, 'unlock');
    toast('All upgrades maxed & Shed unlocked.');
  },
  devResetUpgrades: (s) => {
    for (const id of UPGRADE_IDS) s.upgrades[id] = 0;
    s.shed = false;
    s.decorPos = {};
    done(true, 'tap');
    toast('All upgrades and Shed reset.');
  },
  devUnlockAll: (s) => {
    s.unlocked = 10;
    done(true, 'unlock');
    toast('All 10 flowers unlocked.');
  },
  devRefillCan: (s) => { s.water = R.canSize(s); done(true, 'water'); toast('Watering can refilled.'); },
  devEndDay: (s) => {
    panel.close();
    R.endDay(s);
    announce([{ type: 'dayEnd' }]);
    save();
  },
  devResetAll: () => {
    if (!confirm('Reset all progress and start over?')) return;
    panel.close();
    state = newGame();
    R.openShop(state);
    resetScene();
    startDayTransition(state, false);
    save();
  },
};

document.addEventListener('click', (event) => {
  const el = (event.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act!;
  const arg = el.dataset.arg ?? '';

  if (act === 'newGame') {
    if (state && !confirm('Start over? This replaces your current progress.')) return;
    state = newGame();
    R.openShop(state);
    inMenu = false;
    resetScene();
    startDayTransition(state, false);
    save();
  } else if (act === 'continue') {
    inMenu = false;
    if (state && state.phase === 'morning') {
      R.openShop(state);
      startDayTransition(state, false);
      save();
    }
  }
  else if (act === 'menu') { cancelPlacing(); panel.close(); inMenu = true; input.reset(); save(); }
  else if (act === 'mute') { toggleMute(); play('tap'); }
  else if (act === 'burger') return openPanel({ kind: 'menu' });
  else if (act === 'settings' || act === 'help' || act === 'achievements') return openPanel({ kind: act });
  else if (act === 'showOrder') return openPanel({ kind: 'order', id: Number(arg), remote: true });
  else if (act === 'guide' || act === 'house' || act === 'shed') return openPanel({ kind: act });
  else if (act === 'houseTab') { houseTab = arg as V.HouseTab; play('tap'); $('panel-body').scrollTop = 0; }
  else if (act === 'close') panel.close();
  else if (act === 'zoomIn') { zoom = clampZoom(zoom + 0.5); play('tap'); }
  else if (act === 'zoomOut') { zoom = clampZoom(zoom - 0.5); play('tap'); }
  else if (act === 'export') exportSave();
  else if (act === 'import') $('import').click();
  else if (state) actions[act]?.(state, arg);

  if (state) announce(R.claimAwards(state));
  render();
});

$('interact').addEventListener('pointerdown', (e) => { e.preventDefault(); interact(); });
$('drop').addEventListener('pointerdown', (e) => { e.preventDefault(); dropCurrentItem(); });
$('move').addEventListener('pointerdown', (e) => { e.preventDefault(); cancelPlacing(); save(); render(); });
$('interact').addEventListener('click', (e) => { if (e.detail === 0) interact(); });
$('drop').addEventListener('click', (e) => { if (e.detail === 0) dropCurrentItem(); });
$('move').addEventListener('click', (e) => { if (e.detail === 0) { cancelPlacing(); save(); render(); } });

dayDialog.addEventListener('cancel', (e) => e.preventDefault());
dayDialog.addEventListener('close', () => render());
panel.addEventListener('close', () => { openKind = null; render(); });

function exportSave(): void {
  if (!state) return toast('Nothing to export yet.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  link.download = `spring-shop-day-${state.day}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$<HTMLInputElement>('import').addEventListener('change', async (event) => {
  const el = event.target as HTMLInputElement;
  const file = el.files?.[0];
  el.value = '';
  if (!file) return;
  try {
    if (file.size > 100_000) throw new Error('File too large');
    const imported = parseSave(await file.text());
    if (state && !confirm('Replace your current progress with this save?')) return;
    state = imported;
    resetScene();
    save();
    toast('Save imported.');
  } catch (error) {
    console.error('Import failed', error);
    toast('That file is not a valid Spring Shop save.');
  }
  render();
});

function draw(s: State): void {
  const { clientWidth: cw, clientHeight: ch } = canvas;
  if (!cw || !ch) return;
  const baseScale = Math.max(2, Math.min(cw / 260, ch / 170));
  const scale = Math.max(2, Math.min(8, baseScale * zoom));
  const vw = Math.ceil(cw / scale);
  const vh = Math.ceil(ch / scale);
  if (canvas.width !== vw || canvas.height !== vh) {
    canvas.width = vw;
    canvas.height = vh;
  }
  ctx.imageSmoothingEnabled = false;
  const follow = (at: number, view: number, size: number, extra: number) =>
    view >= size + extra ? (size + extra - view) / 2 : Math.min(size + extra - view, Math.max(0, at - view / 2));
  const camX = Math.round(follow(scene.player.x, vw, W.WORLD.w, 0));
  const camY = Math.round(follow(scene.player.y, vh, W.WORLD.h, Math.ceil(110 / scale)));
  ctx.setTransform(1, 0, 0, 1, -camX, -camY);
  const spot = scene.target && W.spots(s, scene.slots).find((x) => JSON.stringify(x.target) === JSON.stringify(scene.target));
  drawScene(ctx, s, scene, spot ? spot.rect : null);
}

// Two-finger pinch-to-zoom on mobile and wheel zoom on desktop.
const touchPts = new Map<number, { x: number; y: number }>();
let pinchDist = 0;
const ptDist = () => {
  const [a, b] = [...touchPts.values()];
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
};
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size === 2) pinchDist = ptDist();
});
canvas.addEventListener('pointermove', (e) => {
  if (!touchPts.has(e.pointerId)) return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size === 2) {
    const next = ptDist();
    if (pinchDist > 0 && next > 0) zoom = clampZoom(zoom * (next / pinchDist));
    pinchDist = next;
  }
});
const endTouch = (e: PointerEvent) => {
  touchPts.delete(e.pointerId);
  if (touchPts.size < 2) pinchDist = 0;
};
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(ev, endTouch);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = clampZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
}, { passive: false });

let last = performance.now();
let sinceSave = 0;
let passerIn = 2;
let carIn = 8;
const CAR_COLORS = ['#e8506e', '#5b8def', '#ffd95c', '#2fb589', '#c7b8ff'];
function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const direction = input.poll();
  const s = state;
  if (s && !inMenu) {
    scene.moving = false;
    if (dayTransition) {
      scene.time += dt;
      dayTransition.elapsed += dt;
      const t = dayTransition.elapsed;
      const nightDur = dayTransition.night ? 1.1 : 0;
      if (t < nightDur) {
        // Quick night -> sunrise -> clear morning fade.
        const p = t / nightDur;
        if (p < 0.5) {
          const k = p * 2;
          scene.transitionTint = [20 + 220 * k, 16 + 110 * k, 70 - 20 * k, 0.72 - 0.32 * k];
        } else {
          const k = (p - 0.5) * 2;
          scene.transitionTint = [240, 126 + 90 * k, 50 + 80 * k, 0.4 * (1 - k)];
        }
      } else {
        scene.transitionTint = null;
        const walkStartY = W.HOUSE.y + W.HOUSE.h + 2;
        const walkEndY = walkStartY + 26;
        const wp = Math.min(1, (t - nightDur) / 1.0);
        scene.player = { x: W.HOUSE.x + W.HOUSE.w / 2, y: walkStartY + (walkEndY - walkStartY) * wp };
        scene.facing = 'down';
        scene.moving = wp < 1;
      }
      if (t >= dayTransition.duration) {
        dayTransition = null;
        scene.transitionTint = null;
        scene.moving = false;
      }
    } else if (playing()) {
      scene.time += dt;
      busy = Math.max(0, busy - dt);
      if (scene.digging) {
        scene.digging.elapsed += dt;
        if (scene.digging.elapsed >= scene.digging.duration) {
          const { tiles } = scene.digging;
          scene.digging = null;
          done(R.digPlots(s, tiles), 'plant');
          announce(R.claimAwards(s));
        }
      }
      if (busy === 0 && (direction.x || direction.y)) {
        const rainSlow = s.weather === 'rain' && !s.upgrades.raincoat ? 0.68 : 1;
        const speed = 58 * (1 + 0.15 * s.upgrades.boots) * rainSlow * dt;
        const next = W.move(scene.player, direction.x * speed, direction.y * speed, W.solids(s));
        scene.moving = next.x !== scene.player.x || next.y !== scene.player.y;
        scene.player = next;
        scene.facing = Math.abs(direction.x) > Math.abs(direction.y)
          ? (direction.x < 0 ? 'left' : 'right')
          : (direction.y < 0 ? 'up' : 'down');
      }
      // A placed pump tops the can up on the way past.
      const pumped = s.devices.some((d) => {
        if (d.type !== 'pump' || !d.at) return false;
        const center = W.tileCenter(d.at.gx, d.at.gy);
        return Math.hypot(center.x - scene.player.x, center.y - scene.player.y) < 24;
      });
      if (pumped && R.fillCan(s)) play('water');
      announce([...R.tick(s, dt, rng), ...R.claimAwards(s)]);
      if (s.upgrades.bot) {
        const job = W.moveHelper(s, scene.helper, dt);
        if (job) {
          if (job.action === 'stock') {
            if (scene.helper.carrying !== null && R.helperStock(s, scene.helper.carrying)) {
              play('tap');
              save();
            }
            scene.helper.carrying = null;
          } else if (job.action === 'harvest') {
            const flower = R.helperHarvest(s, job.key);
            if (flower !== null) {
              scene.helper.carrying = flower;
              play('pop');
              save();
            }
          } else if (job.action === 'plant') {
            if (R.helperPlant(s, job.key)) {
              play('plant');
              save();
            }
          } else if (R.tend(s, job.key, true)) {
            play(job.action === 'water' ? 'water' : 'pop');
            save();
          }
        }
      }
      for (const w of scene.walkers) {
        w.age += dt;
        w.x = walkerX(w.age);
      }
      scene.walkers = scene.walkers.filter((w) => w.age < WALK_SECONDS);

      // Walk newly-arrived special order customers from left/right edge to their spot in line.
      for (const [id, walk] of scene.orderWalk.entries()) {
        const slot = scene.slots.get(id);
        if (slot === undefined) {
          scene.orderWalk.delete(id);
          continue;
        }
        const targetX = W.SPOTS[slot].x;
        const step = 38 * dt;
        if (Math.abs(targetX - walk.x) <= step) {
          scene.orderWalk.delete(id);
        } else {
          walk.x += (targetX > walk.x ? 1 : -1) * step;
        }
      }

      // Ambient walking/running people along the sidewalk below waiting customers.
      passerIn -= dt;
      if (passerIn <= 0 && scene.passers.length < 4) {
        const dir: 1 | -1 = rng() < 0.5 ? 1 : -1;
        const running = rng() < 0.3;
        scene.passers.push({
          x: dir === 1 ? -14 : W.WORLD.w + 14,
          dir,
          speed: running ? 48 + rng() * 14 : 22 + rng() * 10,
          look: Math.floor(rng() * 20),
          state: 'walk',
          lookFor: 0,
          checkAt: !running && rng() < 0.65 ? 172 + rng() * 56 : -999,
          note: '',
        });
        passerIn = 2.5 + rng() * 3.5;
      }
      for (const p of scene.passers) {
        if (p.state === 'walk') {
          p.x += p.dir * p.speed * dt;
          if (p.checkAt > 0 && Math.abs(p.x - p.checkAt) < 4) {
            p.state = 'look';
            p.lookFor = 1.2 + rng() * 1.4;
            const hasStock = R.total(s.stall) > 0;
            if (hasStock && rng() < 0.45) {
              // Occasionally a passerby likes what they see and buys something from the stall.
              const offered = s.stall.flatMap((st, i) => (R.count(st) > 0 ? [i] : []));
              const flower = offered[Math.floor(rng() * offered.length)];
              const coins = R.salePrice(s, flower);
              const st = s.stall[flower];
              if (st[1] > 0) st[1]--; else st[0]--;
              s.coins += coins;
              s.report.sales += coins;
              s.report.sold++;
              s.soldTotal++;
              p.note = `+${coins}`;
              play('coin');
            } else {
              p.note = hasStock ? (rng() < 0.5 ? 'Nice!' : 'Hmm...') : '';
            }
          }
        } else if (p.state === 'look') {
          p.lookFor -= dt;
          if (p.lookFor <= 0) {
            p.state = 'leave';
            p.note = '';
          }
        } else {
          p.x += p.dir * p.speed * dt;
        }
      }
      scene.passers = scene.passers.filter((p) => p.x > -24 && p.x < W.WORLD.w + 24);

      // Occasional car driving across the road (strictly one at a time).
      if (scene.car) {
        scene.car.x += scene.car.dir * scene.car.speed * dt;
        if (scene.car.x < -36 || scene.car.x > W.WORLD.w + 36) {
          scene.car = null;
          carIn = 11 + rng() * 10;
        }
      } else {
        carIn -= dt;
        if (carIn <= 0) {
          const dir: 1 | -1 = rng() < 0.5 ? 1 : -1;
          scene.car = {
            x: dir === 1 ? -28 : W.WORLD.w + 28,
            dir,
            speed: 105 + rng() * 35,
            color: CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)],
          };
        }
      }
      sinceSave += dt;
      if (sinceSave >= 2 || s.phase !== 'day') {
        sinceSave = 0;
        save();
      }
    }
    seat(s);
    scene.target = s.phase === 'day' ? W.nearest(scene.player, FACING[scene.facing], W.spots(s, scene.slots)) : null;
    const near = scene.target?.kind === 'house' || scene.target?.kind === 'stall' || scene.target?.kind === 'shed'
      ? scene.target.kind
      : null;
    if (near !== autoOpened) autoOpened = null;
    if (near && playing() && !placing && autoOpened !== near) {
      autoOpened = near;
      openPanel({ kind: near });
    }
    const heldDev = heldDevice();
    scene.ghost = heldDev && s.phase === 'day'
      ? { type: heldDev.type, ...placeTarget(s, heldDev) }
      : placingDecor && s.phase === 'day'
        ? { type: placingDecor.id, ...W.ghostSpot(scene.player, FACING[scene.facing]), ok: W.canPlaceDevice(s, -1, W.ghostSpot(scene.player, FACING[scene.facing]).gx, W.ghostSpot(scene.player, FACING[scene.facing]).gy) }
        : null;
    scene.digPreview = !heldDev && !placingDecor && !scene.digging && s.held.kind === 'shovel' && s.phase === 'day'
      ? W.digTiles(s, scene.player, FACING[scene.facing])
      : [];
    scene.holdingCan = s.held.kind === 'can';
    render();
    draw(s);
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => { if (document.hidden) { input.reset(); save(); } });
window.addEventListener('pagehide', save);

load();
render();
requestAnimationFrame(frame);
