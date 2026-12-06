import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { CreatureSpec, FloraSpec } from '@genesis/biology';
import type { LandingSite } from '@genesis/adventure';
import { Vegetation } from './vegetation.ts';
import { Fauna, type Observer } from './fauna.ts';
import { Settlement, settlementStage } from './settlement.ts';
import { PATCH_HALF } from '@genesis/adventure';

export interface LifeOptions {
  flora: FloraSpec;
  fauna: readonly CreatureSpec[];
  tint: [number, number, number];
  detail: number;
  drawDistance: number;
  avoid: readonly { x: number; z: number; r?: number }[];
  obstacles: readonly { x: number; z: number; r: number }[];
  addTrunk(x: number, y: number, z: number, radius: number, height: number): void;
  addShadow(m: AbstractMesh): void;
  addBody(radius: number, halfHeight: number): (x: number, y: number, z: number) => void;
  /** Static box collider for buildings. */
  addCollider(x: number, y: number, z: number, hx: number, hy: number, hz: number): void;
}

/**
 * Plants and animals on the explorable surface, from the world's deep-time state
 * (see vegetation.ts and fauna.ts for what is computed and what is invented).
 */
export class SurfaceLife {
  readonly vegetation: Vegetation;
  readonly fauna: Fauna;
  /** The people's camp, village or city, if minds have come that far. */
  readonly settlement: Settlement | null = null;

  constructor(scene: Scene, site: LandingSite, o: LifeOptions) {
    const people = o.fauna.find((f) => f.plan === 'biped');
    const stage = settlementStage(people?.mind);
    let centre: { x: number; z: number } | null = null;
    if (stage) {
      centre = findCampSite(site, stage === 'cities' || stage === 'radio' ? 70 : 45);
      if (centre) this.settlement = new Settlement(scene, site, stage, centre, { addShadow: (m) => o.addShadow(m), addCollider: o.addCollider });
    }
    // Keep trees out of the settlement.
    const clear = centre && this.settlement ? [...o.avoid, { x: centre.x, z: centre.z, r: this.settlement.camp.radius + 8 }] : o.avoid;
    this.vegetation = new Vegetation(scene, site, {
      flora: o.flora, tint: o.tint, detail: o.detail, drawDistance: o.drawDistance, avoid: clear,
      addTrunk: o.addTrunk, addShadow: (m) => o.addShadow(m),
    });
    this.fauna = new Fauna(scene, site, o.fauna, {
      detail: o.detail, drawDistance: o.drawDistance, obstacles: [...o.obstacles, ...this.vegetation.trunks, ...(this.settlement?.obstacles ?? [])],
      addShadow: o.addShadow, addBody: o.addBody, camp: this.settlement?.camp ?? null,
    });
  }

  update(dt: number, observers: readonly Observer[], viewer: { x: number; z: number }, night: boolean, storm: boolean) {
    this.fauna.setConditions(night, storm);
    this.fauna.update(dt, observers, viewer);
    this.vegetation.update(viewer.x, viewer.z);
    this.settlement?.update();
  }

  nearest(x: number, z: number, range: number): { spec: CreatureSpec; distance: number; node: TransformNode; meshes: AbstractMesh[] } | null {
    return this.fauna.nearest(x, z, range);
  }

  get count() {
    return this.fauna.count;
  }

  dispose() {
    this.fauna.dispose();
    this.vegetation.dispose();
    this.settlement?.dispose();
  }
}

/**
 * A dry, gently sloping place for the settlement, ahead of the landing spot (the rover faces +z) so
 * it is in view on arrival.
 */
function findCampSite(site: LandingSite, distance: number): { x: number; z: number } | null {
  const ok = (x: number, z: number, r: number) => {
    if (Math.abs(x) > PATCH_HALF - r - 10 || Math.abs(z) > PATCH_HALF - r - 10) return false;
    const y = site.height(x, z);
    if (site.liquidLevel != null && y < site.liquidLevel + 0.6) return false;
    let worst = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      worst = Math.max(worst, Math.abs(site.height(x + Math.cos(a) * r, z + Math.sin(a) * r) - y));
    }
    return worst < r * 0.18;
  };
  for (const [d0, spread] of [[distance, 0.6], [distance * 1.4, 1.2], [distance * 2, 3.14]] as const)
    for (let i = 0; i < 40; i++) {
      const a = ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * spread) / 20;
      const x = Math.sin(a) * d0, z = Math.cos(a) * d0;
      if (ok(x, z, 14)) return { x, z };
    }
  return null;
}
