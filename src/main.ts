import './style.css';
import { AWARDS, DAY_SECONDS, WEATHER, type DeviceType, type PriceLevel, type UpgradeId } from './game/data';
import * as R from './game/rules';
import { parseSave, refundFor, SAVE_KEY } from './game/save';
import { GRASS_FLOWER, newGame, type Device, type HeldItem, type State } from './game/state';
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
  | { kind: 'house' | 'shed' | 'guide' | 'stall' | 'bag' | 'menu' }
  | { kind: 'order'; id: number; remote: boolean };

let state: State | null = null;
let held: HeldItem = { kind: 'shovel' };
let inMenu = true;
let openKind: Panel | null = null;
let toastTimer = 0;
let saveFailed = false;
let busy = 0;
let houseTab: V.HouseTab = 'seeds';
/** Structure being placed from the Shed, and where to put it back if canceled. */
let placing: { id: number; from: Device['at'] } | null = null;
let autoOpened: 'house' | 'stall' | 'shed' | null = null;
let zoom = 1;

const clampZoom = (z: number): number => Math.min(3, Math.max(1, Math.round(z * 100) / 100));

const scene: Scene = {
  player: { ...W.SPAWN },
  facing: 'down',
  moving: false,
  time: 0,
  target: null,
  helper: { ...W.HELPER_HOME, key: null },
  walkers: [],
  slots: new Map(),
  ghost: null,
  digPreview: [],
  holdingCan: false,
};

function resetScene(): void {
  scene.player = { ...W.SPAWN };
  scene.facing = 'down';
  scene.walkers = [];
  scene.slots.clear();
  scene.helper = { ...W.HELPER_HOME, key: null };
  busy = 0;
  placing = null;
  scene.ghost = null;
  scene.digPreview = [];
  scene.holdingCan = false;
  autoOpened = null;
  held = { kind: 'shovel' };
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

const playing = (): boolean => !!state && !inMenu && !panel.open && !dayDialog.open && state.phase === 'day';

const FACING = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

function hotbarItems(s: State): HeldItem[] {
  const list: HeldItem[] = [{ kind: 'hands' }, { kind: 'shovel' }, { kind: 'can' }];
  s.seeds.forEach((qty, i) => { if (qty > 0) list.push({ kind: 'seed', flower: i }); });
  if (s.grassSeeds > 0) list.push({ kind: 'seed', flower: GRASS_FLOWER });
  return list;
}

function ensureValidHeld(s: State): void {
  if (held.kind === 'seed' && R.seedCount(s, held.flower) <= 0) held = { kind: 'hands' };
}

/** Gives each waiting order a free place to stand. */
function seat(s: State): void {
  for (const id of scene.slots.keys()) if (!s.orders.some((o) => o.id === id)) scene.slots.delete(id);
  for (const o of s.orders) {
    if (!scene.slots.has(o.id)) scene.slots.set(o.id, [...scene.slots.values()].includes(0) ? 1 : 0);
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
  ensureValidHeld(s);

  html($('coins'), V.coin(s.coins));
  const w = WEATHER[s.weather];
  html($('status'), `Day ${s.day} <span title="${w.name}">${w.icon}</span>`);
  const dayUsed = s.phase === 'day' ? 1 - s.timeLeft / DAY_SECONDS : s.phase === 'evening' ? 1 : 0;
  ($('dial').firstElementChild as HTMLElement).style.transform = `rotate(${Math.round(dayUsed * 180)}deg)`;
  $('dial').setAttribute('aria-label', dayUsed < 0.5 ? 'Morning' : dayUsed < 0.75 ? 'Afternoon' : 'Evening');
  html($('hint'), V.hint(s));
  html($('orderlist'), V.orderList(s));
  html($('bag'), `🎒<small>${R.total(s.crate)}/${R.basketSize(s)}</small>`);
  html($('hotbar'), V.hotbar(s, held));

  const digList = held.kind === 'shovel' ? W.digTiles(s, scene.player, FACING[scene.facing]) : [];
  const prompt = W.prompt(s, scene.target, held, digList.length > 0);
  const button = $<HTMLButtonElement>('interact');
  const heldDev = heldDevice();
  html(button, heldDev ? 'Place' : prompt ? prompt.label : '…');
  button.disabled = heldDev ? !placeTarget(s, heldDev).ok : !prompt?.enabled;

  const move = $<HTMLButtonElement>('move');
  move.hidden = !heldDev;
  html(move, 'Cancel');

  const dropBtn = $<HTMLButtonElement>('drop');
  dropBtn.hidden = !!heldDev || held.kind !== 'seed';
  $('hotbar').hidden = !!heldDev;

  if (s.phase === 'day') {
    if (dayDialog.open) dayDialog.close();
  } else {
    html($('day-body'), s.phase === 'morning' ? V.morning(s) : V.evening(s));
    if (!dayDialog.open && !panel.open) dayDialog.showModal();
  }
  if (panel.open && openKind) {
    const k = openKind;
    const views = {
      house: () => V.house(s, houseTab),
      shed: () => V.shed(s),
      guide: () => V.guide(s),
      stall: () => V.stall(s),
      bag: () => V.inventory(s),
      menu: () => V.menu(isMuted()),
    };
    html($('panel-body'), k.kind === 'order' ? V.order(s, k.id, k.remote) : views[k.kind]());
  }
}

const heldDevice = (): Device | undefined => (placing ? state?.devices.find((d) => d.id === placing!.id) : undefined);

/** Where the held structure from the Shed would snap on the grid right now. */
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
      panel.close();
      input.reset();
      play('unlock');
    }
  }
}

/** Plays the sound and saves only when the action did something. */
function done(ok: unknown, sound: Sound, fail = ''): void {
  if (ok) {
    play(sound);
    save();
  } else if (fail) toast(fail);
}

const POOR = 'Not enough coins.';

function dropHeldSeed(): void {
  const s = state;
  if (!s || !playing() || placing || held.kind !== 'seed') return;
  const spot = W.frontTile(scene.player, FACING[scene.facing]);
  if (R.dropSeedPack(s, held.flower, spot.gx, spot.gy)) {
    ensureValidHeld(s);
    done(true, 'tap');
    toast('Dropped seed pack.');
    render();
  }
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
  if (!t) {
    if (held.kind === 'shovel') {
      const tiles = W.digTiles(s, scene.player, FACING[scene.facing]);
      if (tiles.length) {
        done(R.digPlots(s, tiles), 'plant');
        busy = R.shovelSpeed(s);
      }
    }
    announce(R.claimAwards(s));
    return render();
  }
  if (t.kind === 'house') return openPanel({ kind: 'house' });
  if (t.kind === 'shed') return openPanel({ kind: 'shed' });
  if (t.kind === 'drop') {
    const flower = R.pickUpDrop(s, t.id);
    if (flower !== null) {
      held = { kind: 'seed', flower };
      done(true, 'pop');
    }
    return render();
  }
  if (t.kind === 'water') {
    done(R.fillCan(s), 'water');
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
      if (held.kind === 'seed') {
        done(R.plant(s, t.key, held.flower), 'plant', 'No seeds left.');
        ensureValidHeld(s);
        busy = s.upgrades.clip ? 0.18 : 0.35;
      } else if (held.kind === 'shovel') {
        const tiles = W.digTiles(s, scene.player, FACING[scene.facing]);
        if (tiles.length) {
          done(R.digPlots(s, tiles), 'plant');
          busy = R.shovelSpeed(s);
        }
      }
    } else {
      const e = R.tend(s, t.key, held.kind === 'can');
      if (!e) return;
      done(e, e.type === 'water' ? 'water' : 'pop');
      busy = s.upgrades.clip ? 0.18 : 0.35;
    }
  }
  announce(R.claimAwards(s));
  render();
}

function cycleHeld(step: number): void {
  if (!state || placing || !playing()) return;
  const items = hotbarItems(state);
  const idx = items.findIndex((it) =>
    it.kind === held.kind && (it.kind !== 'seed' || (held.kind === 'seed' && it.flower === held.flower)),
  );
  held = items[(Math.max(0, idx) + step + items.length) % items.length];
  play('tap');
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

/** Lets keyboard and controllers move through menu and dialog buttons. */
function focusMove(step: number): void {
  const root = panel.open ? panel : dayDialog.open ? dayDialog : $('menu');
  const list = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => !b.hidden);
  if (!list.length) return;
  const at = list.indexOf(document.activeElement as HTMLButtonElement);
  if (step === 0) list[at >= 0 ? at : 0].focus();
  else list[at < 0 ? 0 : (at + step + list.length) % list.length].focus();
}

function command(c: Command): void {
  if (inMenu && c === 'bag') return;
  if (c === 'bag' && panel.open && openKind?.kind === 'bag') panel.close();
  else if (playing()) {
    if (c === 'interact') interact();
    else if (c === 'drop') dropHeldSeed();
    else if (c === 'back') cancelPlacing();
    else if (c === 'bag') openPanel({ kind: 'bag' });
    else if (c === 'prevSeed') cycleHeld(-1);
    else if (c === 'nextSeed') cycleHeld(1);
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
  stock: (s, arg) => done(R.stockStall(s, Number(arg)), 'tap', 'The stall is full.'),
  stockAll: (s) => done(R.stockAll(s), 'tap', 'Nothing to add, or the stall is full.'),
  unstock: (s, arg) => done(R.unstock(s, Number(arg)), 'tap'),
  quick: (s, arg) => done(R.quickSell(s, Number(arg)), 'coin'),
  price: (s, arg) => { s.price = arg as PriceLevel; done(true, 'tap'); },
  fill: (s, arg) => { done(R.fillOrder(s, Number(arg)), 'coin'); panel.close(); },
  skip: (s, arg) => { done(R.skipOrder(s, Number(arg)), 'tap'); panel.close(); },
  open: (s) => { done(R.openShop(s), 'unlock'); (document.activeElement as HTMLElement | null)?.blur(); },
  sleep: (s) => done(R.sleep(s, rng), 'tap'),
  buySeed: (s, arg) => {
    const flower = Number(arg);
    const ok = R.buySeed(s, flower);
    done(ok, 'coin', POOR);
    if (ok) held = { kind: 'seed', flower };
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
  storeDevice: (s, arg) => done(R.storeDevice(s, Number(arg)), 'tap'),
  place: (s, arg) => {
    if (s.phase !== 'day') return toast('Open the shop first, then place it.');
    panel.close();
    startPlacing(s, Number(arg));
  },
  buyUp: (s, arg) => done(R.buyUpgrade(s, arg as UpgradeId), 'unlock', POOR),
  hold: (_s, arg) => {
    if (arg === 'hands' || arg === 'shovel' || arg === 'can') held = { kind: arg };
    else if (arg.startsWith('seed:')) held = { kind: 'seed', flower: Number(arg.slice(5)) };
    play('tap');
  },
  equipSeed: (_s, arg) => {
    held = { kind: 'seed', flower: Number(arg) };
    panel.close();
    play('tap');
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
    inMenu = false;
    resetScene();
    save();
  } else if (act === 'continue') inMenu = false;
  else if (act === 'menu') { cancelPlacing(); panel.close(); inMenu = true; input.reset(); save(); }
  else if (act === 'mute') { toggleMute(); play('tap'); }
  else if (act === 'burger') return openPanel({ kind: 'menu' });
  else if (act === 'bag') return openPanel({ kind: 'bag' });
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
$('drop').addEventListener('pointerdown', (e) => { e.preventDefault(); dropHeldSeed(); });
$('move').addEventListener('pointerdown', (e) => { e.preventDefault(); cancelPlacing(); save(); render(); });
$('interact').addEventListener('click', (e) => { if (e.detail === 0) interact(); });
$('drop').addEventListener('click', (e) => { if (e.detail === 0) dropHeldSeed(); });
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
function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const direction = input.poll();
  const s = state;
  if (s && !inMenu) {
    scene.moving = false;
    if (playing()) {
      scene.time += dt;
      busy = Math.max(0, busy - dt);
      if (busy === 0 && (direction.x || direction.y)) {
        const speed = 58 * (1 + 0.15 * s.upgrades.boots) * dt;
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
        const key = W.moveHelper(s, scene.helper, dt);
        if (key !== null && R.tend(s, key, false)) {
          play('pop');
          save();
        }
      }
      for (const w of scene.walkers) {
        w.age += dt;
        w.x = walkerX(w.age);
      }
      scene.walkers = scene.walkers.filter((w) => w.age < WALK_SECONDS);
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
    scene.ghost = heldDev && s.phase === 'day' ? { type: heldDev.type, ...placeTarget(s, heldDev) } : null;
    scene.digPreview = !heldDev && held.kind === 'shovel' && s.phase === 'day'
      ? W.digTiles(s, scene.player, FACING[scene.facing])
      : [];
    scene.holdingCan = held.kind === 'can';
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
