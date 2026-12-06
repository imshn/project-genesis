import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import { PATCH_HALF, type LandingSite, type Landforms, type SiteEnvironment } from '@genesis/adventure';

/**
 * Larger rock formations, chosen by what the world's surface is made of and what shapes it:
 * hexagonal basalt columns (lava cooling and cracking), wind-cut towers and capped hoodoos on
 * sedimentary worlds with air, tilted blocks and seracs on ice, glassy shards on lava plains, and
 * big ejected boulders on crater rims. Their placement and shapes are FICTIONAL; the choice of
 * formation follows the computed surface.
 */

export interface Solid {
  kind: 'cylinder' | 'ball' | 'box';
  x: number;
  y: number;
  z: number;
  /** Radius (cylinder, ball) or half-width (box). */
  r: number;
  /** Half-height (cylinder, box). */
  h: number;
  yaw?: number;
}

function rand(seed: string) {
  let s = seed.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 99991) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Horizontal sedimentary bands for towers and cliffs (albedo multiplier, v runs up the rock). */
function strataTexture(scene: Scene, seed: number) {
  const t = new DynamicTexture('strata', { width: 64, height: 256 }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(64, 256);
  let s = seed;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const bands: number[] = [];
  let v = 0.9;
  for (let y = 0; y < 256; y++) {
    if (y % 9 === 0) v = 0.72 + 0.4 * r();
    bands.push(v);
  }
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 64; x++) {
      const g = Math.round(255 * Math.min(1, bands[y] * (0.92 + 0.12 * r())));
      img.data.set([g, g, g, 255], 4 * (y * 64 + x));
    }
  ctx.putImageData(img, 0, 0);
  t.update();
  return t;
}

/** Push vertices of a unit primitive outward by a smooth lumpy field so it reads as weathered rock. */
function weather(m: Mesh, amount: number, k: number) {
  const p = m.getVerticesData(VertexBuffer.PositionKind)!;
  for (let i = 0; i < p.length; i += 3) {
    const n = 1 + amount * (Math.sin(p[i] * 5.1 + k) * Math.cos(p[i + 2] * 4.3 + p[i + 1] * 3.7 + k) + 0.5 * Math.sin(p[i + 1] * 11 + k));
    p[i] *= n;
    p[i + 2] *= n;
  }
  m.updateVerticesData(VertexBuffer.PositionKind, p);
  const normals: number[] = [];
  VertexData.ComputeNormals(p, m.getIndices()!, normals);
  m.updateVerticesData(VertexBuffer.NormalKind, normals);
}

export function buildFormations(scene: Scene, site: LandingSite, env: SiteEnvironment, forms: Landforms, count: number, base: Color3): { meshes: Mesh[]; solids: Solid[] } {
  const rnd = rand(`formations:${site.id}`);
  const meshes: Mesh[] = [];
  const solids: Solid[] = [];
  const g = site.gravity;
  // Weaker gravity lets rock stand taller before it fails (height ∝ strength / (ρ g)), capped for play.
  const tall = Math.min(2.2, Math.sqrt(9.81 / Math.max(0.8, g)));
  const dry = (x: number, z: number) => site.liquidLevel == null || site.height(x, z) > site.liquidLevel + 0.5;
  const spot = (rMin: number) => {
    for (let k = 0; k < 30; k++) {
      const r = rMin + (PATCH_HALF - 12 - rMin) * Math.sqrt(rnd());
      const a = rnd() * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      if (dry(x, z)) return [x, z] as const;
    }
    return null;
  };
  const mat = (name: string, color: Color3, roughness: number, opts: { alpha?: number; tex?: DynamicTexture } = {}) => {
    const m = new PBRMaterial(name, scene);
    m.albedoColor = color;
    m.metallic = 0;
    m.roughness = roughness;
    m.environmentIntensity = 0;
    m.directIntensity = 1.15;
    if (opts.tex) m.albedoTexture = opts.tex;
    if (opts.alpha != null) {
      m.alpha = opts.alpha;
      m.subSurface.isTranslucencyEnabled = true;
      m.subSurface.translucencyIntensity = 0.6;
    }
    return m;
  };
  const instance = (template: Mesh, list: number[]) => {
    if (!list.length) {
      template.dispose();
      return;
    }
    template.thinInstanceSetBuffer('matrix', new Float32Array(list), 16, true);
    template.receiveShadows = true;
    meshes.push(template);
  };
  const ground = (x: number, z: number) => {
    // Sit on the lowest point under the footprint so nothing floats on a slope.
    const h = site.height(x, z);
    return Math.min(h, site.height(x + 1.5, z), site.height(x - 1.5, z), site.height(x, z + 1.5), site.height(x, z - 1.5));
  };

  const m = env.material;
  if (m === 'basalt') {
    // Columnar jointing: clusters of hexagonal prisms of slightly different heights.
    const col = CreateCylinder('basalt-column', { height: 1, diameter: 1, tessellation: 6 }, scene);
    col.material = mat('basalt-col-mat', base.scale(0.62), 0.78);
    const list: number[] = [];
    for (let c = 0; c < count * 0.5; c++) {
      const p = spot(36);
      if (!p) continue;
      const w = 0.7 + 0.5 * rnd();
      const top = (3 + 9 * rnd()) * tall;
      const rings = 2 + Math.floor(rnd() * 3);
      for (let ring = 0; ring <= rings; ring++) {
        const k = ring === 0 ? 1 : ring * 6;
        for (let s = 0; s < k; s++) {
          const a = (s / k) * Math.PI * 2;
          const x = p[0] + Math.cos(a) * ring * w * 0.9, z = p[1] + Math.sin(a) * ring * w * 0.9;
          const h = top * (1 - 0.18 * ring) * (0.85 + 0.3 * rnd());
          if (h < 0.6) continue;
          const y = ground(x, z);
          list.push(...Matrix.Compose(new Vector3(w, h + 1, w), Quaternion.RotationAxis(Vector3.Up(), 0.2 * rnd()), new Vector3(x, y + (h - 1) / 2, z)).asArray());
        }
      }
      solids.push({ kind: 'cylinder', x: p[0], y: ground(p[0], p[1]) + top / 2, z: p[1], r: w * (rings + 0.6) * 0.9, h: top / 2 });
    }
    instance(col, list);
  }
  if (env.atmosphere && (m === 'sand' || m === 'soil' || m === 'basalt')) {
    // Wind-cut towers and hoodoos: a soft column under a harder cap rock.
    const tower = CreateCylinder('tower', { height: 1, diameterTop: 0.62, diameterBottom: 1, tessellation: 12, subdivisions: 10 }, scene);
    weather(tower, 0.12, 3);
    tower.material = mat('tower-mat', m === 'sand' ? base.scale(1.05) : base.scale(0.85), 0.92, { tex: strataTexture(scene, 11) });
    const cap = CreateIcoSphere('cap', { radius: 0.5, subdivisions: 1, flat: true }, scene);
    weather(cap, 0.15, 7);
    cap.material = mat('cap-mat', base.scale(0.55), 0.85);
    const tl: number[] = [];
    const cl: number[] = [];
    const n = Math.round(count * (m === 'soil' ? 0.25 : 0.6));
    for (let i = 0; i < n; i++) {
      // Towers stand near mesas (they are what's left as a cliff retreats) or alone on the plain.
      const near = forms.mesas.length && rnd() < 0.7 ? forms.mesas[Math.floor(rnd() * forms.mesas.length)] : null;
      let x: number, z: number;
      if (near) {
        const a = rnd() * Math.PI * 2;
        const d = near.r * (1.25 + 0.6 * rnd());
        x = near.x + Math.cos(a) * d;
        z = near.z + Math.sin(a) * d;
        if (Math.abs(x) > PATCH_HALF - 10 || Math.abs(z) > PATCH_HALF - 10 || !dry(x, z)) continue;
      } else {
        const p = spot(40);
        if (!p) continue;
        [x, z] = p;
      }
      const w = (2 + 4 * rnd()) * (near ? 1 : 0.8);
      const h = (6 + 18 * rnd()) * tall;
      const y = ground(x, z);
      const yaw = rnd() * 6.28;
      tl.push(...Matrix.Compose(new Vector3(w, h, w), Quaternion.RotationAxis(Vector3.Up(), yaw), new Vector3(x, y + h / 2 - 0.3, z)).asArray());
      if (rnd() < 0.6) cl.push(...Matrix.Compose(new Vector3(w * 1.1, w * 0.45, w * 1.05), Quaternion.RotationYawPitchRoll(yaw, 0.15 * (rnd() - 0.5), 0.15 * (rnd() - 0.5)), new Vector3(x, y + h - 0.3, z)).asArray());
      solids.push({ kind: 'cylinder', x, y: y + h / 2, z, r: w * 0.42, h: h / 2 });
    }
    instance(tower, tl);
    instance(cap, cl);
  }
  if (m === 'ice' || m === 'snow') {
    // Seracs and tilted ice blocks where the ice has cracked and pushed up.
    const block = CreateIcoSphere('serac', { radius: 0.5, subdivisions: 1, flat: true }, scene);
    weather(block, 0.2, 2);
    block.material = mat('serac-mat', new Color3(0.62, 0.78, 0.95), 0.12, { alpha: 0.88 });
    const list: number[] = [];
    for (let i = 0; i < count * 1.2; i++) {
      const p = spot(34);
      if (!p) continue;
      const w = 2 + 5 * rnd();
      const h = (3 + 10 * rnd()) * tall;
      const y = ground(p[0], p[1]);
      const yaw = rnd() * 6.28;
      list.push(...Matrix.Compose(new Vector3(w, h, w * 0.7), Quaternion.RotationYawPitchRoll(yaw, 0.35 * (rnd() - 0.5), 0.35 * (rnd() - 0.5)), new Vector3(p[0], y + h * 0.35, p[1])).asArray());
      solids.push({ kind: 'box', x: p[0], y: y + h * 0.35, z: p[1], r: w * 0.32, h: h * 0.45, yaw });
    }
    instance(block, list);
  }
  if (m === 'obsidian') {
    // Glassy shards and pressure ridges of cooled lava.
    const shard = CreateCylinder('shard', { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 5 }, scene);
    shard.material = mat('shard-mat', new Color3(0.04, 0.035, 0.045), 0.08);
    const list: number[] = [];
    for (let i = 0; i < count * 1.2; i++) {
      const p = spot(30);
      if (!p) continue;
      const w = 0.6 + 2 * rnd();
      const h = (2 + 7 * rnd()) * tall;
      const y = ground(p[0], p[1]);
      list.push(...Matrix.Compose(new Vector3(w, h, w * 0.6), Quaternion.RotationYawPitchRoll(rnd() * 6.28, 0.5 * (rnd() - 0.5), 0.5 * (rnd() - 0.5)), new Vector3(p[0], y + h * 0.4, p[1])).asArray());
      if (w > 1.2) solids.push({ kind: 'cylinder', x: p[0], y: y + h * 0.4, z: p[1], r: w * 0.35, h: h * 0.45 });
    }
    instance(shard, list);
  }
  if (forms.craters.length) {
    // Blocks thrown out by the impacts lie around the larger craters' rims.
    const block = CreateIcoSphere('ejecta', { radius: 1, subdivisions: 2, flat: true }, scene);
    weather(block, 0.22, 5);
    block.material = mat('ejecta-mat', base.scale(m === 'ice' ? 1 : 0.7), m === 'ice' ? 0.3 : 0.9);
    const list: number[] = [];
    for (const c of forms.craters) {
      if (c.r < 12) continue;
      const k = Math.round((c.r / 6) * Math.min(1.5, count / 40));
      for (let i = 0; i < k; i++) {
        const a = rnd() * Math.PI * 2;
        const d = c.r * (1 + 0.5 * rnd() ** 2);
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        if (Math.abs(x) > PATCH_HALF - 6 || Math.abs(z) > PATCH_HALF - 6 || Math.hypot(x, z) < 30) continue;
        const r = Math.min(4, 0.4 + c.r * 0.04 * rnd() ** 2 * 3);
        const y = ground(x, z);
        list.push(...Matrix.Compose(new Vector3(r, r * 0.7, r * (0.8 + 0.4 * rnd())), Quaternion.RotationYawPitchRoll(rnd() * 6.28, rnd(), rnd()), new Vector3(x, y + r * 0.25, z)).asArray());
        if (r > 0.9) solids.push({ kind: 'ball', x, y: y + r * 0.25, z, r: r * 0.75, h: 0 });
      }
    }
    instance(block, list);
  }
  for (const mesh of meshes) {
    mesh.freezeWorldMatrix();
    mesh.isPickable = false;
  }
  return { meshes, solids };
}
