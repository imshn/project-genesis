import { create } from 'zustand';
import { campaignState, createCampaignStore, newUnlocks, type CampaignEvent, type CampaignState, type Unlock } from '@genesis/campaign';
import { useGenesis } from './store.ts';

const store = createCampaignStore();

/** Events as the views send them: the universe and time are filled in here. */
type Draft = CampaignEvent extends infer E ? (E extends CampaignEvent ? Omit<E, 'universeSeed' | 'at'> : never) : never;

interface CampaignUi {
  seed: string | null;
  events: CampaignEvent[];
  state: CampaignState;
  toasts: (Unlock & { key: number })[];
  open: boolean;
  set(p: Partial<CampaignUi>): void;
  dismiss(key: number): void;
}

export const useCampaign = create<CampaignUi>((set) => ({
  seed: null,
  events: [],
  state: campaignState([]),
  toasts: [],
  open: false,
  set: (p) => set(p),
  dismiss: (key) => set((s) => ({ toasts: s.toasts.filter((t) => t.key !== key) })),
}));

let toastKey = 0;
let queue: Promise<void> = Promise.resolve();

function currentSeed(): string {
  return String(useGenesis.getState().config?.seed ?? 'genesis');
}

/** Load the campaign log of the current universe (no toasts for what was already done). */
export function loadCampaign(): Promise<void> {
  const seed = currentSeed();
  queue = queue.then(async () => {
    const events = await store.list(seed);
    useCampaign.getState().set({ seed, events, state: campaignState(events), toasts: [] });
  });
  return queue;
}

/** Record a finding. Serialised so rapid events never race each other. */
export function track(draft: Draft): Promise<void> {
  const seed = currentSeed();
  queue = queue.then(async () => {
    const ui = useCampaign.getState();
    if (ui.seed !== seed) {
      const events = await store.list(seed);
      ui.set({ seed, events, state: campaignState(events), toasts: [] });
    }
    const e = { ...draft, universeSeed: seed, at: new Date().toISOString() } as CampaignEvent;
    await store.record(e);
    const events = await store.list(seed);
    const prev = useCampaign.getState().state;
    const next = campaignState(events);
    const fresh = newUnlocks(prev, next).map((u) => ({ ...u, key: ++toastKey }));
    useCampaign.getState().set({ events, state: next, toasts: [...useCampaign.getState().toasts, ...fresh].slice(-4) });
    for (const t of fresh) setTimeout(() => useCampaign.getState().dismiss(t.key), 6000);
  }).catch((err) => console.warn('campaign', err));
  return queue;
}

export async function resetCampaign(): Promise<void> {
  await store.clear(currentSeed());
  await loadCampaign();
}

if (typeof window !== 'undefined') (window as unknown as { genesisCampaign?: () => CampaignState }).genesisCampaign = () => useCampaign.getState().state;

import type { Planet } from '@genesis/planetary';

/** The planet-model facts the campaign reads. */
export function planetFacts(p: Planet) {
  return { composition: p.composition, inHabitableZone: p.inHabitableZone, potentiallyHabitable: p.potentiallyHabitable, tSurface: p.tSurface, gravity: p.gravity };
}
