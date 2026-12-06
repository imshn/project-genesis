import { create } from 'zustand';
import type { SimEvent, InterventionSpec } from '@genesis/simulation';
import type { SaveSummary } from '@genesis/storage';
import { defaultUniverseConfig, type UniverseConfig, type UniverseView } from '@genesis/universe';
import type { PlanetarySystem } from '@genesis/planetary';
import type { FieldPayload, GalaxyDetail, NBodyPayload } from '../sim/protocol.ts';

export type Screen = 'create' | 'bigbang' | 'cosmic' | 'system' | 'lab' | 'surface' | 'life';
export type Panel = 'inspector' | 'galaxy' | 'journal' | 'interventions' | 'diagnostics' | 'saves';

export interface QualitySettings {
  /** Billboard size in world units. */
  pointSize: number;
  /** Additive brightness multiplier. */
  brightness: number;
  /** Render resolution scale (1 = native, 2 = half). */
  hardwareScaling: number;
  /** Prefer WebGPU when the browser supports it. */
  preferWebGPU: boolean;
  showBox: boolean;
  showGalaxies: boolean;
}

interface GenesisState {
  screen: Screen;
  draftConfig: UniverseConfig;
  config: UniverseConfig | null;
  field: FieldPayload | null;
  nbody: NBodyPayload | null;
  /** Long-running worker job (N-body run), shown as a progress bar. */
  progress: { label: string; fraction: number } | null;
  view: UniverseView | null;
  journal: SimEvent[];
  interventions: Record<string, InterventionSpec[]>;
  playing: boolean;
  tickMs: number;
  fps: number;
  renderer: string;
  panel: Panel;
  error: { message: string; issues?: readonly string[] } | null;
  saves: SaveSummary[];
  selectedGalaxy: string | null;
  galaxyDetail: GalaxyDetail | null;
  system: PlanetarySystem | null;
  /** The system exactly as generated, before any terraforming the player applied. */
  baseSystem: PlanetarySystem | null;
  selectedPlanet: number | null;
  /** Years of system time per real second in the system view. */
  systemSpeed: number;
  /** Index of the planet being explored in adventure mode. */
  landing: number | null;
  /** Index of the planet whose biosphere is being simulated. */
  life: number | null;
  /** Screen to return to when leaving the chemistry lab. */
  labReturn: Screen;
  quality: QualitySettings;
  set(partial: Partial<GenesisState>): void;
  applyView(view: UniverseView, eventsFrom: number, tickMs: number, playing: boolean): void;
}

export const useGenesis = create<GenesisState>((set) => ({
  screen: 'create',
  labReturn: 'cosmic',
  landing: null,
  life: null,
  draftConfig: defaultUniverseConfig(randomSeed()),
  config: null,
  field: null,
  nbody: null,
  progress: null,
  view: null,
  journal: [],
  interventions: {},
  playing: false,
  tickMs: 0,
  fps: 0,
  renderer: '',
  panel: 'inspector',
  error: null,
  saves: [],
  selectedGalaxy: null,
  galaxyDetail: null,
  system: null,
  baseSystem: null,
  selectedPlanet: null,
  systemSpeed: 0.1,
  quality: { pointSize: 0.6, brightness: 1, hardwareScaling: 1, preferWebGPU: true, showBox: true, showGalaxies: true },
  set: (partial) => set(partial),
  applyView: (view, eventsFrom, tickMs, playing) =>
    set((s) => ({ view, tickMs, playing, journal: s.journal.slice(0, eventsFrom).concat(view.newEvents) })),
}));

export function randomSeed(): string {
  const words = ['aurora', 'basalt', 'cinder', 'drift', 'ember', 'fathom', 'gleam', 'halcyon', 'iris', 'jade', 'krypton', 'lumen', 'meridian', 'nimbus', 'onyx', 'prism', 'quasar', 'rift', 'solstice', 'tidal', 'umbra', 'vesper', 'zenith'];
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return `${words[a[0] % words.length]}-${(a[1] % 100000).toString().padStart(5, '0')}`;
}
