import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { LandingSite } from '@genesis/adventure';

/**
 * Optional hand-off art: GLB models generated once with Higgsfield (Meshy 7, image to 3D) from original
 * concept images and shipped in /models. Everything works without them: the procedural rover is
 * kept, and vegetation is then shown only as terrain colour.
 */
import roverGlb from '../../assets/models/rover.glb?inline';
import plantGlb from '../../assets/models/alien-plant.glb?inline';

/** Inlined into the bundle as data URLs, because static hosts may refuse to serve .glb files. */
export const MODEL_FILES = { rover: roverGlb, plant: plantGlb } as const;

/** Yaw that turns each model's own front to +Z, the rover's driving direction. */
const ROVER_YAW = -Math.PI / 2;

async function load(scene: Scene, file: string): Promise<AbstractMesh[] | null> {
  try {
    if (!file) return null;
    await import('@babylonjs/loaders/glTF/2.0');
    const { ImportMeshAsync } = await import('@babylonjs/core/Loading/sceneLoader');
    const res = await ImportMeshAsync(file, scene, { pluginExtension: '.glb' });
    return res.meshes;
  } catch {
    return null;
  }
}

function fit(meshes: AbstractMesh[], root: TransformNode, length: number) {
  const top = meshes[0];
  top.computeWorldMatrix(true);
  let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const m of meshes) {
    m.computeWorldMatrix(true);
    const b = m.getBoundingInfo().boundingBox;
    if (!m.getTotalVertices()) continue;
    min = Vector3.Minimize(min, b.minimumWorld);
    max = Vector3.Maximize(max, b.maximumWorld);
  }
  const size = max.subtract(min);
  const s = length / Math.max(size.x, size.z, 1e-6);
  top.parent = root;
  top.scaling.scaleInPlace(s);
  // Sit the model's lowest point on the root and centre it.
  top.position = new Vector3(-(min.x + max.x) / 2 * s, -min.y * s, -(min.z + max.z) / 2 * s);
}

/** Replace the procedural rover body with the GLB, keeping its nodes (head, lights) for cameras and logic. */
export async function attachRoverModel(scene: Scene, root: TransformNode, procedural: AbstractMesh[], length: number, groundOffset: number): Promise<AbstractMesh[] | null> {
  const meshes = await load(scene, MODEL_FILES.rover);
  if (!meshes || scene.isDisposed) return null;
  const holder = new TransformNode('rover-model', scene);
  holder.parent = root;
  holder.position.y = groundOffset;
  holder.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), ROVER_YAW);
  fit(meshes, holder, length);
  for (const m of procedural) m.isVisible = false;
  return meshes.filter((m) => m.getTotalVertices() > 0);
}

/**
 * Scatter the plant model over land on a living world, tinted with the predicted pigment colour.
 * Plants grow on gentle, low land above any sea; how many and how tall is FICTIONAL.
 */
export async function scatterPlants(scene: Scene, site: LandingSite, tint: [number, number, number], count: number, gravity: number): Promise<Mesh | null> {
  const meshes = await load(scene, MODEL_FILES.plant);
  if (!meshes || scene.isDisposed) return null;
  const parts = meshes.filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0);
  for (const p of parts) p.setParent(null);
  const plant = Mesh.MergeMeshes(parts, true, true, undefined, false, true);
  meshes[0]?.dispose();
  if (!plant) return null;
  plant.refreshBoundingInfo();
  const bb = plant.getBoundingInfo().boundingBox;
  const h0 = bb.maximum.y - bb.minimum.y || 1;
  for (const m of plant.material?.getClassName() === 'MultiMaterial' ? (plant.material as unknown as { subMaterials: PBRMaterial[] }).subMaterials : [plant.material as PBRMaterial]) {
    if (m && 'albedoColor' in m) m.albedoColor = new Color3(tint[0] * 2.2, tint[1] * 2.2, tint[2] * 2.2);
  }
  // Taller where gravity is weak (a gentle, fictional square-root scaling around Earth's 1.2 m).
  const height = Math.min(3, 1.2 * Math.sqrt(9.81 / Math.max(1, gravity)));
  let seed = site.id.split('').reduce((h, c) => (h * 33 + c.charCodeAt(0)) | 0, 5381);
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const mats: number[] = [];
  for (let i = 0; i < count * 4 && mats.length < count * 16; i++) {
    const r = 6 + 180 * Math.pow(rnd(), 1.5), th = rnd() * Math.PI * 2;
    const x = r * Math.cos(th), z = r * Math.sin(th);
    const y = site.height(x, z);
    if (site.liquidLevel != null && y < site.liquidLevel + 0.3) continue;
    const slope = Math.abs(site.height(x + 1.5, z) - y) + Math.abs(site.height(x, z + 1.5) - y);
    if (slope > 0.9) continue;
    const s = (height / h0) * (0.5 + rnd());
    mats.push(...Matrix.Compose(new Vector3(s, s, s), Quaternion.RotationAxis(Vector3.Up(), rnd() * 6.28), new Vector3(x, y - bb.minimum.y * s, z)).asArray());
  }
  plant.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, true);
  return plant;
}
