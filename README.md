# 🌷 Spring Shop

Grow flowers, sell them at your stall and become a Master Gardener. Mobile-first retro pixel-art web game.

## How to play
Each day lasts about 3 minutes.

1. **Morning:** check the weather and the popular flower.
2. **Day:** plant, water, weed and harvest. Carry flowers in your basket, display flowers on your stall, set a price and fill special orders.
3. **Evening:** review sales, pay the stall fee, buy upgrades.

Walk your gardener around the plots, stall and shed, and press **Interact** when you are close.

| | Move | Interact | Change seed |
|---|---|---|---|
| Touch | Joystick | Button | Seed button |
| Keyboard | WASD / arrows | E / Space | Q / R |
| Gamepad | Left stick / D-pad | A | Bumpers |

Open your inventory with the bottom button, I or Y. Active orders are listed at the top left, and the light fades from day to dusk.

**Water:** your can holds a few waterings. Fill it at the pond, or buy a well or pump and put it closer. Auto-Water and Sprinklers water plots for you. Buy them at the house, then place them from your inventory. Move them with **Move** (M / X).

Flowers wilt after two days. The day pauses when the tab is hidden or a panel is open.

## Develop
```bash
npm install
npm run dev
npm test
npm run build
```

Deploy on Vercel with the Vite preset (build `npm run build`, output `dist`).

Progress is saved in the browser. Use Export/Import on the menu to back it up.
