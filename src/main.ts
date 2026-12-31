import './style.css';
import { AWARDS, DAY_SECONDS, FLOWERS, WEATHER, type PriceLevel, type UpgradeId } from './game/data';
import * as R from './game/rules';
import { parseSave, SAVE_KEY } from './game/save';
import { newGame, type State } from './game/state';
import * as W from './game/world';
import { flowerIcon } from './ui/art';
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
  | { kind: 'upgrades' | 'guide' | 'stall' | 'bag' | 'menu' }
  | { kind: 'order'; id: number; remote: boolean };

let state: State | null = null;
let selected = 0;
let inMenu = true;
let openKind: Panel | null = null;
let toastTimer = 0;
let saveFailed = false;
let busy = 0;

const scene: Scene = {
  player: { ...W.SPAWN },
  facing: 'down',
  moving: false,
  time: 0,
  target: null,
  helper: { ...W.HELPER_HOME, bed: null },
  walkers: [],
  slots: new Map(),
};

function resetScene(): void {
  scene.player = { ...W.SPAWN };
  scene.facing = 'down';
  scene.walkers = [];
  scene.slots.clear();
  scene.helper = { ...W.HELPER_HOME, bed: null };
  busy = 0;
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
  // An open dialog sits above the page, so the message has to live inside it.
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
    if (text) state = parseSave(text);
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

  html($('coins'), V.coin(s.coins));
  const w = WEATHER[s.weather];
  html($('status'), `Day ${s.day} <span title="${w.name}">${w.icon}</span>`);
  ($('clock').firstElementChild as HTMLElement).style.width = `${(s.timeLeft / DAY_SECONDS) * 100}%`;
  html($('hint'), V.hint(s));
  html($('orderlist'), V.orderList(s));
  html($('bag'), `🎒<small>${R.total(s.crate)}/${R.basketSize(s)}</small>`);

  const cost = R.seedCost(s, selected);
  html($('seed'), `${flowerIcon(selected)}<span>${FLOWERS[selected].name}<br>${cost ? V.coin(cost) : 'Free'}</span>`);
  const prompt = scene.target ? W.prompt(s, scene.target, selected) : null;
  const button = $<HTMLButtonElement>('interact');
  html(button, prompt ? prompt.label : '…');
  button.disabled = !prompt?.enabled;

  if (s.phase === 'day') {
    if (dayDialog.open) dayDialog.close();
  } else {
    html($('day-body'), s.phase === 'morning' ? V.morning(s) : V.evening(s));
    if (!dayDialog.open && !panel.open) dayDialog.showModal();
  }
  if (panel.open && openKind) {
    const k = openKind;
    const views = {
      upgrades: () => `<h2>Upgrades</h2>${V.upgrades(s)}`,
      guide: () => V.guide(s),
      stall: () => V.stall(s),
      bag: () => V.inventory(s),
      menu: () => V.menu(isMuted()),
    };
    html($('panel-body'), k.kind === 'order' ? V.order(s, k.id, k.remote) : views[k.kind]());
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

function interact(): void {
  const s = state;
  const t = scene.target;
  if (!s || !t || busy > 0 || !playing()) return;
  if (t.kind === 'shed') return openPanel({ kind: 'upgrades' });
  if (t.kind === 'stall') return openPanel({ kind: 'stall' });
  if (t.kind === 'order') {
    const order = s.orders.find((o) => o.id === t.id);
    if (!order || !R.canFill(s, order)) return openPanel({ kind: 'order', id: t.id, remote: false });
    done(R.fillOrder(s, t.id), 'coin');
  } else {
    if (!s.beds[t.index]) done(R.plant(s, t.index, selected), 'plant', POOR);
    else {
      const e = R.tend(s, t.index);
      if (!e) return;
      done(e, e.type === 'water' ? 'water' : 'pop');
    }
    busy = s.upgrades.clip ? 0.2 : 0.45;
  }
  announce(R.claimAwards(s));
  render();
}

function cycleSeed(step: number): void {
  if (!state || !playing()) return;
  selected = (selected + step + state.unlocked) % state.unlocked;
  play('tap');
  render();
}

/** Lets a controller move through menu and dialog buttons. */
function focusMove(step: number): void {
  const root = panel.open ? panel : dayDialog.open ? dayDialog : $('menu');
  const list = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => !b.hidden);
  if (!list.length) return;
  const at = list.indexOf(document.activeElement as HTMLButtonElement);
  list[at < 0 ? 0 : (at + step + list.length) % list.length].focus();
}

function command(c: Command): void {
  if (inMenu && c === 'bag') return;
  if (c === 'bag' && panel.open && openKind?.kind === 'bag') panel.close();
  else if (playing()) {
    if (c === 'interact') interact();
    else if (c === 'bag') openPanel({ kind: 'bag' });
    else if (c === 'prevSeed') cycleSeed(-1);
    else if (c === 'nextSeed') cycleSeed(1);
  } else if (c === 'up') focusMove(-1);
  else if (c === 'down') focusMove(1);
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
  buyBed: (s) => done(R.buyBed(s), 'unlock', POOR),
  buyFlower: (s) => done(R.buyFlower(s), 'unlock', POOR),
  buyUp: (s, arg) => done(R.buyUpgrade(s, arg as UpgradeId), 'unlock', POOR),
};

document.addEventListener('click', (event) => {
  const el = (event.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act!;
  const arg = el.dataset.arg ?? '';

  if (act === 'newGame') {
    if (state && !confirm('Start over? This replaces your current progress.')) return;
    state = newGame();
    selected = 0;
    inMenu = false;
    resetScene();
    save();
  } else if (act === 'continue') inMenu = false;
  else if (act === 'menu') { panel.close(); inMenu = true; input.reset(); save(); }
  else if (act === 'mute') { toggleMute(); play('tap'); }
  else if (act === 'burger') return openPanel({ kind: 'menu' });
  else if (act === 'bag') return openPanel({ kind: 'bag' });
  else if (act === 'showOrder') return openPanel({ kind: 'order', id: Number(arg), remote: true });
  else if (act === 'guide' || act === 'upgrades') return openPanel({ kind: act as 'guide' | 'upgrades' });
  else if (act === 'close') panel.close();
  else if (act === 'export') exportSave();
  else if (act === 'import') $('import').click();
  else if (state) actions[act]?.(state, arg);

  if (state) announce(R.claimAwards(state));
  render();
});

// Pointer events let a second finger press these while the first holds the joystick.
$('interact').addEventListener('pointerdown', (e) => { e.preventDefault(); interact(); });
$('seed').addEventListener('pointerdown', (e) => { e.preventDefault(); cycleSeed(1); });
// Keyboard and screen readers send a click with no pointer.
$('interact').addEventListener('click', (e) => { if (e.detail === 0) interact(); });
$('seed').addEventListener('click', (e) => { if (e.detail === 0) cycleSeed(1); });

// The day can't be dismissed with Escape; it needs a button.
dayDialog.addEventListener('cancel', (e) => e.preventDefault());
// Some browsers close it on a second Escape anyway, so reopen it if the game still needs it.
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
    selected = 0;
    resetScene();
    save();
    toast('Save imported.');
  } catch (error) {
    console.error('Import failed', error);
    toast('That file is not a valid Spring Shop save.');
  }
  render();
});

/** Sizes the canvas in whole game pixels so the art stays crisp. */
function draw(s: State): void {
  const { clientWidth: cw, clientHeight: ch } = canvas;
  if (!cw || !ch) return;
  const scale = Math.max(3, Math.min(Math.floor(cw / 120), Math.floor(ch / 160)));
  const vw = Math.ceil(cw / scale);
  const vh = Math.ceil(ch / scale);
  if (canvas.width !== vw || canvas.height !== vh) {
    canvas.width = vw;
    canvas.height = vh;
  }
  ctx.imageSmoothingEnabled = false;
  const follow = (at: number, view: number, size: number, extra: number) =>
    view >= size + extra ? (size + extra - view) / 2 : Math.min(size + extra - view, Math.max(0, at - view / 2));
  // Extra room below lets the stall and road scroll above the on-screen controls.
  const camX = Math.round(follow(scene.player.x, vw, W.WORLD.w, 0));
  const camY = Math.round(follow(scene.player.y, vh, W.WORLD.h, Math.ceil(170 / scale)));
  ctx.setTransform(1, 0, 0, 1, -camX, -camY);
  const spot = scene.target && W.spots(s, scene.slots).find((x) => JSON.stringify(x.target) === JSON.stringify(scene.target));
  drawScene(ctx, s, scene, spot ? spot.rect : null);
}

let last = performance.now();
let sinceSave = 0;
function frame(now: number): void {
  // Capped so a sleeping phone or hidden tab doesn't skip the day ahead.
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
      announce([...R.tick(s, dt, rng), ...R.claimAwards(s)]);
      if (s.upgrades.bot) {
        const bed = W.moveHelper(s, scene.helper, dt);
        if (bed !== null && R.tend(s, bed)) {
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
    const facing = { down: { x: 0, y: 1 }, up: { x: 0, y: -1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[scene.facing];
    scene.target = s.phase === 'day' ? W.nearest(scene.player, facing, W.spots(s, scene.slots)) : null;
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
