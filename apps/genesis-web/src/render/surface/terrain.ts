import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Scene } from '@babylonjs/core/scene';
import { PATCH_HALF, type LandingSite, type Landforms, type SiteEnvironment, type TerrainMaterial } from '@genesis/adventure';
import { terrainDetail, tileFbm } from './textures.ts';

/** Terrain palettes by material (FICTIONAL appearance, chosen by the planet's computed surface kind). */
export const MATERIAL_TINT: Record<TerrainMaterial, [number, number, number]> = {
  basalt: [0.42, 0.4, 0.38], regolith: [0.55, 0.53, 0.5], sand: [0.78, 0.62, 0.42], soil: [0.42, 0.36, 0.26],
  ice: [0.78, 0.86, 0.95], snow: [0.93, 0.95, 0.98], obsidian: [0.12, 0.1, 0.1],
};

/** Microfacet roughness by material: polished ice and volcanic glass are smooth, dust and soil are not. */
const ROUGHNESS: Record<TerrainMaterial, number> = { basalt: 0.82, regolith: 0.96, sand: 0.9, soil: 0.94, ice: 0.22, snow: 0.62, obsidian: 0.18 };

/** Exposed rock on slopes and cliffs, by material. */
const ROCK: Record<TerrainMaterial, [number, number, number]> = {
  basalt: [0.24, 0.23, 0.23], regolith: [0.36, 0.35, 0.34], sand: [0.6, 0.42, 0.3], soil: [0.4, 0.36, 0.32],
  ice: [0.55, 0.64, 0.74], snow: [0.5, 0.56, 0.64], obsidian: [0.05, 0.04, 0.05],
};

export interface Terrain {
  mesh: Mesh;
  far: Mesh;
  /** Heights for the physics heightfield (column-major, (n+1)²). */
  heights: Float32Array;
  n: number;
  /** Average ground colour (for rocks, dust and light bounced off the ground). */
  base: Color3;
}

function terrainMaterial(scene: Scene, env: SiteEnvironment, name: string, withDetail: boolean, size: number) {
  const m = new PBRMaterial(name, scene);
  m.albedoColor = Color3.White();
  m.metallic = 0;
  m.roughness = ROUGHNESS[env.material];
  // No image-based lighting: sky and ground light come from the hemispheric light.
  m.environmentIntensity = 0;
  m.directIntensity = 1.15;
  if (withDetail) {
    const detail = terrainDetail(scene, 3, env.material === 'sand' || env.material === 'snow' ? 0.45 : 1);
    detail.albedo.uScale = detail.albedo.vScale = size / 5;
    detail.normal.uScale = detail.normal.vScale = size / 5;
    m.albedoTexture = detail.albedo;
    m.bumpTexture = detail.normal;
    m.bumpTexture.level = env.material === 'snow' ? 0.45 : 1;
  }
  if (env.glowing) m.emissiveColor = new Color3(0.06, 0.012, 0);
  return m;
}

/**
 * The landing patch as a mesh with per-vertex colour (planet colour, exposed rock on slopes,
 * layered strata on cliffs, darker hollows), and a coarse ring of terrain out to the horizon so
 * the world doesn't end at the edge of the patch.
 */
export function buildTerrain(scene: Scene, site: LandingSite, env: SiteEnvironment, forms: Landforms, grid: number): Terrain {
  const n = grid;
  const size = PATCH_HALF * 2;
  const heights = new Float32Array((n + 1) * (n + 1));
  const positions = new Float32Array((n + 1) * (n + 1) * 3);
  const colors = new Float32Array((n + 1) * (n + 1) * 4);
  const up = site.direction;
  const planetColor = site.surface.color(up[0], up[1], up[2]);
  const tint = MATERIAL_TINT[env.material];
  const base: [number, number, number] = [0, 1, 2].map((k) => planetColor[k] * 0.55 + tint[k] * 0.45) as [number, number, number];
  const rc = ROCK[env.material];
  const strata = env.material === 'sand' || env.material === 'soil' || env.material === 'basalt';
  const craterAt = (x: number, z: number) => {
    let rim = 0;
    for (const c of forms.craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      // Fresh, bright ejecta just outside the rim; darker fines on the crater floor.
      if (d < 2.2) rim += d > 1 ? (2.2 - d) / 1.2 : -0.6 * (1 - d);
    }
    return Math.max(-0.5, Math.min(1, rim));
  };
  let v = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++, v++) {
      const x = (j / n - 0.5) * size;
      const z = (i / n - 0.5) * size;
      const h = site.height(x, z);
      heights[i + j * (n + 1)] = h;
      positions[v * 3] = x;
      positions[v * 3 + 1] = h;
      positions[v * 3 + 2] = z;
      const sx = site.height(x + 1.5, z) - h, sz = site.height(x, z + 1.5) - h;
      const slope = Math.hypot(sx, sz) / 1.5;
      const patch = tileFbm(x / 512 + 0.5, z / 512 + 0.5, 6, 4, 21) - 0.5;
      const fine = tileFbm(x / 512 + 0.5, z / 512 + 0.5, 48, 2, 4) - 0.5;
      const avg = (site.height(x + 6, z) + site.height(x - 6, z) + site.height(x, z + 6) + site.height(x, z - 6)) / 4;
      const curve = Math.max(-0.25, Math.min(0.25, (h - avg) * 0.12));
      // Steeper than ~35° exposes bedrock.
      const rock = Math.min(1, Math.max(0, (slope - 0.45) / 0.5));
      let k = (0.86 + 0.5 * patch + 0.12 * fine) * (1 + curve);
      if (strata && rock > 0.2) k *= 0.82 + 0.22 * Math.sin(h * 1.7 + 2 * patch);
      if (forms.craters.length) k *= 1 + 0.22 * craterAt(x, z);
      for (let c = 0; c < 3; c++) colors[v * 4 + c] = (base[c] * (1 - rock) + rc[c] * rock) * k;
      colors[v * 4 + 3] = 1;
    }
  }
  const indices = new Uint32Array(n * n * 6);
  let q = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = i * (n + 1) + j, b = a + 1, c = a + (n + 1), d = c + 1;
      indices.set([a, b, c, b, d, c], q);
      q += 6;
    }
  const normals = new Float32Array(positions.length);
  VertexData.ComputeNormals(positions, indices, normals);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.colors = colors;
  const uvs = new Float32Array((n + 1) * (n + 1) * 2);
  for (let k = 0; k < (n + 1) * (n + 1); k++) {
    uvs[k * 2] = positions[k * 3] / size + 0.5;
    uvs[k * 2 + 1] = positions[k * 3 + 2] / size + 0.5;
  }
  vd.uvs = uvs;
  const mesh = new Mesh('terrain', scene);
  vd.applyToMesh(mesh);
  mesh.material = terrainMaterial(scene, env, 'terrain-mat', true, size);
  mesh.receiveShadows = true;
  mesh.freezeWorldMatrix();

  // Horizon ring: coarse, with grid lines on the patch edge so the seam matches exactly.
  const axis = [-2400, -1600, -1100, -760, -540, -400, -320, -256, -128, 0, 128, 256, 320, 400, 540, 760, 1100, 1600, 2400];
  const m = axis.length;
  const fp: number[] = [];
  const fc: number[] = [];
  const fi: number[] = [];
  for (let i = 0; i < m; i++)
    for (let j = 0; j < m; j++) {
      const x = axis[j], z = axis[i];
      const inside = Math.abs(x) < PATCH_HALF && Math.abs(z) < PATCH_HALF;
      // Inside the patch the ring hides well below the detailed terrain.
      fp.push(x, site.height(x, z) - (inside ? 60 : 0), z);
      const shade = 0.85 + 0.4 * (tileFbm(x / 4800 + 0.5, z / 4800 + 0.5, 4, 3, 8) - 0.5);
      fc.push(base[0] * shade, base[1] * shade, base[2] * shade, 1);
    }
  for (let i = 0; i < m - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j, b = a + 1, c = a + m, d = c + 1;
      fi.push(a, b, c, b, d, c);
    }
  const fn: number[] = [];
  VertexData.ComputeNormals(fp, fi, fn);
  const fvd = new VertexData();
  fvd.positions = fp;
  fvd.indices = fi;
  fvd.normals = fn;
  fvd.colors = fc;
  const far = new Mesh('terrain-far', scene);
  fvd.applyToMesh(far);
  far.material = terrainMaterial(scene, env, 'terrain-far-mat', false, size);
  far.freezeWorldMatrix();
  far.isPickable = false;
  return { mesh, far, heights, n, base: new Color3(base[0], base[1], base[2]) };
}
