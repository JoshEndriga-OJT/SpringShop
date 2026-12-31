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
  tap: () => tone(660, 660, 0.04, 0, 'square', 0.05),
  plant: () => tone(160, 60, 0.12, 0, 'square', 0.12),
  water: () => [500, 700, 900].forEach((f, i) => tone(f, f * 0.7, 0.05, i * 0.05, 'square', 0.05)),
  pop: () => tone(330, 990, 0.09, 0, 'square', 0.07),
  coin: () => { tone(988, 988, 0.07, 0, 'square', 0.07); tone(1319, 1319, 0.18, 0.07, 'square', 0.07); },
  unlock: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, i * 0.09, 'square', 0.07)),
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
