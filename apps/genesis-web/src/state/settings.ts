import { create } from 'zustand';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

/** What each graphics preset turns on. Everything scales down gracefully so Low runs on integrated GPUs. */
export interface GraphicsProfile {
  /** Shadow map size in texels; 0 disables shadows. */
  shadowMap: number;
  softShadows: boolean;
  ambientOcclusion: boolean;
  bloom: boolean;
  /** Terrain heightfield resolution (cells per side). */
  terrainGrid: number;
  /** Scattered rocks on the landing patch. */
  rocks: number;
  /** Weather and dust particles. */
  particles: number;
  /** Render resolution divisor (1 = native). */
  renderScale: number;
  /** Background stars on the planet sky. */
  skyStars: number;
  /** Rock towers, columns and ice blocks on the landing patch. */
  formations: number;
  /** Trees, shrubs and grass tufts, relative to High. */
  vegetation: number;
  /** Cascaded shadow maps (sharp near the explorer, still present far away). */
  cascades: boolean;
  /** Light shafts from the star through air and canopy. */
  godRays: boolean;
  /** Distance beyond which animals and small plants are not drawn, m. */
  drawDistance: number;
}

export const GRAPHICS: Record<GraphicsPreset, GraphicsProfile> = {
  low: { shadowMap: 0, softShadows: false, ambientOcclusion: false, bloom: false, terrainGrid: 128, rocks: 150, particles: 300, renderScale: 1.5, skyStars: 800, formations: 10, vegetation: 0.35, cascades: false, godRays: false, drawDistance: 140 },
  medium: { shadowMap: 1024, softShadows: false, ambientOcclusion: false, bloom: false, terrainGrid: 192, rocks: 450, particles: 900, renderScale: 1.25, skyStars: 1600, formations: 22, vegetation: 0.6, cascades: false, godRays: false, drawDistance: 200 },
  high: { shadowMap: 2048, softShadows: true, ambientOcclusion: true, bloom: true, terrainGrid: 256, rocks: 1000, particles: 2000, renderScale: 1, skyStars: 3000, formations: 40, vegetation: 1, cascades: true, godRays: false, drawDistance: 280 },
  ultra: { shadowMap: 4096, softShadows: true, ambientOcclusion: true, bloom: true, terrainGrid: 384, rocks: 1800, particles: 4000, renderScale: 1, skyStars: 5000, formations: 60, vegetation: 1.5, cascades: true, godRays: true, drawDistance: 380 },
};

export interface Settings {
  graphics: GraphicsPreset;
  /** 0..1 volumes. */
  master: number;
  music: number;
  effects: number;
  ambience: number;
  muted: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  /** Show short how-to tips the first time each control matters. */
  tutorials: boolean;
  /** The generated rover model, or the procedural one with articulated wheels. */
  roverModel: 'higgsfield' | 'procedural';
  /** Play the Big Bang when a new universe is created. */
  bigBangIntro: boolean;
}

const KEY = 'project-genesis-settings-v1';

export function defaultSettings(): Settings {
  // Pick a sensible start: Medium on small/low-DPR screens, High otherwise.
  const strong = typeof window !== 'undefined' && (navigator.hardwareConcurrency ?? 4) >= 8;
  return { graphics: strong ? 'high' : 'medium', master: 0.8, music: 0.5, effects: 0.8, ambience: 0.7, muted: false, mouseSensitivity: 1, invertY: false, tutorials: true, roverModel: 'higgsfield', bigBangIntro: true };
}

function load(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (raw) return { ...defaultSettings(), ...JSON.parse(raw) };
  } catch {
    /* fall through to defaults */
  }
  return defaultSettings();
}

interface SettingsUi extends Settings {
  open: boolean;
  update(p: Partial<Settings>): void;
  setOpen(open: boolean): void;
}

export const useSettings = create<SettingsUi>((set, get) => ({
  ...load(),
  open: false,
  update: (p) => {
    set(p);
    const { open: _o, update: _u, setOpen: _s, ...persist } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify(persist));
    } catch {
      /* private mode: keep for this session */
    }
  },
  setOpen: (open) => set({ open }),
}));

export const graphicsProfile = (): GraphicsProfile => GRAPHICS[useSettings.getState().graphics];
