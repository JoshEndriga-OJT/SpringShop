import './style.css';
import { AWARDS, DAY_SECONDS, FLOWERS, WEATHER, type PriceLevel, type UpgradeId } from './game/data';
import * as R from './game/rules';
import { parseSave, SAVE_KEY } from './game/save';
import { newGame, type State } from './game/state';
import { bedArt, customerArt, decorArt, flowerIcon, stallArt } from './ui/art';
import { isMuted, play, toggleMute, type Sound } from './ui/audio';
import * as V from './ui/views';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const dayDialog = $<HTMLDialogElement>('day-dialog');
const panel = $<HTMLDialogElement>('panel');
const rng = Math.random;

let state: State | null = null;
let selected = 0;
let tab: 'garden' | 'market' = 'garden';
let inMenu = true;
let panelKind: 'upgrades' | 'guide' | null = null;
let toastTimer = 0;
let saveFailed = false;

/** Replaces markup only when it changes, so taps and animations aren't interrupted. */
const cache = new Map<string, string>();
function html(el: HTMLElement, markup: string): void {
  if (cache.get(el.id) === markup) return;
  cache.set(el.id, markup);
  el.innerHTML = markup;
}

function toast(message: string): void {
  const el = $('toast');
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

function renderBeds(s: State): void {
  const root = $('beds');
  root.classList.toggle('few', s.beds.length <= 4);
  while (root.children.length > s.beds.length) root.lastElementChild!.remove();
  while (root.children.length < s.beds.length) {
    const i = root.children.length;
    cache.delete(`bed-${i}`);
    root.insertAdjacentHTML('beforeend', `<button class="bed" id="bed-${i}" data-act="bed" data-arg="${i}"></button>`);
  }
  s.beds.forEach((p, i) => {
    const el = $(`bed-${i}`);
    const stage = !p ? 0 : p.progress >= 1 ? 3 : p.progress >= 0.55 ? 2 : p.progress >= 0.2 ? 1 : 0;
    const dry = !!p && !p.watered;
    const ripe = stage === 3;
    const tag = p?.weed ? '🌿' : dry ? '💧' : ripe ? '✨' : '';
    html(el, `${bedArt(p ? p.flower : null, stage, !!p?.watered, !!p?.weed)}<span class="tag">${tag}</span>${p && !ripe ? '<span class="bar"><i></i></span>' : ''}`);
    el.classList.toggle('ripe', ripe);
    const what = !p ? 'empty' : `${FLOWERS[p.flower].name}, ${p.weed ? 'has weeds' : ripe ? 'ready to harvest' : dry ? 'needs water' : 'growing'}`;
    el.setAttribute('aria-label', `Bed ${i + 1}: ${what}`);
    const fill = el.querySelector<HTMLElement>('.bar i');
    if (fill && p) fill.style.width = `${p.progress * 100}%`;
  });
}

function render(): void {
  $('menu').hidden = !inMenu;
  $('game').hidden = inMenu;
  $('continue').hidden = !state;
  html($('mute'), isMuted() ? '🔇' : '🔊');
  const s = state;
  if (!s || inMenu) {
    if (dayDialog.open) dayDialog.close();
    return;
  }

  html($('coins'), V.coin(s.coins));
  const w = WEATHER[s.weather];
  html($('status'), `Day ${s.day} <span title="${w.name}">${w.icon}</span>`);
  ($('clock').firstElementChild as HTMLElement).style.width = `${(s.timeLeft / DAY_SECONDS) * 100}%`;
  html($('hint'), V.hint(s, tab));
  $('rain').hidden = s.weather !== 'rain' || s.phase !== 'day';

  $('garden').hidden = tab !== 'garden';
  $('market').hidden = tab !== 'market';
  for (const name of ['garden', 'market']) $(`tab-${name}`).classList.toggle('on', tab === name);
  const ready = s.orders.filter((o) => R.canFill(s, o)).length;
  html($('badge'), ready ? String(ready) : '');

  renderBeds(s);
  html($('decor'), decorArt(s.upgrades));
  html($('seedbar'), V.seedBar(s, selected));
  html($('awning'), stallArt(s.upgrades.awning));
  html($('shelf'), V.shelf(s));
  html($('prices'), V.priceBar(s));
  html($('orders'), V.orders(s));
  html($('crate'), V.crate(s));
  html($('streak'), s.streak ? `×${R.streakMultiplier(s.streak).toFixed(1)} streak · ${Math.ceil(s.streakLeft)}s` : '');

  if (s.phase === 'day') {
    if (dayDialog.open) dayDialog.close();
  } else {
    html(dayDialog, s.phase === 'morning' ? V.morning(s) : V.evening(s));
    if (!dayDialog.open && !panel.open) dayDialog.showModal();
  }
  if (panel.open && panelKind) html($('panel-body'), panelKind === 'upgrades' ? `<h2>Upgrades</h2>${V.upgrades(s)}` : V.guide(s));
}

function announce(events: R.GameEvent[]): void {
  for (const e of events) {
    if (e.type === 'award') {
      const a = AWARDS.find((x) => x.id === e.id)!;
      toast(a.id === 'master' ? '👑 Master Gardener! You completed Spring Shop. Keep playing as long as you like.' : `🏆 ${a.name}: +${a.reward} coins`);
      play('unlock');
    } else if (e.type === 'customer') {
      showCustomer(e);
    } else if (e.type === 'harvest') {
      play('pop');
    } else if (e.type === 'dayEnd') {
      panel.close();
      play('unlock');
    }
  }
}

function showCustomer(e: Extract<R.GameEvent, { type: 'customer' }>): void {
  if (tab !== 'market') {
    if (e.bought) play('coin');
    return;
  }
  const el = document.createElement('div');
  el.className = 'walker';
  el.innerHTML = `<b>${e.bought ? `+${e.coins} 🪙` : 'Too pricey'}</b>${customerArt(Math.floor(rng() * 20))}${flowerIcon(e.flower)}`;
  el.addEventListener('animationend', () => el.remove());
  $('customers').append(el);
  if (e.bought) play('coin');
}

/** Plays the sound and saves only when the action did something. */
function done(ok: unknown, sound: Sound, fail = ''): void {
  if (ok) {
    play(sound);
    save();
  } else if (fail) toast(fail);
}

const POOR = 'Not enough coins.';

const actions: Record<string, (s: State, arg: string) => void> = {
  bed: (s, arg) => {
    const i = Number(arg);
    if (!s.beds[i]) return done(R.plant(s, i, selected), 'plant', POOR);
    const e = R.tend(s, i);
    done(e, e?.type === 'water' ? 'water' : 'pop');
  },
  seed: (_, arg) => { selected = Number(arg); play('tap'); },
  plantAll: (s) => done(R.plantAll(s, selected), 'plant', 'No empty beds you can afford.'),
  waterAll: (s) => done(R.waterAll(s), 'water', 'Nothing needs water.'),
  harvestAll: (s) => done(R.harvestAll(s), 'pop', 'Nothing is ready yet.'),
  stock: (s, arg) => done(R.stockStall(s, Number(arg)), 'tap', 'The stall is full.'),
  stockAll: (s) => done(R.stockAll(s), 'tap', 'Nothing to add, or the stall is full.'),
  unstock: (s, arg) => done(R.unstock(s, Number(arg)), 'tap'),
  quick: (s, arg) => done(R.quickSell(s, Number(arg)), 'coin'),
  price: (s, arg) => { s.price = arg as PriceLevel; done(true, 'tap'); },
  fill: (s, arg) => done(R.fillOrder(s, Number(arg)), 'coin'),
  skip: (s, arg) => done(R.skipOrder(s, Number(arg)), 'tap'),
  open: (s) => done(R.openShop(s), 'unlock'),
  sleep: (s) => done(R.sleep(s, rng), 'tap'),
  buyBed: (s) => done(R.buyBed(s), 'unlock', POOR),
  buyFlower: (s) => done(R.buyFlower(s), 'unlock', POOR),
  buyUp: (s, arg) => done(R.buyUpgrade(s, arg as UpgradeId), 'unlock', POOR),
};

function openPanel(kind: 'upgrades' | 'guide'): void {
  panelKind = kind;
  cache.delete('panel-body');
  if (dayDialog.open) dayDialog.close();
  panel.showModal();
}

document.addEventListener('click', (event) => {
  const el = (event.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act!;
  const arg = el.dataset.arg ?? '';

  if (act === 'newGame') {
    if (state && !confirm('Start over? This replaces your current progress.')) return;
    state = newGame();
    selected = 0;
    tab = 'garden';
    inMenu = false;
    save();
  } else if (act === 'continue') inMenu = false;
  else if (act === 'menu') { inMenu = true; save(); }
  else if (act === 'mute') { toggleMute(); play('tap'); }
  else if (act === 'tab') { tab = arg === 'market' ? 'market' : 'garden'; play('tap'); }
  else if (act === 'upgrades' || act === 'guide') openPanel(act);
  else if (act === 'close') panel.close();
  else if (act === 'export') exportSave();
  else if (state) actions[act]?.(state, arg);

  if (state) announce(R.claimAwards(state));
  render();
});

// The day can't be dismissed with Escape; it needs a button.
dayDialog.addEventListener('cancel', (e) => e.preventDefault());
// Some browsers close it on a second Escape anyway, so reopen it if the game still needs it.
dayDialog.addEventListener('close', () => render());
panel.addEventListener('close', () => { panelKind = null; render(); });

function exportSave(): void {
  if (!state) return toast('Nothing to export yet.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  link.download = `spring-shop-day-${state.day}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$<HTMLInputElement>('import').addEventListener('change', async (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > 100_000) throw new Error('File too large');
    const imported = parseSave(await file.text());
    if (state && !confirm('Replace your current progress with this save?')) return;
    state = imported;
    selected = 0;
    save();
    toast('Save imported.');
  } catch (error) {
    console.error('Import failed', error);
    toast('That file is not a valid Spring Shop save.');
  }
  render();
});

let last = performance.now();
let sinceSave = 0;
setInterval(() => {
  const now = performance.now();
  // Capped so a sleeping phone or hidden tab doesn't skip the day ahead.
  const dt = Math.min(0.5, (now - last) / 1000);
  last = now;
  if (!state || inMenu || panel.open || document.hidden || state.phase !== 'day') return;
  announce([...R.tick(state, dt, rng), ...R.claimAwards(state)]);
  sinceSave += dt;
  if (sinceSave >= 2 || state.phase !== 'day') {
    sinceSave = 0;
    save();
  }
  render();
}, 100);

document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
window.addEventListener('pagehide', save);

load();
render();
