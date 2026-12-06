import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import type { CreatureSpec, FloraSpec } from '@genesis/biology';
import { PATCH_HALF, type LandingSite } from '@genesis/adventure';

/**
 * Plants and animals on the explorable surface, from the world's deep-time state. Sizes come
 * from the physical limits (tree height from gravity, animal mass from gravity and oxygen); the
 * shapes, colours and behaviour are invented. Movement is a simple herd wander: grazers keep
 * their distance from the rover, hunters roam further. FICTIONAL appearance and behaviour.
 */

const hsl = (h: number, s: number, l: number): Color3 => {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return new Color3(f(0), f(8), f(4));
};

interface Animal {
  spec: CreatureSpec;
  root: TransformNode;
  legs: TransformNode[];
  wings: TransformNode[];
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  offset: [number, number];
  herd: Herd;
  /** Flyers: height above ground. */
  altitude: number;
}

interface Herd {
  spec: CreatureSpec;
  x: number;
  z: number;
  tx: number;
  tz: number;
  wait: number;
}

export interface Collider {
  (x: number, y: number, z: number, radius: number, height: number): void;
}

export class SurfaceLife {
  private readonly animals: Animal[] = [];
  private readonly herds: Herd[] = [];
  private readonly meshes: Mesh[] = [];
  private rnd: () => number;

  constructor(
    private readonly scene: Scene,
    private readonly site: LandingSite,
    flora: FloraSpec,
    fauna: readonly CreatureSpec[],
    plantTint: [number, number, number],
    detail: number,
    addCollider: Collider,
    addShadow: (m: Mesh) => void,
  ) {
    let seed = site.id.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 2166136261);
    this.rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    if (flora.treeHeight > 2) this.plantForest(flora, plantTint, detail, addCollider, addShadow);
    for (const spec of fauna) {
      const herds = spec.plan === 'flyer' ? 1 : spec.mass > 5000 ? 1 : 2;
      for (let h = 0; h < herds; h++) {
        const p = this.landPoint(30, PATCH_HALF * 0.8);
        if (!p) continue;
        const herd: Herd = { spec, x: p[0], z: p[1], tx: p[0], tz: p[1], wait: 0 };
        this.herds.push(herd);
        const n = Math.max(1, Math.round(spec.herd * (detail >= 1 ? 1 : 0.6)));
        for (let i = 0; i < n; i++) this.animals.push(this.makeAnimal(spec, herd, addShadow));
      }
    }
  }

  /** A dry, gentle spot between rMin and rMax metres from the landing point. */
  private landPoint(rMin: number, rMax: number): [number, number] | null {
    for (let tries = 0; tries < 40; tries++) {
      const r = rMin + (rMax - rMin) * Math.sqrt(this.rnd());
      const a = this.rnd() * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      if (this.isLand(x, z)) return [x, z];
    }
    return null;
  }

  private isLand(x: number, z: number, maxSlope = 1.2): boolean {
    if (Math.abs(x) > PATCH_HALF - 4 || Math.abs(z) > PATCH_HALF - 4) return false;
    const y = this.site.height(x, z);
    if (this.site.liquidLevel != null && y < this.site.liquidLevel + 0.3) return false;
    const slope = Math.abs(this.site.height(x + 2, z) - y) + Math.abs(this.site.height(x, z + 2) - y);
    return slope < maxSlope;
  }

  private plantForest(flora: FloraSpec, tint: [number, number, number], detail: number, addCollider: Collider, addShadow: (m: Mesh) => void) {
    const scene = this.scene;
    // One tree template (1 m tall), drawn with thin instances.
    const trunk = CreateCylinder('trunk', { height: 0.62, diameterTop: 0.018, diameterBottom: 0.04, tessellation: 7 }, scene);
    trunk.position.y = 0.31;
    const crowns: Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const c = CreateSphere(`crown${i}`, { diameter: 0.34 - i * 0.04, segments: 5 }, scene);
      const a = i * 2.1;
      c.position.set(Math.cos(a) * 0.07 * (i ? 1 : 0), 0.62 + i * 0.09, Math.sin(a) * 0.07 * (i ? 1 : 0));
      c.scaling.y = 0.8;
      crowns.push(c);
    }
    const bark = new StandardMaterial('bark', scene);
    bark.diffuseColor = new Color3(0.32, 0.25, 0.19);
    bark.specularColor = Color3.Black();
    const leaf = new StandardMaterial('leaf', scene);
    leaf.diffuseColor = new Color3(Math.min(1, tint[0] * 1.8 + 0.04), Math.min(1, tint[1] * 1.8 + 0.04), Math.min(1, tint[2] * 1.8 + 0.04));
    leaf.specularColor = new Color3(0.05, 0.05, 0.05);
    trunk.material = bark;
    const crown = Mesh.MergeMeshes(crowns, true)!;
    crown.material = leaf;
    const tree = Mesh.MergeMeshes([trunk, crown], true, true, undefined, false, true)!;
    tree.name = 'trees';
    const count = Math.round(40 + 260 * flora.cover * detail);
    const mats: number[] = [];
    for (let i = 0; i < count * 3 && mats.length < count * 16; i++) {
      const p = this.landPoint(14, PATCH_HALF - 6);
      if (!p) continue;
      const [x, z] = p;
      // Clumped: skip most points away from forest cores.
      const clump = Math.sin(x * 0.021) * Math.cos(z * 0.017) + Math.sin((x + z) * 0.011);
      if (clump < -0.4 && this.rnd() < 0.8) continue;
      const h = flora.treeHeight * (0.35 + 0.65 * this.rnd() ** 0.7);
      const w = h * (0.7 + 0.5 * this.rnd());
      const y = this.site.height(x, z);
      mats.push(...Matrix.Compose(new Vector3(w, h, w), Quaternion.RotationAxis(Vector3.Up(), this.rnd() * 6.28), new Vector3(x, y - 0.2, z)).asArray());
      addCollider(x, y, z, Math.max(0.25, w * 0.022), h * 0.62);
    }
    tree.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, true);
    tree.receiveShadows = true;
    addShadow(tree);
    this.meshes.push(tree);
  }

  private makeAnimal(spec: CreatureSpec, herd: Herd, addShadow: (m: Mesh) => void): Animal {
    const scene = this.scene;
    const L = spec.length;
    const root = new TransformNode(`animal-${spec.id}`, scene);
    const mat = new StandardMaterial(`skin-${spec.id}-${this.animals.length}`, scene);
    mat.diffuseColor = hsl(spec.hue, 0.45, 0.38 + 0.12 * this.rnd());
    mat.specularColor = new Color3(0.12, 0.12, 0.12);
    const dark = new StandardMaterial(`eye-${spec.id}-${this.animals.length}`, scene);
    dark.diffuseColor = new Color3(0.03, 0.03, 0.03);
    dark.specularColor = new Color3(0.6, 0.6, 0.6);
    const part = (m: Mesh, parent: TransformNode, material: StandardMaterial = mat) => {
      m.material = material;
      m.parent = parent;
      m.receiveShadows = true;
      addShadow(m);
      this.meshes.push(m);
      return m;
    };
    const legs: TransformNode[] = [];
    const wings: TransformNode[] = [];
    if (spec.plan === 'flyer') {
      const body = part(CreateSphere('b', { diameter: 1, segments: 8 }, scene), root);
      body.scaling.set(0.18 * L, 0.16 * L, L * 0.6);
      const head = part(CreateSphere('h', { diameter: 0.2 * L, segments: 6 }, scene), root);
      head.position.z = 0.38 * L;
      for (const side of [-1, 1]) {
        const pivot = new TransformNode('wp', scene);
        pivot.parent = root;
        const wing = part(CreatePlane('w', { width: 1.6 * L, height: 0.45 * L, sideOrientation: Mesh.DOUBLESIDE }, scene), pivot);
        wing.rotation.x = Math.PI / 2;
        wing.position.x = side * 0.8 * L;
        wings.push(pivot);
      }
    } else {
      const crawler = spec.plan === 'crawler';
      const hip = crawler ? 0.12 * L : 0.4 * L;
      const legCount = spec.plan === 'quadruped' ? 4 : 6;
      const body = part(CreateSphere('b', { diameter: 1, segments: 12 }, scene), root);
      body.scaling.set((crawler ? 0.34 : 0.46) * L, (crawler ? 0.2 : 0.42) * L, 0.95 * L);
      body.position.y = hip + (crawler ? 0.08 : 0.16) * L;
      // Long necks for the big grazers, short for everyone else.
      const neckLen = (spec.mass > 5000 && spec.diet === 'grazer' ? 0.75 : 0.22) * L;
      const tilt = spec.mass > 5000 ? 0.55 : 1.0; // radians from vertical
      const base = new Vector3(0, body.position.y + 0.1 * L, 0.36 * L);
      const end = base.add(new Vector3(0, Math.cos(tilt) * neckLen, Math.sin(tilt) * neckLen));
      const neck = part(CreateCylinder('n', { height: neckLen, diameterTop: 0.08 * L, diameterBottom: 0.2 * L, tessellation: 10 }, scene), root);
      neck.position = base.add(end).scale(0.5);
      neck.rotation.x = tilt;
      const head = part(CreateSphere('h', { diameter: 0.17 * L, segments: 8 }, scene), root);
      head.scaling.z = 1.5;
      head.position = end.add(new Vector3(0, 0.02 * L, 0.05 * L));
      for (const side of [-1, 1]) {
        const eye = part(CreateSphere('e', { diameter: 0.035 * L, segments: 4 }, scene), root, dark);
        eye.position = head.position.add(new Vector3(side * 0.06 * L, 0.03 * L, 0.06 * L));
      }
      const tail = part(CreateCylinder('t', { height: 0.6 * L, diameterTop: 0.01 * L, diameterBottom: 0.12 * L, tessellation: 6 }, scene), root);
      tail.position.set(0, body.position.y, -0.72 * L);
      tail.rotation.x = -1.2;
      // Legs: thicker under strong gravity (bone section ∝ √g at the same mass).
      const thick = Math.min(0.14, 0.055 * spec.legFactor * Math.min(1.8, Math.max(0.7, Math.cbrt(spec.mass / 2000)))) * L;
      for (let i = 0; i < legCount; i++) {
        const pivot = new TransformNode('lp', scene);
        pivot.parent = root;
        const row = Math.floor(i / 2);
        const rows = legCount / 2;
        pivot.position.set((i % 2 ? 1 : -1) * (crawler ? 0.2 : 0.16) * L, hip + 0.08 * L, (0.3 - (0.6 * row) / Math.max(1, rows - 1)) * L);
        const legLen = hip + 0.08 * L;
        const leg = part(CreateCylinder('l', { height: legLen, diameterTop: (crawler ? 0.6 : 1.15) * thick, diameterBottom: (crawler ? 0.5 : 0.85) * thick, tessellation: 8 }, scene), pivot);
        leg.position.y = -legLen / 2;
        if (crawler) pivot.rotation.z = (i % 2 ? -1 : 1) * 0.9;
        legs.push(pivot);
      }
    }
    const a = this.rnd() * Math.PI * 2;
    const spread = Math.max(3, L * 2.5);
    const offset: [number, number] = [Math.cos(a) * spread * Math.sqrt(this.rnd()) * 2, Math.sin(a) * spread * Math.sqrt(this.rnd()) * 2];
    const animal: Animal = {
      spec, root, legs, wings, herd, offset,
      x: herd.x + offset[0], z: herd.z + offset[1], heading: this.rnd() * 6.28, speed: 0, phase: this.rnd() * 6.28,
      altitude: spec.plan === 'flyer' ? 25 + 30 * this.rnd() : 0,
    };
    root.metadata = { species: spec.id };
    return animal;
  }

  update(dt: number, rover: { x: number; z: number }) {
    for (const h of this.herds) {
      h.wait -= dt;
      const d = Math.hypot(h.tx - h.x, h.tz - h.z);
      if (d < 2 || h.wait < -40) {
        if (h.wait <= 0) {
          const p = this.landPoint(10, PATCH_HALF * 0.85) ?? [h.x, h.z];
          // Grazers drift short distances, hunters roam.
          const k = h.spec.diet === 'hunter' ? 1 : 0.35;
          h.tx = h.x + (p[0] - h.x) * k;
          h.tz = h.z + (p[1] - h.z) * k;
          h.wait = 8 + 20 * this.rnd();
        }
      } else {
        const v = this.cruise(h.spec);
        h.x += ((h.tx - h.x) / d) * v * dt;
        h.z += ((h.tz - h.z) / d) * v * dt;
      }
    }
    for (const a of this.animals) {
      let tx = a.herd.x + a.offset[0];
      let tz = a.herd.z + a.offset[1];
      const rd = Math.hypot(a.x - rover.x, a.z - rover.z);
      const shy = a.spec.plan !== 'flyer' && a.spec.diet === 'grazer' && a.spec.mass < 20_000;
      if (shy && rd < 14) {
        // Keep away from the rover.
        tx = a.x + ((a.x - rover.x) / (rd || 1)) * 10;
        tz = a.z + ((a.z - rover.z) / (rd || 1)) * 10;
      }
      if (a.spec.plan === 'flyer') {
        a.heading += dt * 0.25;
        tx = a.herd.x + Math.cos(a.heading + a.phase) * 40;
        tz = a.herd.z + Math.sin(a.heading + a.phase) * 40;
      }
      const dx = tx - a.x, dz = tz - a.z;
      const dist = Math.hypot(dx, dz);
      const want = dist > 0.5 ? Math.min(this.cruise(a.spec) * (shy && rd < 14 ? 2.5 : 1.4), dist * 1.5) : 0;
      a.speed += (want - a.speed) * Math.min(1, dt * 2);
      if (dist > 0.1 && a.spec.plan !== 'flyer') {
        const target = Math.atan2(dx, dz);
        let diff = target - a.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        a.heading += diff * Math.min(1, dt * 2.5);
      }
      const nx = a.x + Math.sin(a.heading) * a.speed * dt;
      const nz = a.z + Math.cos(a.heading) * a.speed * dt;
      if (a.spec.plan === 'flyer' || this.isLand(nx, nz, 2)) {
        a.x = nx;
        a.z = nz;
      } else a.heading += 1.5 * dt;
      const ground = this.site.height(a.x, a.z);
      a.root.position.set(a.x, ground + a.altitude, a.z);
      a.root.rotation.y = a.spec.plan === 'flyer' ? Math.atan2(-Math.sin(a.heading + a.phase), Math.cos(a.heading + a.phase)) : a.heading;
      // Gait: stride frequency falls with size (a leg swings like a pendulum).
      a.phase += dt * (a.spec.plan === 'flyer' ? 6 / Math.sqrt(a.spec.length + 0.5) : (a.speed / Math.max(0.3, a.spec.length)) * 4);
      a.legs.forEach((l, i) => (l.rotation.x = Math.sin(a.phase + (i % 2 ? Math.PI : 0) + Math.floor(i / 2) * 1.3) * Math.min(0.5, a.speed * 0.25)));
      a.wings.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * Math.sin(a.phase) * 0.6));
    }
  }

  /** Comfortable walking speed, m/s: grows with size as √(gL) (Froude-number similarity). */
  private cruise(spec: CreatureSpec): number {
    const g = this.site.gravity;
    return Math.min(6, 0.5 * Math.sqrt(0.25 * g * Math.max(0.2, spec.length)));
  }

  /** The closest animal within `range` metres of a point, with its distance. */
  nearest(x: number, z: number, range: number): { spec: CreatureSpec; distance: number } | null {
    let best: { spec: CreatureSpec; distance: number } | null = null;
    for (const a of this.animals) {
      const d = Math.hypot(a.x - x, a.z - z) - a.spec.length / 2;
      if (d < range && (!best || d < best.distance)) best = { spec: a.spec, distance: Math.max(0, d) };
    }
    return best;
  }

  get count() {
    return this.animals.length;
  }

  dispose() {
    for (const m of this.meshes) m.dispose();
    for (const a of this.animals) a.root.dispose();
  }
}
