import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { CreatureSpec, FloraSpec } from '@genesis/biology';
import type { LandingSite } from '@genesis/adventure';
import { Vegetation } from './vegetation.ts';
import { Fauna, type Observer } from './fauna.ts';

export interface LifeOptions {
  flora: FloraSpec;
  fauna: readonly CreatureSpec[];
  tint: [number, number, number];
  detail: number;
  drawDistance: number;
  avoid: readonly { x: number; z: number }[];
  obstacles: readonly { x: number; z: number; r: number }[];
  addTrunk(x: number, y: number, z: number, radius: number, height: number): void;
  addShadow(m: AbstractMesh): void;
  addBody(radius: number, halfHeight: number): (x: number, y: number, z: number) => void;
}

/**
 * Plants and animals on the explorable surface, from the world's deep-time state
 * (see vegetation.ts and fauna.ts for what is computed and what is invented).
 */
export class SurfaceLife {
  readonly vegetation: Vegetation;
  readonly fauna: Fauna;

  constructor(scene: Scene, site: LandingSite, o: LifeOptions) {
    this.vegetation = new Vegetation(scene, site, {
      flora: o.flora, tint: o.tint, detail: o.detail, drawDistance: o.drawDistance, avoid: o.avoid,
      addTrunk: o.addTrunk, addShadow: (m) => o.addShadow(m),
    });
    this.fauna = new Fauna(scene, site, o.fauna, {
      detail: o.detail, drawDistance: o.drawDistance, obstacles: [...o.obstacles, ...this.vegetation.trunks],
      addShadow: o.addShadow, addBody: o.addBody,
    });
  }

  update(dt: number, observers: readonly Observer[], viewer: { x: number; z: number }, night: boolean, storm: boolean) {
    this.fauna.setConditions(night, storm);
    this.fauna.update(dt, observers, viewer);
    this.vegetation.update(viewer.x, viewer.z);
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
  }
}
