/// <reference lib="webworker" />
import { GYR, GenesisError, ValidationError } from '@genesis/core';
import { migrateAndValidate } from '@genesis/storage';
import { Universe } from '@genesis/universe';
import { generateSystem } from '@genesis/planetary';
import type { FromWorker, NBodyPayload, ToWorker } from './protocol.ts';

/**
 * Simulation worker: owns the one authoritative Universe. The UI thread never simulates;
 * it renders the views this worker publishes. Ticks are driven by a fixed-rate loop here,
 * independent of the render frame rate.
 */
const TICK_INTERVAL_MS = 1000 / 30;

let universe: Universe | null = null;
let playing = false;
let sentEvents = 0;
let lastTickMs = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let sentTrajectory = '';

function nbodyPayload(u: Universe): { payload: NBodyPayload | null; transfer: Transferable[] } {
  const t = u.structure.trajectory;
  sentTrajectory = u.structure.trajectoryVersion;
  if (!t) return { payload: null, transfer: [] };
  const displacement = t.displacement.map((d) => d.slice());
  const a = t.a.slice();
  return { payload: { version: sentTrajectory, a, scale: t.scale, displacement }, transfer: [a.buffer, ...displacement.map((d) => d.buffer)] };
}

/** A new N-body run (after an intervention or a restore across one) must reach the renderer. */
function syncTrajectory(): void {
  if (!universe || universe.structure.trajectoryVersion === sentTrajectory) return;
  const { payload, transfer } = nbodyPayload(universe);
  post({ type: 'trajectory', nbody: payload }, transfer);
}

const post = (msg: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer);

function publish(): void {
  if (!universe) return;
  const from = Math.min(sentEvents, universe.engine.history.length);
  const view = universe.view(from);
  sentEvents = view.eventCount;
  post({ type: 'view', view, eventsFrom: from, tickMs: lastTickMs, playing });
}

function loop(): void {
  if (!universe || !playing) return;
  const t0 = performance.now();
  try {
    universe.engine.step();
  } catch (e) {
    playing = false;
    reportError(e);
  }
  lastTickMs = performance.now() - t0;
  syncTrajectory();
  const clock = universe.engine.clock('cosmic');
  if (universe.cosmology.ended || clock.time >= clock.bounds[1]) playing = false;
  publish();
}

function ready(u: Universe): void {
  universe = u;
  sentEvents = 0;
  u.structure.onProgress = (label, fraction) => post({ type: 'progress', label, fraction });
  const nb = nbodyPayload(u);
  const f = u.structure.field;
  // Copy so the subsystem keeps its own arrays; the copies are transferred zero-copy.
  const displacement = f.displacement.slice();
  const eigenvalues = f.eigenvalues.slice();
  const view = u.view(0);
  sentEvents = view.eventCount;
  post(
    {
      type: 'ready',
      config: u.config,
      field: { n: f.n, boxSize: f.boxSize, displacement, eigenvalues, webThreshold: u.structure.config.webThreshold, nbody: nb.payload },
      interventions: { cosmology: u.cosmology.interventions() },
      view,
    },
    [displacement.buffer, eigenvalues.buffer, ...nb.transfer],
  );
  timer ??= setInterval(loop, TICK_INTERVAL_MS);
}

function reportError(e: unknown): void {
  if (e instanceof ValidationError) post({ type: 'error', message: e.message, issues: e.issues });
  else if (e instanceof GenesisError || e instanceof Error) post({ type: 'error', message: e.message });
  else post({ type: 'error', message: String(e) });
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'create':
        playing = false;
        ready(new Universe(msg.config));
        break;
      case 'load':
        playing = false;
        ready(Universe.fromSave(migrateAndValidate(msg.file)));
        break;
      case 'play':
        playing = true;
        break;
      case 'pause':
        playing = false;
        publish();
        break;
      case 'setRate':
        universe?.engine.enqueue({ type: 'setRate', clock: 'cosmic', rate: msg.rate, mode: msg.mode });
        break;
      case 'seek':
        if (universe) {
          universe.engine.seek('cosmic', msg.timeSeconds);
          syncTrajectory();
          publish();
        }
        break;
      case 'intervene':
        universe?.engine.enqueue({ type: 'intervene', subsystem: msg.subsystem, key: msg.key, value: msg.value });
        if (!playing && universe) {
          universe.engine.step();
          syncTrajectory();
          publish();
        }
        break;
      case 'inspectGalaxy': {
        if (!universe) break;
        const summary = universe.galaxies.summaries().find((g) => g.id === msg.id);
        if (!summary) {
          post({ type: 'galaxy', detail: null });
          break;
        }
        const stars = universe.galaxies.samplePopulation(summary.id, 2500, universe.config.seed);
        post({ type: 'galaxy', detail: { summary, ageGyr: (universe.timeSeconds - summary.formedAt) / GYR, stars } });
        break;
      }
      case 'inspectSystem': {
        if (!universe) break;
        const summary = universe.galaxies.summaries().find((g) => g.id === msg.galaxyId);
        if (!summary) {
          post({ type: 'system', system: null });
          break;
        }
        // Same deterministic sample the galaxy panel shows; the index picks one of its stars.
        const star = universe.galaxies.samplePopulation(summary.id, 2500, universe.config.seed)[msg.starIndex];
        if (!star || star.stage !== 'main-sequence') {
          post({ type: 'system', system: null });
          break;
        }
        const short = String(summary.id).split(':').pop();
        const system = generateSystem(`${summary.id}/star-${msg.starIndex}`, universe.config.seed, {
          name: `G${short}-${msg.starIndex}`,
          massSun: star.mass,
          luminositySun: star.luminosity,
          teff: star.teff,
          radiusSun: star.radius,
          ageGyr: star.ageGyr,
          metallicity: summary.metallicity / 0.0134,
        });
        post({ type: 'system', system });
        break;
      }
      case 'save':
        if (universe) post({ type: 'saved', file: universe.toSave(msg.id, msg.name) });
        break;
    }
  } catch (e) {
    reportError(e);
  }
};
