export type Sound = 'tap' | 'plant' | 'water' | 'pop' | 'coin' | 'unlock';

const MUTE_KEY = 'springshop.muted';
let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch (error) {
  console.warn('Sound setting unavailable', error);
}

export const isMuted = (): boolean => muted;

export function toggleMute(): void {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch (error) {
    console.warn('Could not store sound setting', error);
  }
}

function tone(from: number, to: number, length: number, delay = 0, type: OscillatorType = 'sine', volume = 0.12): void {
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length);
}

const SOUNDS: Record<Sound, () => void> = {
  tap: () => tone(600, 500, 0.05),
  plant: () => tone(140, 50, 0.14, 0, 'triangle', 0.25),
  water: () => { tone(400, 900, 0.1); tone(700, 300, 0.12, 0.07); },
  pop: () => tone(300, 900, 0.08, 0, 'square', 0.06),
  coin: () => { tone(988, 988, 0.08); tone(1319, 1319, 0.2, 0.07); },
  unlock: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.3, i * 0.08, 'triangle')),
};

/** Browsers only allow audio after a tap, so the context is created on first use. */
export function play(sound: Sound): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    SOUNDS[sound]();
  } catch (error) {
    console.warn('Audio failed', error);
  }
}
