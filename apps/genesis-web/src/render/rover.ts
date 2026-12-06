import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

/** Rover dimensions in metres (an original six-wheeled design, not a copy of any real or fictional vehicle). */
export const ROVER = {
  wheelRadius: 0.3,
  /** Half the distance between left and right wheels. */
  halfTrack: 0.85,
  /** Wheel positions along the body. */
  axles: [-0.8, 0, 0.8],
  length: 2.1,
  /** Height of the mast camera above the ground. */
  mastHeight: 2.05,
  mastForward: 0.75,
  mastSide: 0.45,
};

export interface RoverModel {
  root: TransformNode;
  /** Spin pivots, left side first. */
  wheels: { pivot: TransformNode; side: -1 | 1 }[];
  head: TransformNode;
  arm: TransformNode;
  lights: Mesh[];
}

function mat(scene: Scene, name: string, diffuse: Color3, opts: { emissive?: Color3; specular?: number } = {}) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = diffuse;
  m.specularColor = new Color3(opts.specular ?? 0.15, opts.specular ?? 0.15, opts.specular ?? 0.15);
  if (opts.emissive) m.emissiveColor = opts.emissive;
  return m;
}

/** Build the rover from primitives. The root sits on the ground between the wheels, facing +z. */
export function buildRover(scene: Scene): RoverModel {
  const root = new TransformNode('rover', scene);
  const body = mat(scene, 'rover-body', new Color3(0.86, 0.85, 0.8), { specular: 0.35 });
  const foil = mat(scene, 'rover-foil', new Color3(0.85, 0.62, 0.2), { specular: 0.6, emissive: new Color3(0.08, 0.05, 0.01) });
  const dark = mat(scene, 'rover-dark', new Color3(0.16, 0.17, 0.19));
  const tyre = mat(scene, 'rover-tyre', new Color3(0.28, 0.28, 0.3));
  const panel = mat(scene, 'rover-panel', new Color3(0.08, 0.12, 0.3), { specular: 0.8, emissive: new Color3(0.01, 0.02, 0.06) });
  const glow = mat(scene, 'rover-glow', new Color3(0.2, 0.7, 1), { emissive: new Color3(0.3, 0.8, 1) });
  const lamp = mat(scene, 'rover-lamp', new Color3(1, 0.95, 0.8), { emissive: new Color3(1, 0.92, 0.75) });

  const part = (m: Mesh, material: StandardMaterial, parent: TransformNode, pos: [number, number, number], rot?: [number, number, number]) => {
    m.material = material;
    m.parent = parent;
    m.position = new Vector3(...pos);
    if (rot) m.rotation = new Vector3(...rot);
    return m;
  };

  // Chassis: a white box wrapped in gold foil, with a solar deck on top.
  part(CreateBox('chassis', { width: 1.3, height: 0.42, depth: 1.9 }, scene), body, root, [0, 0.82, 0]);
  part(CreateBox('belly', { width: 1.16, height: 0.16, depth: 1.7 }, scene), foil, root, [0, 0.55, 0]);
  part(CreateBox('deck', { width: 1.7, height: 0.04, depth: 1.5 }, scene), panel, root, [0, 1.07, -0.15]);
  for (const x of [-0.42, 0, 0.42]) part(CreateBox(`deck-line-${x}`, { width: 0.02, height: 0.05, depth: 1.5 }, scene), body, root, [x, 1.08, -0.15]);

  // Six wheels on rocker arms.
  const wheels: RoverModel['wheels'] = [];
  for (const side of [-1, 1] as const) {
    part(CreateBox(`rocker-${side}`, { width: 0.08, height: 0.08, depth: 1.8 }, scene), dark, root, [side * 0.72, 0.62, 0], [0.0, 0, 0]);
    for (const z of ROVER.axles) {
      part(CreateBox(`strut-${side}-${z}`, { width: 0.06, height: 0.36, depth: 0.06 }, scene), dark, root, [side * 0.72, 0.44, z]);
      const pivot = new TransformNode(`wheel-${side}-${z}`, scene);
      pivot.parent = root;
      pivot.position = new Vector3(side * ROVER.halfTrack, ROVER.wheelRadius, z);
      part(CreateCylinder('tyre', { diameter: ROVER.wheelRadius * 2, height: 0.26, tessellation: 20 }, scene), tyre, pivot, [0, 0, 0], [0, 0, Math.PI / 2]);
      // Treads and a hub so the spin is visible.
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4;
        part(CreateBox('tread', { width: 0.27, height: 0.03, depth: ROVER.wheelRadius * 2.04 }, scene), dark, pivot, [0, 0, 0], [a, 0, 0]);
      }
      part(CreateCylinder('hub', { diameter: 0.18, height: 0.28, tessellation: 12 }, scene), foil, pivot, [0, 0, 0], [0, 0, Math.PI / 2]);
      wheels.push({ pivot, side });
    }
  }

  // Mast with a camera head: the rover's "face".
  part(CreateCylinder('mast', { diameter: 0.07, height: 0.85, tessellation: 10 }, scene), body, root, [ROVER.mastSide, 1.45, ROVER.mastForward]);
  const head = new TransformNode('head', scene);
  head.parent = root;
  head.position = new Vector3(ROVER.mastSide, ROVER.mastHeight - 0.15, ROVER.mastForward);
  part(CreateBox('head-box', { width: 0.42, height: 0.22, depth: 0.22 }, scene), body, head, [0, 0, 0]);
  for (const x of [-0.1, 0.1]) {
    part(CreateCylinder(`eye-${x}`, { diameter: 0.1, height: 0.06, tessellation: 16 }, scene), dark, head, [x, 0, 0.12], [Math.PI / 2, 0, 0]);
    part(CreateSphere(`lens-${x}`, { diameter: 0.07, segments: 8 }, scene), glow, head, [x, 0, 0.14]);
  }

  // Robotic arm folded at the front, with a sample scoop.
  const arm = new TransformNode('arm', scene);
  arm.parent = root;
  arm.position = new Vector3(-0.35, 0.8, 0.98);
  part(CreateBox('arm-upper', { width: 0.07, height: 0.07, depth: 0.6 }, scene), dark, arm, [0, 0, 0.25], [0.5, 0, 0]);
  part(CreateBox('arm-lower', { width: 0.06, height: 0.06, depth: 0.5 }, scene), body, arm, [0, -0.25, 0.5], [-0.9, 0, 0]);
  part(CreateBox('scoop', { width: 0.18, height: 0.1, depth: 0.14 }, scene), foil, arm, [0, -0.45, 0.62]);

  // High-gain antenna and a whip antenna at the back.
  part(CreateCylinder('dish', { diameterTop: 0.5, diameterBottom: 0.1, height: 0.12, tessellation: 24 }, scene), body, root, [-0.4, 1.3, -0.75], [-0.5, 0, 0]);
  part(CreateCylinder('dish-post', { diameter: 0.05, height: 0.25, tessellation: 8 }, scene), dark, root, [-0.4, 1.15, -0.75]);
  part(CreateCylinder('whip', { diameter: 0.015, height: 0.9, tessellation: 6 }, scene), dark, root, [0.5, 1.5, -0.85]);
  part(CreateSphere('whip-tip', { diameter: 0.05, segments: 6 }, scene), glow, root, [0.5, 1.95, -0.85]);

  // Headlights.
  const lights = [-0.42, 0.42].map((x) => part(CreateSphere(`lamp-${x}`, { diameter: 0.12, segments: 8 }, scene), lamp, root, [x, 0.85, 0.96]));
  return { root, wheels, head, arm, lights };
}
