export const DAY_SECONDS = 210;
export const TILE = 16;
export const START_COINS = 50;
export const GRASS_SEED_PRICE = 15;
export const GRASS_GROW_SECONDS = 6;
export const SHED_PRICE = 250;

export interface Flower {
  name: string;
  seed: number;
  grow: number;
  sell: number;
  unlock: number;
  color: string;
}

const f = (name: string, seed: number, grow: number, sell: number, unlock: number, color: string): Flower =>
  ({ name, seed, grow, sell, unlock, color });

export const FLOWERS: readonly Flower[] = [
  f('Mint Shoot', 10, 10, 25, 0, '#6ee7a8'),
  f('Sun Daisy', 25, 25, 65, 120, '#ffe066'),
  f('Blue Clover', 60, 45, 145, 380, '#6ab7ff'),
  f('Red Poppy', 110, 75, 265, 850, '#ff5d6c'),
  f('Moon Fern', 190, 120, 460, 1600, '#a9e5e0'),
  f('Gold Marigold', 320, 160, 780, 3000, '#ffab2e'),
  f('Amber Moss', 500, 210, 1220, 5200, '#d99a3d'),
  f('Silver Lavender', 750, 260, 1850, 8500, '#c7b8ff'),
  f('Night Orchid', 1100, 320, 2750, 13000, '#d46cf0'),
  f('Glass Lotus', 1600, 400, 4050, 20000, '#bdf3ff'),
];

export type UpgradeId =
  | 'shovel' | 'sprinkler' | 'raincoat' | 'clock' | 'weather' | 'soil' | 'clip' | 'can' | 'bot' | 'helper' | 'boots'
  | 'shelf' | 'awning' | 'ribbon'
  | 'pots' | 'lantern' | 'gnome' | 'fountain';

export interface Upgrade {
  name: string;
  info: string;
  group: 'Gear' | 'Stall' | 'Decor';
  prices: number[];
}

export const UPGRADES: Record<UpgradeId, Upgrade> = {
  shovel: { name: 'Shovel', info: 'Dig faster and more 1×1 tiles at once', group: 'Gear', prices: [180, 550, 1400] },
  sprinkler: { name: 'Sprinkler Radius', info: 'Waters a wider circle (1 → 2 → 3 tiles)', group: 'Gear', prices: [450, 1200] },
  raincoat: { name: 'Raincoat', info: 'Auto-worn on rainy days to keep full speed', group: 'Gear', prices: [350] },
  clock: { name: 'Clock', info: 'Shows the time-of-day dial in the header', group: 'Gear', prices: [180] },
  weather: { name: 'Weather Report', info: 'Shows today and the next 2 days of weather', group: 'Gear', prices: [220] },
  soil: { name: 'Rich Soil', info: '10% shorter grow time per level', group: 'Gear', prices: [200, 600, 1800, 4500] },
  clip: { name: 'Quick Tools', info: 'Garden actions are twice as fast', group: 'Gear', prices: [500] },
  can: { name: 'Bigger Can', info: '+4 waterings per fill', group: 'Gear', prices: [100, 400, 1200] },
  bot: { name: 'Kid Helper', info: 'A kid employee who plants, waters, harvests & stocks your stall', group: 'Gear', prices: [1200] },
  helper: { name: 'Helper Training', info: 'Faster walking and working speed for your kid helper', group: 'Gear', prices: [600, 1500, 3200] },
  boots: { name: 'Trail Boots', info: 'Walk 15% faster per level', group: 'Gear', prices: [250, 1200] },
  shelf: { name: 'Bigger Shelf', info: '+4 flowers on display per level', group: 'Stall', prices: [150, 700, 2500] },
  awning: { name: 'Bright Awning', info: 'Customers arrive more often', group: 'Stall', prices: [300, 1400, 4000] },
  ribbon: { name: 'Gift Ribbons', info: '+5% on stall sales per level', group: 'Stall', prices: [400, 2000] },
  pots: { name: 'Clay Pots', info: '+5% on stall sales', group: 'Decor', prices: [250] },
  lantern: { name: 'Lanterns', info: 'Customers arrive a bit more often', group: 'Decor', prices: [650] },
  gnome: { name: 'Garden Gnome', info: 'Half as many weeds', group: 'Decor', prices: [900] },
  fountain: { name: 'Fountain', info: '10% faster growth', group: 'Decor', prices: [3500] },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];
export const GEAR_IDS = UPGRADE_IDS.filter((id) => UPGRADES[id].group === 'Gear');

export type PriceLevel = 'low' | 'fair' | 'high';
export const PRICES: Record<PriceLevel, { mult: number; chance: number; label: string }> = {
  low: { mult: 1.1, chance: 0.95, label: 'Low' },
  fair: { mult: 1.35, chance: 0.75, label: 'Fair' },
  high: { mult: 1.7, chance: 0.45, label: 'High' },
};

export type Weather = 'clear' | 'sun' | 'rain' | 'cold';
export const WEATHER: Record<Weather, { icon: string; name: string; info: string }> = {
  clear: { icon: '⛅', name: 'Calm', info: 'A normal day.' },
  sun: { icon: '☀️', name: 'Sunburst', info: 'Very hot! Watered flowers grow 25% faster.' },
  rain: { icon: '🌧️', name: 'Light Rain', info: 'Planted plots water themselves.' },
  cold: { icon: '❄️', name: 'Cold Snap', info: 'Chilly day — flowers grow 20% slower.' },
};

export interface Award {
  id: string;
  name: string;
  goal: string;
  reward: number;
}

export const AWARDS: readonly Award[] = [
  { id: 'first', name: 'First Sale', goal: 'Sell a flower', reward: 20 },
  { id: 'mint', name: 'Mint Condition', goal: 'Harvest 50 Mint Shoots', reward: 150 },
  { id: 'orders', name: 'Reliable Florist', goal: 'Complete 10 special orders', reward: 300 },
  { id: 'harvest', name: 'Green Thumb', goal: 'Harvest 250 flowers', reward: 600 },
  { id: 'week', name: 'One Week Open', goal: 'Finish day 7', reward: 500 },
  { id: 'beds', name: 'Full Garden', goal: 'Dig 12 plots', reward: 1000 },
  { id: 'all', name: 'Botanist', goal: 'Unlock all 10 flowers', reward: 2000 },
  { id: 'master', name: 'Master Gardener', goal: 'All flowers, 12 plots and gear', reward: 5000 },
];

export type DeviceType = 'sprinkler' | 'well' | 'pump';
export const DEVICES: Record<DeviceType, { name: string; info: string; price: number; max: number }> = {
  sprinkler: { name: 'Sprinkler', info: 'Waters a circle around it (upgradable 1→3)', price: 900, max: 8 },
  well: { name: 'Well', info: 'Fill your can wherever you place it', price: 400, max: 1 },
  pump: { name: 'Water Pump', info: 'Fills your can as you walk past', price: 1800, max: 1 },
};
export const DEVICE_TYPES = Object.keys(DEVICES) as DeviceType[];
