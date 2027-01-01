import { AWARDS, DEVICES, DEVICE_TYPES, FLOWERS, GRASS_SEED_PRICE, PRICES, SHED_PRICE, UPGRADES, UPGRADE_IDS, WEATHER, type PriceLevel } from '../game/data';
import * as R from '../game/rules';
import { GRASS_FLOWER, type State } from '../game/state';
import { flowerIcon } from './art';

const COIN = '<i class="px-coin" role="img" aria-label="coins"></i>';
export const coin = (n: number): string => `<b class="coin">${COIN}${n.toLocaleString('en-US')}</b>`;

const button = (act: string, label: string, arg: string | number = '', disabled = false, cls = ''): string =>
  `<button class="btn ${cls}" data-act="${act}" data-arg="${arg}" ${disabled ? 'disabled' : ''}>${label}</button>`;

function heldLabel(s: State): string {
  const h = s.held;
  if (h.kind === 'hands') return 'Hands (empty)';
  if (h.kind === 'shovel') return 'Shovel';
  if (h.kind === 'can') return `Watering Can (${s.water}/${R.canSize(s)})`;
  if (h.kind === 'product') return `${FLOWERS[h.flower].name} ×${h.qty}`;
  return h.flower === GRASS_FLOWER ? `Grass Seed Pack ×${h.qty}` : `${FLOWERS[h.flower].name} Pack ×${h.qty}`;
}

export function shelf(s: State): string {
  const items = s.stall.map((stock, i) =>
    R.count(stock)
      ? `<button class="item" data-act="unstock" data-arg="${i}" aria-label="Take back ${FLOWERS[i].name}">
          ${flowerIcon(i)}<b>×${R.count(stock)}</b><small>${COIN}${R.salePrice(s, i)}</small></button>`
      : '',
  ).join('');
  return items || '<p class="empty">Nothing on display, so customers walk past.</p>';
}

export function priceBar(s: State): string {
  return (Object.keys(PRICES) as PriceLevel[])
    .map((p) => button('price', PRICES[p].label, p, false, p === s.price ? 'on' : 'ghost'))
    .join('');
}

export function stall(s: State): string {
  const holding = s.held.kind === 'product'
    ? `<ul class="list"><li>${flowerIcon(s.held.flower)}<span>${FLOWERS[s.held.flower].name} ×${s.held.qty}<small>In your hands</small></span>
        ${button('stock', 'Display', '', R.total(s.stall) >= R.stallSize(s))}${button('quick', `Sell ${COIN}${FLOWERS[s.held.flower].sell}`, '', false, 'ghost')}</li></ul>
        ${button('stockAll', 'Display all held', '', R.total(s.stall) >= R.stallSize(s), 'wide')}`
    : `<p class="empty">Holding: <b>${heldLabel(s)}</b>. Harvest a flower with empty hands to stock the stall.</p>`;
  return `<h2>Your stall</h2>
    <p>On display: <b>${R.total(s.stall)}/${R.stallSize(s)}</b></p><div id="shelf">${shelf(s)}</div>
    <div class="row"><span>Price</span>${priceBar(s)}</div>
    <h3>In your hands</h3>${holding}`;
}

export function menu(): string {
  return `<h2>Menu</h2>
    ${button('close', 'Continue', '', false, 'wide')}
    ${button('settings', '⚙️ Settings', '', false, 'ghost wide')}
    ${button('help', '📖 Help', '', false, 'ghost wide')}
    ${button('achievements', '🏆 Achievements', '', false, 'ghost wide')}
    ${button('menu', 'Main menu', '', false, 'ghost wide')}`;
}

export function settings(s: State, muted: boolean): string {
  const weatherBtns = (Object.keys(WEATHER) as (keyof typeof WEATHER)[])
    .map((w) => button('devWeather', `${WEATHER[w].icon} ${WEATHER[w].name}`, w, false, s.weather === w ? 'on' : 'ghost'))
    .join('');
  return `<h2>Settings</h2>
    ${button('mute', muted ? '🔇 Sound off' : '🔊 Sound on', '', false, 'wide')}
    <h3>Dev Options</h3>
    <div class="row">
      ${button('devCoins', '+1,000', 1000, false, 'ghost')}
      ${button('devCoins', '+10,000', 10000, false, 'ghost')}
    </div>
    <div class="row">
      ${button('devCoins', '−1,000', -1000, false, 'ghost')}
      ${button('devCoins', '−10,000', -10000, false, 'ghost')}
    </div>
    <div class="row">${weatherBtns}</div>
    <ul class="list">
      <li><span>Upgrades & Gear<small>Max all upgrades & unlock Shed</small></span>${button('devMaxUpgrades', 'Max all')}</li>
      <li><span>Reset Upgrades<small>Reset all upgrades & Shed back to 0</small></span>${button('devResetUpgrades', 'Reset', '', false, 'ghost')}</li>
      <li><span>Flowers<small>Unlock all 10 flower types</small></span>${button('devUnlockAll', 'Unlock')}</li>
      <li><span>Watering Can<small>Refill to max capacity</small></span>${button('devRefillCan', 'Refill', '', false, 'ghost')}</li>
      <li><span>Day Cycle<small>End current day immediately</small></span>${button('devEndDay', 'End day', '', false, 'ghost')}</li>
      <li><span>Reset All<small>Wipe progress and start a fresh game</small></span>${button('devResetAll', 'Reset all', '', false, 'ghost')}</li>
    </ul>
    ${button('burger', '← Back to menu', '', false, 'ghost wide')}`;
}

export function help(s: State): string {
  const flowers = FLOWERS.map((f, i) => i < s.unlocked
    ? `<li>${flowerIcon(i)}<span>${f.name}<small>Sells ${COIN}${f.sell} · grows ${f.grow}s · harvested ${s.harvested[i]}</small></span></li>`
    : `<li class="locked"><span>Not discovered<small>Flower ${i + 1}</small></span></li>`).join('');
  return `<h2>Help</h2>
    <h3>Controls</h3>
    <p><small>Move: joystick / WASD / arrows · Interact: button / E / Space · Drop held item: button / G</small></p>
    <h3>Field Guide</h3><ul class="list">${flowers}</ul>
    ${button('burger', '← Back to menu', '', false, 'ghost wide')}`;
}

export function achievements(s: State): string {
  const awards = AWARDS.map((a) => `<li class="${s.awards.includes(a.id) ? '' : 'locked'}">
    <span>${s.awards.includes(a.id) ? '🏆' : '⬜'} ${a.name}<small>${a.goal} · ${COIN}${a.reward}</small></span></li>`).join('');
  return `<h2>Achievements</h2><ul class="list">${awards}</ul>
    ${button('burger', '← Back to menu', '', false, 'ghost wide')}`;
}

export function orderList(s: State): string {
  if (!s.orders.length) return '';
  const rows = s.orders.map((o) => {
    const items = o.items.map((i) => {
      const have = R.haveForOrder(s, i.flower);
      const done = have >= i.qty;
      return `<span class="${done ? 'ok' : ''}">${flowerIcon(i.flower)}${done ? '✓' : `${have}/${i.qty}`}</span>`;
    }).join('');
    return `<button class="ticket ${R.canFill(s, o) ? 'ready' : ''}" data-act="showOrder" data-arg="${o.id}">${items}<b class="coin">${COIN}${R.orderPayout(s, o)}</b></button>`;
  }).join('');
  const streak = s.streak ? ` · ×${R.streakMultiplier(s.streak).toFixed(1)} ${Math.ceil(s.streakLeft)}s` : '';
  return `<small>Orders${streak}</small>${rows}`;
}

export function order(s: State, id: number, remote: boolean): string {
  const o = s.orders.find((x) => x.id === id);
  if (!o) return '<p>This customer has left.</p>';
  const items = o.items.map((i) => {
    const have = R.haveForOrder(s, i.flower);
    const missing = Math.max(0, i.qty - have);
    const status = missing === 0 ? '✓' : `${have}/${i.qty} (${missing} missing)`;
    return `<li>${flowerIcon(i.flower)}<span>${FLOWERS[i.flower].name}</span><b class="${missing === 0 ? 'ok' : 'warn'}">${status}</b></li>`;
  }).join('');
  const streak = s.streak ? `<p>×${R.streakMultiplier(s.streak).toFixed(1)} streak · ${Math.ceil(s.streakLeft)}s left</p>` : '';
  return `<h2>Special order</h2><ul class="list">${items}</ul>${streak}
    ${remote
      ? `<p>Pays ${coin(R.orderPayout(s, o))}. Walk to the customer to deliver.</p>`
      : button('fill', `Deliver ${COIN}${R.orderPayout(s, o)}`, o.id, !R.canFill(s, o), 'wide')}
    ${button('skip', s.skipIn > 0 ? `Skip in ${Math.ceil(s.skipIn)}s` : 'Skip this order', o.id, s.skipIn > 0, 'ghost wide')}`;
}

export type HouseTab = 'seeds' | 'upgrades';

const row = (name: string, info: string, action: string) => `<li><span>${name}<small>${info}</small></span>${action}</li>`;
const priced = (s: State, price: number | null, act: string, arg: string | number) =>
  price === null ? '<em>Owned</em>' : button(act, price === 0 ? 'Free' : `${COIN}${price.toLocaleString('en-US')}`, arg, s.coins < price);

function seedsTab(s: State): string {
  const owned = FLOWERS.slice(0, s.unlocked).map((f, i) => {
    const cost = R.seedPackCost(s, i);
    return row(`${f.name} Pack`, `Sells ${COIN}${f.sell}`, priced(s, cost, 'buySeed', i));
  }).join('');
  const grass = row('Grass Seed Pack', 'Covers an old plot back into grass', priced(s, GRASS_SEED_PRICE, 'buySeed', GRASS_FLOWER));
  const next = FLOWERS[s.unlocked];
  const unlock = next ? row(`Unlock ${next.name}`, `New flower · comes with 2 packs`, priced(s, next.unlock, 'buyFlower', '')) : '';
  return `<ul class="list">${unlock}${owned}${grass}</ul><p><small>If your hands are full, bought packs drop by the house door.</small></p>`;
}

function upgradesTab(s: State): string {
  const group = (title: string, extra = '') =>
    `<h3>${title}</h3><ul class="list">${extra}${UPGRADE_IDS.filter((id) => UPGRADES[id].group === title && id !== 'sprinkler').map((id) => {
      const u = UPGRADES[id];
      const level = u.prices.length > 1 ? ` · Lv ${s.upgrades[id]}/${u.prices.length}` : '';
      return row(u.name, u.info + level, priced(s, R.nextUpgradePrice(s, id), 'buyUp', id));
    }).join('')}</ul>`;
  const shedRow = row('Garden Shed', 'Unlocks sprinklers, well & water pump', priced(s, s.shed ? null : SHED_PRICE, 'buyShed', ''));
  return group('Gear', shedRow) + group('Stall') + group('Decor');
}

export function house(s: State, tab: HouseTab): string {
  const tabs = (['seeds', 'upgrades'] as const)
    .map((t) => button('houseTab', t[0].toUpperCase() + t.slice(1), t, false, t === tab ? 'on' : 'ghost')).join('');
  const body = tab === 'seeds' ? seedsTab(s) : upgradesTab(s);
  return `<h2>House</h2><div class="tabs">${tabs}</div><p>You have ${coin(s.coins)}</p>${body}`;
}

export function shed(s: State): string {
  const shop = DEVICE_TYPES.map((type) => {
    const d = DEVICES[type];
    const have = R.ownedDevices(s, type);
    return row(d.name, `${d.info} · ${have}/${d.max}`, priced(s, have >= d.max ? null : d.price, 'buyDevice', type));
  }).join('');
  const sprUp = UPGRADES.sprinkler;
  const sprRow = row(
    sprUp.name,
    `Current radius: ${R.sprinklerRadius(s)} · Lv ${s.upgrades.sprinkler}/${sprUp.prices.length}`,
    priced(s, R.nextUpgradePrice(s, 'sprinkler'), 'buyUp', 'sprinkler'),
  );
  const stored = s.devices.filter((d) => d.at === null).map((d) =>
    row(DEVICES[d.type].name, 'Ready to place', button('place', 'Place', d.id)),
  ).join('');
  return `<h2>Garden Shed</h2><p>You have ${coin(s.coins)}</p>
    <h3>Structures</h3><ul class="list">${shop}${sprRow}</ul>
    ${stored ? `<h3>In Shed</h3><ul class="list">${stored}</ul>` : ''}
    <p><small>To move a placed structure, walk up to it with empty hands and press Interact.</small></p>`;
}

export function hotbar(s: State): string {
  const h = s.held;
  if (h.kind === 'hands') {
    return '<div class="slot on" aria-label="Empty hands">✋<small>Hands</small></div>';
  }
  if (h.kind === 'shovel') {
    return '<div class="slot on" aria-label="Holding Shovel">⛏<small>Shovel</small></div>';
  }
  if (h.kind === 'can') {
    return `<div class="slot on" aria-label="Holding Watering Can">💧<small>${s.water}/${R.canSize(s)}</small></div>`;
  }
  if (h.kind === 'product') {
    return `<div class="slot on" aria-label="Holding ${FLOWERS[h.flower].name}">${flowerIcon(h.flower)}<small>×${h.qty}</small></div>`;
  }
  const icon = h.flower === GRASS_FLOWER ? '🌿' : flowerIcon(h.flower);
  const label = h.flower === GRASS_FLOWER ? `Grass ×${h.qty}` : `×${h.qty}`;
  return `<div class="slot on" aria-label="Holding ${label}">${icon}<small>${label}</small></div>`;
}

export function guide(s: State): string {
  const flowers = FLOWERS.map((f, i) => i < s.unlocked
    ? `<li>${flowerIcon(i)}<span>${f.name}<small>Sells ${COIN}${f.sell} · grows ${f.grow}s · harvested ${s.harvested[i]}</small></span></li>`
    : `<li class="locked"><span>Not discovered<small>Flower ${i + 1}</small></span></li>`).join('');
  const awards = AWARDS.map((a) => `<li class="${s.awards.includes(a.id) ? '' : 'locked'}">
    <span>${s.awards.includes(a.id) ? '🏆' : '⬜'} ${a.name}<small>${a.goal} · ${COIN}${a.reward}</small></span></li>`).join('');
  return `<h3>Flowers</h3><ul class="list">${flowers}</ul><h3>Awards</h3><ul class="list">${awards}</ul>`;
}

export function morning(s: State): string {
  const w = WEATHER[s.weather];
  const weatherBlock = s.upgrades.weather
    ? `<p class="big">${w.icon} ${w.name}</p><p>${w.info}</p>
      <div class="forecast">${s.forecast.slice(0, 2).map((f, i) => {
        const d = WEATHER[f];
        return `<span><small>Day ${s.day + i + 1}</small>${d.icon} ${d.name}</span>`;
      }).join('')}</div>`
    : '';
  return `<h2>Day ${s.day}</h2>${weatherBlock}
    <div class="footer">${button('open', 'Open the shop', '', false, 'wide')}${button('menu', 'Main menu', '', false, 'ghost wide')}</div>`;
}

export function evening(s: State): string {
  const r = s.report;
  const line = (label: string, value: string) => `<li><span>${label}</span>${value}</li>`;
  return `<h2>Day ${s.day} ended</h2><ul class="list">
    ${line('Stall sales', coin(r.sales))}${line('Special orders', coin(r.orders))}${line('Quick sales', coin(r.quick))}
    ${line('Flowers sold / picked', `<b>${r.sold} / ${r.picked}</b>`)}${line('Wilted', `<b>${r.wilted}</b>`)}
    ${line('Stall fee', `<b class="warn">−${r.fee}</b>`)}${line('Coins now', coin(s.coins))}</ul>
    <div class="footer">${button('sleep', 'Sleep until tomorrow', '', false, 'wide')}${button('menu', 'Main menu', '', false, 'ghost wide')}</div>`;
}

export function hint(s: State): string {
  if (s.phase !== 'day') return '';
  if (R.plotCount(s) === 0 && s.held.kind !== 'shovel' && s.soldTotal === 0) return 'Pick up the Shovel on the grass and dig a 1×1 plot!';
  if (R.plotCount(s) === 0 && s.soldTotal === 0) return 'Face an empty grass tile and press Dig plot!';
  if (s.water === 0 && Object.values(s.plots).some((p) => p && !p.watered)) return 'Your can is empty. Hold it and fill it at the pond.';
  if (!s.hints) return '';
  if (s.soldTotal + s.ordersDone > 0) return '';
  if (R.total(s.stall)) return 'Customers will buy from your stall. Keep growing!';
  if (s.held.kind === 'product') return 'Walk down to the stall and put your flowers out.';
  if (Object.values(s.plots).some((p) => p && p.flower !== GRASS_FLOWER && p.progress >= 1)) return 'Pick ripe flowers with empty hands (or same flower).';
  if (Object.values(s.plots).some((p) => p && !p.watered)) return 'Pick up the Watering Can and press Water.';
  if (Object.values(s.plots).some(Boolean)) return 'Growing… watch the bar fill.';
  return 'Pick up a seed pack on the grass, then plant on your plot.';
}
