import { createSaveStore, type SaveFile } from '@genesis/storage';
import type { UniverseConfig } from '@genesis/universe';
import { useGenesis } from '../state/store.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import { applyPlans } from '../state/worlds.ts';

/** Bridge between React UI and the simulation worker. */
class SimulationClient {
  private worker: Worker | null = null;
  private store = createSaveStore();

  private ensure(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./simulation.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.handle(e.data);
      this.worker.onerror = (e) => useGenesis.getState().set({ error: { message: `Simulation worker crashed: ${e.message}` } });
    }
    return this.worker;
  }

  private send(msg: ToWorker): void {
    this.ensure().postMessage(msg);
  }

  private handle(msg: FromWorker): void {
    const s = useGenesis.getState();
    switch (msg.type) {
      case 'ready':
        s.set({ progress: null, nbody: msg.field.nbody, config: msg.config, field: msg.field, interventions: msg.interventions, view: msg.view, journal: [...msg.view.newEvents], screen: s.screen === 'bigbang' ? 'bigbang' : 'cosmic', error: null, playing: false });
        break;
      case 'view':
        s.applyView(msg.view, msg.eventsFrom, msg.tickMs, msg.playing);
        break;
      case 'progress':
        s.set({ progress: msg.fraction >= 1 ? null : { label: msg.label, fraction: msg.fraction } });
        break;
      case 'trajectory':
        s.set({ nbody: msg.nbody, progress: null });
        break;
      case 'system':
        s.set({ baseSystem: msg.system, system: msg.system ? applyPlans(msg.system) : null, ...(msg.system ? {} : { screen: 'cosmic', error: { message: 'That star has no planetary system to show (only main-sequence stars are supported).' } }) });
        break;
      case 'galaxy':
        s.set({ galaxyDetail: msg.detail });
        break;
      case 'saved':
        void this.persist(msg.file);
        break;
      case 'error':
        s.set({ progress: null, error: { message: msg.message, ...(msg.issues ? { issues: msg.issues } : {}) } });
        break;
    }
  }

  create(config: UniverseConfig): void {
    this.send({ type: 'create', config });
  }
  play(): void {
    this.send({ type: 'play' });
  }
  pause(): void {
    this.send({ type: 'pause' });
  }
  setRate(rate: number, mode: 'linear' | 'logarithmic'): void {
    this.send({ type: 'setRate', rate, mode });
  }
  seek(timeSeconds: number): void {
    this.send({ type: 'seek', timeSeconds });
  }
  intervene(subsystem: string, key: string, value: number): void {
    this.send({ type: 'intervene', subsystem, key, value });
  }
  inspectGalaxy(id: string): void {
    useGenesis.getState().set({ selectedGalaxy: id, panel: 'galaxy', galaxyDetail: null });
    this.send({ type: 'inspectGalaxy', id });
  }
  inspectSystem(galaxyId: string, starIndex: number): void {
    this.send({ type: 'inspectSystem', galaxyId, starIndex });
    // Dive into the galaxy before the system view takes over (skipped when there is no renderer).
    const r = (window as unknown as { genesisRenderer?: { flyTo(id: string, ms?: number): Promise<void> } }).genesisRenderer;
    const go = () => useGenesis.getState().set({ screen: 'system', selectedPlanet: null });
    useGenesis.getState().set({ system: null, baseSystem: null });
    if (r && useGenesis.getState().screen === 'cosmic') void r.flyTo(galaxyId, 1000).then(go);
    else go();
  }
  leaveSystem(): void {
    useGenesis.getState().set({ screen: 'cosmic', system: null, baseSystem: null, selectedPlanet: null });
  }
  save(name: string): void {
    this.send({ type: 'save', id: `save-${Date.now().toString(36)}`, name });
  }

  private async persist(file: SaveFile): Promise<void> {
    try {
      await this.store.save(file);
      await this.refreshSaves();
    } catch (e) {
      useGenesis.getState().set({ error: { message: `Save failed: ${(e as Error).message}` } });
    }
  }

  async refreshSaves(): Promise<void> {
    useGenesis.getState().set({ saves: await this.store.list() });
  }

  async load(id: string): Promise<void> {
    try {
      this.send({ type: 'load', file: await this.store.load(id) });
    } catch (e) {
      useGenesis.getState().set({ error: { message: `Load failed: ${(e as Error).message}` } });
    }
  }

  async remove(id: string): Promise<void> {
    await this.store.remove(id);
    await this.refreshSaves();
  }
}

export const simulation = new SimulationClient();
