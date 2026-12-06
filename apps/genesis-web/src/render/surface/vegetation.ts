import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { FloraSpec } from '@genesis/biology';
import { PATCH_HALF, type LandingSite } from '@genesis/adventure';

/**
 * Trees, shrubs and grass from the world's deep-time flora. Tree height comes from the gravity
 * limit and cover from the climate (see biology/deeptime.ts); leaf colour is the pigment predicted
 * for the star's light (biology/pigments.ts). The growth forms themselves are FICTIONAL: two of
 * three invented forms per world (tiered spires, broad canopies, frond crowns), so worlds differ.
 *
 * Drawn as thin instances in 128 m chunks so whole chunks are culled when out of view, and the
 * smallest plants are only drawn near the explorer.
 */

type Form = 'spire' | 'canopy' | 'frond';

interface Part {
  mesh: Mesh;
  /** Leaves take the per-instance colour variation; bark doesn't. */
  leafy: boolean;
}

const CHUNK = 128;

function bend(m: Mesh, f: (x: number, y: number, z: number) => [number, number, number]) {
  const p = m.getVerticesData(VertexBuffer.PositionKind)!;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = f(p[i], p[i + 1], p[i + 2]);
    p[i] = x;
    p[i + 1] = y;
    p[i + 2] = z;
  }
  m.updateVerticesData(VertexBuffer.PositionKind, p);
  const n: number[] = [];
  VertexData.ComputeNormals(p, m.getIndices()!, n);
  m.updateVerticesData(VertexBuffer.NormalKind, n);
  return m;
}

/** A 1 m tall template for each growth form: trunk parts and leaf parts, merged per material. */
function template(scene: Scene, form: Form, bark: PBRMaterial, leaf: PBRMaterial, id: string): Part[] {
  const trunkParts: Mesh[] = [];
  const leafParts: Mesh[] = [];
  if (form === 'spire') {
    const t = CreateCylinder(`${id}-t`, { height: 0.95, diameterTop: 0.012, diameterBottom: 0.045, tessellation: 7 }, scene);
    t.position.y = 0.475;
    trunkParts.push(t);
    for (let k = 0; k < 6; k++) {
      const c = CreateCylinder(`${id}-c${k}`, { height: 0.2, diameterTop: 0.0, diameterBottom: 0.34 - k * 0.045, tessellation: 9 }, scene);
      c.position.y = 0.3 + k * 0.11;
      bend(c, (x, y, z) => [x * (1 + 0.12 * Math.sin(z * 40 + k)), y - 0.03 * Math.hypot(x, z) * 6, z]);
      leafParts.push(c);
    }
  } else if (form === 'canopy') {
    const t = CreateCylinder(`${id}-t`, { height: 0.6, diameterTop: 0.025, diameterBottom: 0.05, tessellation: 7 }, scene);
    t.position.y = 0.3;
    trunkParts.push(t);
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2 + 0.4;
      const br = CreateCylinder(`${id}-b${b}`, { height: 0.26, diameterTop: 0.01, diameterBottom: 0.022, tessellation: 5 }, scene);
      br.position.set(Math.cos(a) * 0.07, 0.62, Math.sin(a) * 0.07);
      br.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
      trunkParts.push(br);
    }
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4;
      const r = k ? 0.12 : 0;
      const c = CreateIcoSphere(`${id}-l${k}`, { radius: 0.15 - (k ? 0.02 : 0), subdivisions: 1, flat: false }, scene);
      c.position.set(Math.cos(a) * r, 0.74 + (k % 3) * 0.05, Math.sin(a) * r);
      c.scaling.y = 0.72;
      bend(c, (x, y, z) => {
        const n = 1 + 0.22 * Math.sin(x * 37 + k) * Math.cos(z * 29 + y * 21);
        return [x * n, y * n, z * n];
      });
      leafParts.push(c);
    }
  } else {
    // Frond crown on a curved stem, like a tree fern.
    const t = CreateCylinder(`${id}-t`, { height: 0.86, diameterTop: 0.03, diameterBottom: 0.05, tessellation: 7, subdivisions: 6 }, scene);
    t.position.y = 0.43;
    bend(t, (x, y, z) => [x + 0.06 * Math.sin((y + 0.43) * 3), y, z]);
    trunkParts.push(t);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2 + 0.3 * Math.sin(k * 1.7);
      const f = CreateSphere(`${id}-f${k}`, { diameter: 1, segments: 10 }, scene);
      // A long, flat leaf that arches out and droops under its own weight.
      const len = 0.38 + 0.08 * Math.sin(k * 2.3);
      bend(f, (x, y, z) => {
        const s = z + 0.5;
        const w = Math.sin(Math.PI * Math.min(1, s * 1.05)) + 0.05;
        return [x * 0.11 * w, y * 0.012 + 0.08 * s - 0.32 * s * s * len * 2.2, s * len];
      });
      f.rotation.y = a;
      f.rotation.x = -0.15 * ((k % 3) - 1);
      f.position.set(0.06 * Math.sin(1.29 * 3), 0.86, 0);
      leafParts.push(f);
    }
  }
  const merge = (parts: Mesh[], name: string, material: PBRMaterial) => {
    const m = Mesh.MergeMeshes(parts, true, true)!;
    m.name = name;
    m.material = material;
    return m;
  };
  return [
    { mesh: merge(trunkParts, `${id}-bark`, bark), leafy: false },
    { mesh: merge(leafParts, `${id}-leaves`, leaf), leafy: true },
  ];
}

function pbr(scene: Scene, name: string, color: Color3, roughness: number) {
  const m = new PBRMaterial(name, scene);
  m.albedoColor = color;
  m.metallic = 0;
  m.roughness = roughness;
  m.environmentIntensity = 0;
  m.directIntensity = 1.15;
  return m;
}

export interface VegetationOptions {
  flora: FloraSpec;
  /** Pigment colour for the star's light (linear 0..1). */
  tint: [number, number, number];
  /** 1 = High preset. */
  detail: number;
  drawDistance: number;
  avoid: readonly { x: number; z: number; r?: number }[];
  addTrunk(x: number, y: number, z: number, radius: number, height: number): void;
  addShadow(m: Mesh): void;
}

export class Vegetation {
  private readonly meshes: Mesh[] = [];
  /** Small plants, hidden by distance. */
  private readonly near: { mesh: Mesh; cx: number; cz: number }[] = [];
  trees = 0;
  /** Trunk positions, for creatures and the explorer to avoid. */
  readonly trunks: { x: number; z: number; r: number }[] = [];

  constructor(private readonly scene: Scene, private readonly site: LandingSite, private readonly o: VegetationOptions) {
    let seed = site.id.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 2166136261);
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    const tint = o.tint;
    const leafBase = new Color3(Math.min(1, tint[0] * 1.8 + 0.04), Math.min(1, tint[1] * 1.8 + 0.04), Math.min(1, tint[2] * 1.8 + 0.04));
    const bark = pbr(scene, 'bark', new Color3(0.3, 0.24, 0.19), 0.9);
    const leaf = pbr(scene, 'leaf', Color3.White(), 0.7);
    leaf.subSurface.isTranslucencyEnabled = true;
    leaf.subSurface.translucencyIntensity = 0.45;
    leaf.backFaceCulling = false;
    const forms: Form[] = (['spire', 'canopy', 'frond'] as Form[]).sort(() => rnd() - 0.5).slice(0, 2);
    // Very tall trees under weak gravity look best as spires; keep that tendency.
    if (o.flora.treeHeight > 60 && !forms.includes('spire')) forms[1] = 'spire';

    if (o.flora.treeHeight > 2) this.forest(forms, bark, leaf, leafBase, rnd);
    if (o.flora.cover > 0.05) this.undergrowth(leaf, leafBase, rnd);
  }

  private chunkOf(x: number, z: number) {
    const n = Math.ceil((PATCH_HALF * 2) / CHUNK);
    const i = Math.min(n - 1, Math.max(0, Math.floor((x + PATCH_HALF) / CHUNK)));
    const j = Math.min(n - 1, Math.max(0, Math.floor((z + PATCH_HALF) / CHUNK)));
    return i * n + j;
  }

  private ok(x: number, z: number, maxSlope: number) {
    const s = this.site;
    if (Math.abs(x) > PATCH_HALF - 4 || Math.abs(z) > PATCH_HALF - 4) return false;
    const y = s.height(x, z);
    if (s.liquidLevel != null && y < s.liquidLevel + 0.3) return false;
    const slope = Math.abs(s.height(x + 2, z) - y) + Math.abs(s.height(x, z + 2) - y);
    if (slope > maxSlope) return false;
    return !this.o.avoid.some((a) => Math.hypot(a.x - x, a.z - z) < (a.r ?? 3));
  }

  private forest(forms: Form[], bark: PBRMaterial, leaf: PBRMaterial, leafBase: Color3, rnd: () => number) {
    const { flora, detail } = this.o;
    const templates = forms.map((f, k) => template(this.scene, f, bark, leaf, `tree-${f}-${k}`));
    // Per form, per chunk: matrices and colours.
    const buckets = new Map<string, { m: number[]; c: number[] }>();
    const count = Math.round((60 + 420 * flora.cover) * detail);
    let placed = 0;
    for (let i = 0; i < count * 4 && placed < count; i++) {
      const r = 14 + (PATCH_HALF - 18) * Math.sqrt(rnd());
      const a = rnd() * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      // Clumped groves with glades between them.
      const clump = Math.sin(x * 0.021) * Math.cos(z * 0.017) + Math.sin((x + z) * 0.011) + 0.6 * Math.sin(x * 0.05 - z * 0.04);
      if (clump < -0.3 && rnd() < 0.85) continue;
      if (!this.ok(x, z, 1.4)) continue;
      const k = rnd() < 0.68 ? 0 : 1;
      const h = flora.treeHeight * (0.3 + 0.7 * rnd() ** 0.7);
      const w = h * (forms[k] === 'spire' ? 0.55 + 0.25 * rnd() : 0.75 + 0.5 * rnd());
      const y = this.site.height(x, z);
      const key = `${k}:${this.chunkOf(x, z)}`;
      const b = buckets.get(key) ?? { m: [], c: [] };
      buckets.set(key, b);
      b.m.push(...Matrix.Compose(new Vector3(w, h, w), Quaternion.RotationYawPitchRoll(rnd() * 6.28, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08), new Vector3(x, y - 0.15, z)).asArray());
      const v = 0.75 + 0.5 * rnd();
      const hue = 0.08 * (rnd() - 0.5);
      b.c.push(leafBase.r * v * (1 + hue), leafBase.g * v, leafBase.b * v * (1 - hue), 1);
      const trunkR = Math.max(0.2, w * (forms[k] === 'frond' ? 0.025 : 0.022));
      this.o.addTrunk(x, y, z, trunkR, h * 0.6);
      this.trunks.push({ x, z, r: trunkR + 0.4 });
      placed++;
    }
    this.trees = placed;
    for (const [key, b] of buckets) {
      const k = Number(key.split(':')[0]);
      for (const part of templates[k]) {
        const m = part.mesh.clone(`${part.mesh.name}-${key}`);
        m.makeGeometryUnique();
        m.thinInstanceSetBuffer('matrix', new Float32Array(b.m), 16, true);
        if (part.leafy) m.thinInstanceSetBuffer('color', new Float32Array(b.c), 4, true);
        m.receiveShadows = true;
        m.isPickable = false;
        this.o.addShadow(m);
        this.meshes.push(m);
      }
    }
    for (const t of templates) for (const p of t) p.mesh.dispose();
  }

  private undergrowth(leaf: PBRMaterial, leafBase: Color3, rnd: () => number) {
    const scene = this.scene;
    const { flora, detail } = this.o;
    // Shrubs: low lumpy clusters.
    const shrubParts: Mesh[] = [];
    for (let k = 0; k < 4; k++) {
      const s = CreateIcoSphere(`shrub-${k}`, { radius: 0.32 - k * 0.04, subdivisions: 1 }, scene);
      s.position.set(Math.cos(k * 2.3) * 0.22 * (k ? 1 : 0), 0.18 + 0.05 * k, Math.sin(k * 2.3) * 0.22 * (k ? 1 : 0));
      s.scaling.y = 0.7;
      shrubParts.push(s);
    }
    const shrub = Mesh.MergeMeshes(shrubParts, true)!;
    shrub.material = leaf;
    // Grass tufts: a few bent blades.
    const blades: Mesh[] = [];
    for (let k = 0; k < 7; k++) {
      const b = CreateCylinder(`blade-${k}`, { height: 1, diameterTop: 0, diameterBottom: 0.05, tessellation: 3 }, scene);
      const a = (k / 7) * Math.PI * 2;
      const lean = 0.25 + 0.2 * Math.sin(k * 3.1);
      bend(b, (x, y, z) => {
        const s = y + 0.5;
        return [x + Math.cos(a) * lean * s * s, s * (0.75 + 0.25 * Math.cos(k)), z + Math.sin(a) * lean * s * s];
      });
      blades.push(b);
    }
    const tuft = Mesh.MergeMeshes(blades, true)!;
    tuft.material = leaf;
    const kinds: { mesh: Mesh; n: number; size: [number, number]; radius: number }[] = [
      { mesh: shrub, n: Math.round(500 * flora.cover * detail), size: [0.6, 2.2], radius: PATCH_HALF - 8 },
      { mesh: tuft, n: Math.round(5000 * flora.cover * detail), size: [0.25, 0.7], radius: Math.min(PATCH_HALF - 8, this.o.drawDistance * 0.7) },
    ];
    const gscale = Math.min(2.5, Math.sqrt(9.81 / Math.max(1, this.site.gravity)));
    for (const kind of kinds) {
      const buckets = new Map<number, { m: number[]; c: number[] }>();
      for (let i = 0, placed = 0; i < kind.n * 3 && placed < kind.n; i++) {
        const r = 4 + kind.radius * Math.sqrt(rnd());
        const a = rnd() * Math.PI * 2;
        const x = r * Math.cos(a), z = r * Math.sin(a);
        if (!this.ok(x, z, 1.1)) continue;
        // Grass is patchy: denser in damp hollows and clearings.
        if (kind.mesh === tuft && Math.sin(x * 0.09) * Math.cos(z * 0.07) + Math.sin((x - z) * 0.03) < -0.5) continue;
        const s = (kind.size[0] + (kind.size[1] - kind.size[0]) * rnd()) * gscale;
        const y = this.site.height(x, z);
        const ch = this.chunkOf(x, z);
        const b = buckets.get(ch) ?? { m: [], c: [] };
        buckets.set(ch, b);
        b.m.push(...Matrix.Compose(new Vector3(s * (0.8 + 0.4 * rnd()), s, s * (0.8 + 0.4 * rnd())), Quaternion.RotationAxis(Vector3.Up(), rnd() * 6.28), new Vector3(x, y - 0.05, z)).asArray());
        const v = 0.6 + 0.6 * rnd();
        b.c.push(leafBase.r * v, leafBase.g * v, leafBase.b * v, 1);
        placed++;
      }
      for (const [ch, b] of buckets) {
        const m = kind.mesh.clone(`${kind.mesh.name}-${ch}`);
        m.makeGeometryUnique();
        m.thinInstanceSetBuffer('matrix', new Float32Array(b.m), 16, true);
        m.thinInstanceSetBuffer('color', new Float32Array(b.c), 4, true);
        m.receiveShadows = true;
        m.isPickable = false;
        this.meshes.push(m);
        const n = Math.ceil((PATCH_HALF * 2) / CHUNK);
        this.near.push({ mesh: m, cx: (Math.floor(ch / n) + 0.5) * CHUNK - PATCH_HALF, cz: ((ch % n) + 0.5) * CHUNK - PATCH_HALF });
        if (kind.mesh === shrub) this.o.addShadow(m);
      }
      kind.mesh.dispose();
    }
  }

  /** Hide small-plant chunks beyond the draw distance. */
  update(x: number, z: number) {
    const d = this.o.drawDistance + CHUNK * 0.72;
    for (const n of this.near) n.mesh.setEnabled(Math.hypot(n.cx - x, n.cz - z) < d);
  }

  dispose() {
    for (const m of this.meshes) m.dispose();
  }
}
