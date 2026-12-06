import { create } from 'zustand';
import { useSettings } from './settings.ts';
import { MEDIA, probeMedia } from '../media.ts';
import { useGenesis } from './store.ts';

/**
 * One-time tutorial hints. Each shows once per device, in order, and is read aloud when a
 * narration recording ships with the build (public/audio/vo/<key>.mp3). Turning tutorials off
 * in Settings stops new hints.
 */
export const TIPS = {
  welcome: 'Welcome to Genesis. Everything you see here is computed from physics. Nothing is painted on.',
  galaxies: 'These points of light are galaxies. Click one to fly in and look at its stars.',
  save: 'Your universe is saved on this device. The same seed always makes the same universe.',
  star: 'Pick a star to see its planets. The colour of a star tells you how hot it is.',
  planet: 'Select a planet to read its gravity, temperature and air. Every number shows how sure we are of it.',
  water: 'Liquid water needs the right pressure and temperature. Look for worlds in the habitable zone.',
  land: 'When a world has solid ground, you can send the rover down to the surface.',
  hypotheses: 'Each idea about how life began has its own conditions. Check which ones this world meets.',
  terraform: 'If a world meets even one condition, you can try to terraform it. Physics decides whether it holds.',
  runaway: 'Careful. Too much greenhouse warming can trigger a runaway, and the oceans boil away.',
  drive: 'Drive with W, A, S and D. Press space to fire the hop thrusters. Gravity decides how high you go.',
  mast: 'Press V to switch to the mast camera and look around.',
  sample: 'Press Q to scan the ground, and E to collect a rock sample. Its chemistry comes from how this planet formed.',
  weather: 'The weather here follows the air. No atmosphere means no wind, and no sound.',
  life: 'Seed the world and let time run. Life is never guaranteed.',
  evolution: 'Watch lineages split as they adapt. New species appear when populations drift apart.',
  predators: 'Some lineages will learn to hunt. Food chains form on their own.',
  plants: 'Plants take colours that suit their star. Under a red sun, leaves can look almost black.',
  log: 'Open the mission log to see your objectives and the theories you have unlocked.',
  second: 'One living world is a curiosity. Find a second, and it becomes a pattern.',
  deep: 'Run deep time to see what this biosphere becomes over millions of years. Oxygen has to build up before anything large can live.',
  animals: 'Animals live here. Drive close to one and press Q to add it to your field guide.',
  foot: 'Press F to step out and explore on foot. Click to look around, and press F beside the rover to climb back in.',
} as const;

export type TipKey = keyof typeof TIPS;

const STORE = 'project-genesis-tips-v1';
const MIN_MS = 6500;

let seenCache: Set<string> | null = null;
function loadSeen(): Set<string> {
  if (seenCache) return seenCache;
  try {
    seenCache = new Set(JSON.parse(localStorage.getItem(STORE) ?? '[]') as string[]);
  } catch {
    seenCache = new Set();
  }
  return seenCache;
}

interface Queued {
  key: TipKey;
  /** The screen the hint belongs to; it is dropped if the player has moved on. */
  screen: string;
}

interface TipsState {
  current: TipKey | null;
  queue: Queued[];
}

export const useTips = create<TipsState>(() => ({ current: null, queue: [] }));

let voice: HTMLAudioElement | null = null;
let timer = 0;

function show(key: TipKey) {
  // A hint counts as seen once it is actually shown.
  const seen = loadSeen();
  seen.add(key);
  localStorage.setItem(STORE, JSON.stringify([...seen]));
  useTips.setState({ current: key });
  clearTimeout(timer);
  timer = window.setTimeout(dismissTip, MIN_MS);
  void probeMedia(MEDIA.voice(key)).then((url) => {
    if (!url || useTips.getState().current !== key) return;
    const s = useSettings.getState();
    voice?.pause();
    voice = new Audio(url);
    voice.volume = s.muted ? 0 : Math.min(1, s.master * Math.max(s.effects, 0.4));
    voice.onloadedmetadata = () => {
      if (useTips.getState().current !== key || !voice) return;
      clearTimeout(timer);
      timer = window.setTimeout(dismissTip, Math.max(MIN_MS, voice.duration * 1000 + 1500));
    };
    void voice.play().catch(() => {});
  });
}

/** Queue a hint; it is ignored if already seen, queued, or if tutorials are off. */
export function tip(key: TipKey) {
  const seen = loadSeen();
  if (seen.has(key) || !useSettings.getState().tutorials) return;
  const { current, queue } = useTips.getState();
  if (current === key || queue.some((q) => q.key === key)) return;
  const screen = useGenesis.getState().screen;
  if (current) useTips.setState({ queue: [...queue, { key, screen }] });
  else show(key);
}

export function dismissTip() {
  clearTimeout(timer);
  voice?.pause();
  voice = null;
  const screen = useGenesis.getState().screen;
  const queue = useTips.getState().queue.filter((q) => q.screen === screen);
  const [next, ...rest] = queue;
  useTips.setState({ current: null, queue: rest });
  if (next) timer = window.setTimeout(() => show(next.key), 600);
}

/** Forget which hints were shown, so they play again. */
export function resetTips() {
  localStorage.removeItem(STORE);
  seenCache = null;
}
