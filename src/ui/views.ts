import { AWARDS, FLOWERS, PRICES, UPGRADES, UPGRADE_IDS, WEATHER, type PriceLevel } from '../game/data';
import * as R from '../game/rules';
import type { State } from '../game/state';
import { flowerIcon } from './art';

export const coin = (n: number): string => `<b class="coin">🪙 ${n.toLocaleString('en-US')}</b>`;

const button = (act: string, label: string, arg: string | number = '', disabled = false, cls = ''): string =>
  `<button class="btn ${cls}" data-act="${act}" data-arg="${arg}" ${disabled ? 'disabled' : ''}>${label}</button>`;

export function seedBar(s: State, selected: number): string {
  const seeds = FLOWERS.slice(0, s.unlocked).map((f, i) => {
    const cost = R.seedCost(s, i);
    return `<button class="seed ${i === selected ? 'on' : ''}" data-act="seed" data-arg="${i}" aria-pressed="${i === selected}">
      ${flowerIcon(i)}<span>${f.name}</span><small>${cost ? `🪙 ${cost}` : 'Free'}</small></button>`;
  }).join('');
  const batch = s.upgrades.clip
    ? `<div class="row">${button('plantAll', 'Plant All')}${button('waterAll', 'Water All')}${button('harvestAll', 'Harvest All')}</div>`
    : '';
  return `${batch}<div class="seeds">${seeds}</div>`;
}

export function crate(s: State): string {
  const rows = s.crate.map((stock, i) => {
    const n = R.count(stock);
    if (!n) return '';
    return `<li>${flowerIcon(i)}<span>${FLOWERS[i].name} ×${n}${stock[1] ? `<small class="warn">${stock[1]} wilt tonight</small>` : ''}</span>
      ${button('stock', 'Display', i, R.total(s.stall) >= R.stallSize(s))}${button('quick', `Sell 🪙${FLOWERS[i].sell}`, i, false, 'ghost')}</li>`;
  }).join('');
  return rows
    ? `<ul class="list">${rows}</ul>`
    : '<p class="empty">Your crate is empty. Harvest flowers in the Garden.</p>';
}

export function shelf(s: State): string {
  const items = s.stall.map((stock, i) =>
    R.count(stock)
      ? `<button class="item" data-act="unstock" data-arg="${i}" aria-label="Take back ${FLOWERS[i].name}">
          ${flowerIcon(i)}<b>×${R.count(stock)}</b><small>🪙${R.salePrice(s, i)}</small></button>`
      : '',
  ).join('');
  return items || '<p class="empty">Nothing on display, so customers walk past.</p>';
}

export function priceBar(s: State): string {
  return (Object.keys(PRICES) as PriceLevel[])
    .map((p) => button('price', PRICES[p].label, p, false, p === s.price ? 'on' : 'ghost'))
    .join('');
}

export function orders(s: State): string {
  if (!s.orders.length) return '<p class="empty">Special orders will appear here.</p>';
  return s.orders.map((o) => {
    const items = o.items.map((i) =>
      `<span class="need ${R.count(s.crate[i.flower]) >= i.qty ? 'ok' : ''}">${flowerIcon(i.flower)}${R.count(s.crate[i.flower])}/${i.qty}</span>`).join('');
    return `<article class="order"><div>${items}</div>
      ${button('fill', `Deliver 🪙${R.orderPayout(s, o)}`, o.id, !R.canFill(s, o))}
      ${button('skip', s.skipIn > 0 ? `Skip ${Math.ceil(s.skipIn)}s` : 'Skip', o.id, s.skipIn > 0, 'ghost')}</article>`;
  }).join('');
}

export function upgrades(s: State): string {
  const card = (name: string, info: string, price: number | null, act: string, arg: string) =>
    `<li><span>${name}<small>${info}</small></span>${
      price === null ? '<em>Owned</em>' : button(act, `🪙 ${price.toLocaleString('en-US')}`, arg, s.coins < price)
    }</li>`;
  const next = FLOWERS[s.unlocked];
  const growth = card('New bed', `${s.beds.length}/12 beds`, R.nextBedPrice(s), 'buyBed', '')
    + (next ? card(next.name, `Sells for 🪙${next.sell}`, next.unlock, 'buyFlower', '') : '');
  const group = (title: string) =>
    `<h3>${title}</h3><ul class="list">${UPGRADE_IDS.filter((id) => UPGRADES[id].group === title).map((id) => {
      const u = UPGRADES[id];
      const level = u.prices.length > 1 ? ` · Lv ${s.upgrades[id]}/${u.prices.length}` : '';
      return card(u.name, u.info + level, R.nextUpgradePrice(s, id), 'buyUp', id);
    }).join('')}</ul>`;
  return `<p>You have ${coin(s.coins)}</p><h3>Garden</h3><ul class="list">${growth}</ul>${group('Gear')}${group('Stall')}${group('Decor')}`;
}

export function guide(s: State): string {
  const flowers = FLOWERS.map((f, i) => i < s.unlocked
    ? `<li>${flowerIcon(i)}<span>${f.name}<small>Sells 🪙${f.sell} · grows ${f.grow}s · harvested ${s.harvested[i]}</small></span></li>`
    : `<li class="locked"><span>Not discovered<small>Flower ${i + 1}</small></span></li>`).join('');
  const awards = AWARDS.map((a) => `<li class="${s.awards.includes(a.id) ? '' : 'locked'}">
    <span>${s.awards.includes(a.id) ? '🏆' : '⬜'} ${a.name}<small>${a.goal} · 🪙${a.reward}</small></span></li>`).join('');
  return `<h3>Flowers</h3><ul class="list">${flowers}</ul><h3>Awards</h3><ul class="list">${awards}</ul>`;
}

export function morning(s: State): string {
  const w = WEATHER[s.weather];
  return `<h2>Day ${s.day}</h2><p class="big">${w.icon} ${w.name}</p><p>${w.info}</p>
    <p class="popular">${flowerIcon(s.popular)} <b>${FLOWERS[s.popular].name}</b> is popular today: it sells for 25% more.</p>
    ${button('open', 'Open the shop', '', false, 'wide')}${button('upgrades', 'Upgrades', '', false, 'ghost wide')}${button('menu', 'Main menu', '', false, 'ghost wide')}`;
}

export function evening(s: State): string {
  const r = s.report;
  const row = (label: string, value: string) => `<li><span>${label}</span>${value}</li>`;
  return `<h2>Day ${s.day} closed</h2><ul class="list">
    ${row('Stall sales', coin(r.sales))}${row('Special orders', coin(r.orders))}${row('Quick sales', coin(r.quick))}
    ${row('Flowers sold / picked', `<b>${r.sold} / ${r.picked}</b>`)}${row('Wilted', `<b>${r.wilted}</b>`)}
    ${row('Stall fee', `<b class="warn">−${r.fee}</b>`)}${row('Coins now', coin(s.coins))}</ul>
    ${button('sleep', 'Sleep until tomorrow', '', false, 'wide')}${button('upgrades', 'Upgrades', '', false, 'ghost wide')}${button('menu', 'Main menu', '', false, 'ghost wide')}`;
}

export function hint(s: State, tab: 'garden' | 'market'): string {
  if (!s.hints || s.phase !== 'day') return '';
  if (s.soldTotal + s.ordersDone > 0) return '';
  if (R.total(s.stall)) return 'Customers will buy from your stall. Keep growing!';
  if (R.total(s.crate)) return tab === 'market' ? 'Tap Display to put flowers on your stall.' : 'Open the Market tab to sell your flowers.';
  if (s.beds.some((p) => p && p.progress >= 1)) return 'Tap a blooming bed to harvest it.';
  if (s.beds.some((p) => p && !p.watered)) return 'Tap the dry bed to water it.';
  if (s.beds.some(Boolean)) return 'Growing… watch the bar fill.';
  return 'Tap an empty bed to plant Mint.';
}
