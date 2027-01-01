import type { Point } from '../game/world';

export type Command = 'interact' | 'bag' | 'move' | 'drop' | 'prevSeed' | 'nextSeed' | 'back' | 'up' | 'down';

const KEYS: Record<string, Point> = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 }, KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};
const PAD: Record<number, Command> = { 0: 'interact', 1: 'back', 2: 'move', 3: 'bag', 4: 'prevSeed', 5: 'nextSeed', 12: 'up', 13: 'down' };

/** Merges keyboard, on-screen joystick and gamepad into one direction. */
export function createInput(stick: HTMLElement, knob: HTMLElement, run: (c: Command) => void, playing: () => boolean) {
  const held = new Set<string>();
  const touch = { x: 0, y: 0 };
  const pressed = new Set<number>();
  let pointer: number | null = null;

  const moveStick = (event: PointerEvent) => {
    const r = stick.getBoundingClientRect();
    const reach = r.width / 2;
    let x = (event.clientX - r.left - reach) / reach;
    let y = (event.clientY - r.top - reach) / reach;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    touch.x = x;
    touch.y = y;
    knob.style.transform = `translate(${x * 32}px, ${y * 32}px)`;
  };
  const release = () => {
    pointer = null;
    touch.x = touch.y = 0;
    knob.style.transform = '';
  };
  const reset = () => {
    held.clear();
    release();
  };

  stick.addEventListener('pointerdown', (e) => {
    pointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === pointer) moveStick(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stick.addEventListener(type, release);

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // The inventory key also has to work while the inventory popup is open.
    if (e.code === 'KeyI') {
      if (!e.repeat) run('bag');
      return;
    }
    if (!playing()) {
      if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'ArrowLeft' || e.code === 'KeyA') run('up');
      else if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'ArrowRight' || e.code === 'KeyD') run('down');
      else if (e.code === 'KeyQ') { if (!e.repeat) run('prevSeed'); }
      else if (e.code === 'KeyR') { if (!e.repeat) run('nextSeed'); }
      else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') { if (!e.repeat) run('interact'); }
      else if (e.code === 'Escape') { if (!e.repeat) run('back'); }
      else return;
      e.preventDefault();
      return;
    }
    if (KEYS[e.code]) held.add(e.code);
    else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
      if (!e.repeat) run('interact');
    } else if (e.code === 'KeyM') {
      if (!e.repeat) run('move');
    } else if (e.code === 'KeyG') {
      if (!e.repeat) run('drop');
    } else if (e.code === 'Escape') run('back');
    else if (e.code === 'KeyQ') run('prevSeed');
    else if (e.code === 'KeyR') run('nextSeed');
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', reset);

  return {
    reset,
    /** Call once per frame: fires gamepad buttons and returns the direction. */
    poll(): Point {
      let x = touch.x;
      let y = touch.y;
      for (const code of held) {
        x += KEYS[code].x;
        y += KEYS[code].y;
      }
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (pad) {
        const dead = (v = 0) => (Math.abs(v) > 0.22 ? v : 0);
        x += dead(pad.axes[0]) + (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0);
        y += dead(pad.axes[1]);
        if (playing()) y += (pad.buttons[13]?.pressed ? 1 : 0) - (pad.buttons[12]?.pressed ? 1 : 0);
        pad.buttons.forEach((button, i) => {
          if (button.pressed && !pressed.has(i) && PAD[i]) run(PAD[i]);
          if (button.pressed) pressed.add(i);
          else pressed.delete(i);
        });
      }
      const length = Math.hypot(x, y);
      return length > 1 ? { x: x / length, y: y / length } : { x, y };
    },
  };
}
