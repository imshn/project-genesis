import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { LandingSite, SiteEnvironment } from '@genesis/adventure';

export interface Boulder {
  x: number;
  y: number;
  z: number;
  r: number;
}

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Rock and ice-block scatter, drawn as thin instances of two lumpy base meshes. */
export function scatterRocks(scene: Scene, site: LandingSite, env: SiteEnvironment, count: number, base: Color3, avoid: readonly { x: number; z: number }[]): { meshes: Mesh[]; boulders: Boulder[] } {
  const rnd = rand(site.id.split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7));
  const icy = env.material === 'ice' || env.material === 'snow';
  const meshes: Mesh[] = [];
  const boulders: Boulder[] = [];
  const shapes = [0, 1].map((k) => {
    const m = CreateIcoSphere(`rock-${k}`, { radius: 1, subdivisions: icy ? 1 : 2, flat: true }, scene);
    const p = m.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < p.length; i += 3) {
      const n = 0.75 + 0.45 * Math.sin(p[i] * (3 + k) + p[i + 2] * 2.1) * Math.cos(p[i + 1] * 2.7 + k);
      p[i] *= n;
      p[i + 1] *= n * (icy ? 1 : 0.7);
      p[i + 2] *= n;
    }
    m.updateVerticesData(VertexBuffer.PositionKind, p);
    const normals: number[] = [];
    VertexData.ComputeNormals(p, m.getIndices()!, normals);
    m.updateVerticesData(VertexBuffer.NormalKind, normals);
    const mat = new StandardMaterial(`rock-mat-${k}`, scene);
    const tint = icy ? new Color3(0.78, 0.88, 0.98) : env.material === 'obsidian' ? new Color3(0.08, 0.07, 0.08) : base.scale(0.75 + 0.15 * k);
    mat.diffuseColor = tint;
    mat.specularColor = icy || env.material === 'obsidian' ? new Color3(0.7, 0.7, 0.75) : new Color3(0.05, 0.05, 0.05);
    mat.specularPower = icy || env.material === 'obsidian' ? 64 : 8;
    if (icy) mat.alpha = 0.92;
    m.material = mat;
    meshes.push(m);
    return { m, matrices: [] as number[] };
  });
  const lim = 240;
  for (let i = 0; i < count; i++) {
    // Denser near the landing site, where the player looks most.
    const rr = 12 + (lim - 12) * Math.pow(rnd(), 1.8);
    const th = rnd() * Math.PI * 2;
    const x = rr * Math.cos(th);
    const z = rr * Math.sin(th);
        if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < 3)) continue;
    const y = site.height(x, z);
    if (site.liquidLevel != null && y < site.liquidLevel) continue;
    // Mostly pebbles and cobbles, a few boulders (a power-law size distribution).
    const r = 0.12 * Math.pow(1 - rnd() * 0.995, -0.55);
    const size = Math.min(r, 3.5);
    const q = Quaternion.RotationYawPitchRoll(rnd() * 6.28, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6);
    const m = Matrix.Compose(new Vector3(size * (0.8 + 0.5 * rnd()), size, size * (0.8 + 0.5 * rnd())), q, new Vector3(x, y + size * 0.25, z));
    shapes[i % 2].matrices.push(...m.asArray());
    if (size > 0.75) boulders.push({ x, y: y + size * 0.25, z, r: size * 0.8 });
  }
  for (const s of shapes) {
    s.m.thinInstanceSetBuffer('matrix', new Float32Array(s.matrices), 16, true);
    s.m.alwaysSelectAsActiveMesh = false;
  }
  return { meshes, boulders };
}
