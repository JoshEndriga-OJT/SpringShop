import { AWARDS, DEVICES, DEVICE_TYPES, FLOWERS, PRICES, UPGRADES, UPGRADE_IDS, WEATHER, type PriceLevel } from '../game/data';
import * as R from '../game/rules';
import type { State } from '../game/state';
import { flowerIcon } from './art';

const COIN = '<i class="px-coin" role="img" aria-label="coins"></i>';
export const coin = (n: number): string => `<b class="coin">${COIN}${n.toLocaleString('en-US')}</b>`;

const button = (act: string, label: string, arg: string | number = '', disabled = false, cls = ''): string =>
  `<button class="btn ${cls}" data-act="${act}" data-arg="${arg}" ${disabled ? 'disabled' : ''}>${label}</button>`;

export function crate(s: State): string {
  const rows = s.crate.map((stock, i) => {
    const n = R.count(stock);
    if (!n) return '';
    return `<li>${flowerIcon(i)}<span>${FLOWERS[i].name} ×${n}${stock[1] ? `<small class="warn">${stock[1]} wilt tonight</small>` : ''}</span>
      ${button('stock', 'Display', i, R.total(s.stall) >= R.stallSize(s))}${button('quick', `Sell ${COIN}${FLOWERS[i].sell}`, i, false, 'ghost')}</li>`;
  }).join('');
  return rows
    ? `<ul class="list">${rows}</ul>`
    : '<p class="empty">Your inventory is empty. Harvest flowers in the garden.</p>';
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
  return `<h2>Your stall</h2>
    <p>On display: <b>${R.total(s.stall)}/${R.stallSize(s)}</b></p><div id="shelf">${shelf(s)}</div>
    <div class="row"><span>Price</span>${priceBar(s)}</div>
    <h3>Inventory ${R.total(s.crate)}/${R.basketSize(s)}</h3>${crate(s)}
    ${button('stockAll', 'Fill the stall', '', false, 'wide')}`;
}

export function inventory(s: State): string {
  const rows = FLOWERS.map((f, i) => {
    const carried = R.count(s.crate[i]);
    const shown = R.count(s.stall[i]);
    if (!carried && !shown) return '';
    const wilting = s.crate[i][1] + s.stall[i][1];
    return `<tr><th scope="row">${flowerIcon(i)}<span>${f.name}</span></th><td>${carried}</td><td>${shown}</td>
      <td class="${wilting ? 'warn' : ''}">${wilting}</td><td>${coin(f.sell)}</td></tr>`;
  }).join('');
  const table = rows
    ? `<table><thead><tr><th scope="col">Flower</th><th scope="col">Carried</th><th scope="col">Stall</th><th scope="col">Wilts tonight</th><th scope="col">Value</th></tr></thead><tbody>${rows}</tbody></table>`
    : '<p class="empty">Nothing here yet. Harvest flowers in the garden.</p>';
  return `<h2>Inventory</h2><p>Carrying <b>${R.total(s.crate)}/${R.basketSize(s)}</b> · Stall <b>${R.total(s.stall)}/${R.stallSize(s)}</b></p>
    <p>Watering can <b>${s.water}/${R.canSize(s)}</b></p>${table}${equipmentList(s)}`;
}

export function menu(muted: boolean): string {
  return `<h2>Menu</h2>${button('guide', '📖 Field guide and awards', '', false, 'wide')}
    ${button('mute', muted ? '🔇 Sound off' : '🔊 Sound on', '', false, 'ghost wide')}
    ${button('menu', 'Main menu', '', false, 'ghost wide')}`;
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

export type HouseTab = 'seeds' | 'equipment' | 'upgrades';

const row = (name: string, info: string, action: string) => `<li><span>${name}<small>${info}</small></span>${action}</li>`;
const priced = (s: State, price: number | null, act: string, arg: string) =>
  price === null ? '<em>Owned</em>' : button(act, `${COIN}${price.toLocaleString('en-US')}`, arg, s.coins < price);

function seedsTab(s: State): string {
  const owned = FLOWERS.slice(0, s.unlocked)
    .map((f) => row(f.name, `Plant for ${COIN}${f.seed} · sells ${COIN}${f.sell}`, '<em>Owned</em>')).join('');
  const next = FLOWERS[s.unlocked];
  const unlock = next ? row(next.name, `New flower · sells ${COIN}${next.sell}`, priced(s, next.unlock, 'buyFlower', '')) : '';
  return `<ul class="list">${unlock}${owned}</ul>`;
}

function equipmentTab(s: State): string {
  return `<ul class="list">${DEVICE_TYPES.map((type) => {
    const d = DEVICES[type];
    const have = R.ownedDevices(s, type);
    return row(d.name, `${d.info} · ${have}/${d.max}`, priced(s, have >= d.max ? null : d.price, 'buyDevice', type));
  }).join('')}</ul><p><small>Bought equipment waits in your inventory until you place it.</small></p>`;
}

function upgradesTab(s: State): string {
  const group = (title: string, extra = '') =>
    `<h3>${title}</h3><ul class="list">${extra}${UPGRADE_IDS.filter((id) => UPGRADES[id].group === title).map((id) => {
      const u = UPGRADES[id];
      const level = u.prices.length > 1 ? ` · Lv ${s.upgrades[id]}/${u.prices.length}` : '';
      return row(u.name, u.info + level, priced(s, R.nextUpgradePrice(s, id), 'buyUp', id));
    }).join('')}</ul>`;
  const plot = row('New plot', `${s.beds.length}/12 plots`, priced(s, R.nextBedPrice(s), 'buyBed', ''));
  return group('Gear', plot) + group('Stall') + group('Decor');
}

export function house(s: State, tab: HouseTab): string {
  const tabs = (['seeds', 'equipment', 'upgrades'] as const)
    .map((t) => button('houseTab', t[0].toUpperCase() + t.slice(1), t, false, t === tab ? 'on' : 'ghost')).join('');
  const body = tab === 'seeds' ? seedsTab(s) : tab === 'equipment' ? equipmentTab(s) : upgradesTab(s);
  return `<h2>House</h2><div class="tabs">${tabs}</div><p>You have ${coin(s.coins)}</p>${body}`;
}

function equipmentList(s: State): string {
  if (!s.devices.length) return '';
  const rows = s.devices.map((d) => {
    const where = d.at === null ? 'In inventory' : typeof d.at === 'number' ? `On plot ${d.at + 1}` : 'In the garden';
    return row(DEVICES[d.type].name, where, button('place', d.at === null ? 'Place' : 'Move', d.id));
  }).join('');
  return `<h3>Equipment</h3><ul class="list">${rows}</ul>`;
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
  return `<h2>Day ${s.day}</h2><p class="big">${w.icon} ${w.name}</p><p>${w.info}</p>
    <p class="popular">${flowerIcon(s.popular)} <b>${FLOWERS[s.popular].name}</b> is popular today: it sells for 25% more.</p>
    <div class="footer">${button('open', 'Open the shop', '', false, 'wide')}${button('house', 'House', '', false, 'ghost wide')}${button('menu', 'Main menu', '', false, 'ghost wide')}</div>`;
}

export function evening(s: State): string {
  const r = s.report;
  const row = (label: string, value: string) => `<li><span>${label}</span>${value}</li>`;
  return `<h2>Day ${s.day} closed</h2><ul class="list">
    ${row('Stall sales', coin(r.sales))}${row('Special orders', coin(r.orders))}${row('Quick sales', coin(r.quick))}
    ${row('Flowers sold / picked', `<b>${r.sold} / ${r.picked}</b>`)}${row('Wilted', `<b>${r.wilted}</b>`)}
    ${row('Stall fee', `<b class="warn">−${r.fee}</b>`)}${row('Coins now', coin(s.coins))}</ul>
    <div class="footer">${button('sleep', 'Sleep until tomorrow', '', false, 'wide')}${button('house', 'House', '', false, 'ghost wide')}${button('menu', 'Main menu', '', false, 'ghost wide')}</div>`;
}

export function hint(s: State): string {
  if (s.phase !== 'day') return '';
  if (s.water === 0 && s.beds.some((p) => p && !p.watered)) return 'Your can is empty. Fill it at the pond on the right.';
  if (!s.hints) return '';
  if (s.soldTotal + s.ordersDone > 0) return '';
  if (R.total(s.stall)) return 'Customers will buy from your stall. Keep growing!';
  if (R.total(s.crate)) return 'Walk down to the stall and put your flowers out.';
  if (s.beds.some((p) => p && p.progress >= 1)) return 'Stand by a blooming plot and press Harvest.';
  if (s.beds.some((p) => p && !p.watered)) return 'Stand by the dry plot and press Water.';
  if (s.beds.some(Boolean)) return 'Growing… watch the bar fill.';
  return 'Walk to an empty plot with the joystick, then press Plant.';
}
