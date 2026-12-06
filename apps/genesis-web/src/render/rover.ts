import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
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
  /** Suspension travel each way, m. */
  travel: 0.16,
};

export interface RoverWheel {
  /** Moves up and down with the suspension. */
  mount: TransformNode;
  /** Spins about the axle. */
  pivot: TransformNode;
  side: -1 | 1;
  /** Axle position along the body, m. */
  z: number;
  /** Current suspension offset, m (positive = compressed). */
  offset: number;
}

export interface RoverModel {
  root: TransformNode;
  /** The sprung body (chassis, deck, mast), which pitches and rolls on the suspension. */
  body: TransformNode;
  wheels: RoverWheel[];
  head: TransformNode;
  arm: TransformNode;
  lights: Mesh[];
  /** Scanner emitter at the mast head. */
  emitter: TransformNode;
}

function pbr(scene: Scene, name: string, color: Color3, metallic: number, roughness: number, emissive?: Color3) {
  const m = new PBRMaterial(name, scene);
  m.albedoColor = color;
  m.metallic = metallic;
  m.roughness = roughness;
  m.environmentIntensity = 0;
  m.directIntensity = 1.2;
  if (emissive) m.emissiveColor = emissive;
  return m;
}

/** Build the rover from primitives. The root sits on the ground between the wheels, facing +z. */
export function buildRover(scene: Scene): RoverModel {
  const root = new TransformNode('rover', scene);
  const body = new TransformNode('rover-body', scene);
  body.parent = root;
  const white = pbr(scene, 'rover-white', new Color3(0.86, 0.85, 0.82), 0.1, 0.42);
  const foil = pbr(scene, 'rover-foil', new Color3(0.95, 0.7, 0.28), 1, 0.32, new Color3(0.06, 0.035, 0.005));
  const dark = pbr(scene, 'rover-dark', new Color3(0.14, 0.15, 0.17), 0.6, 0.45);
  const metal = pbr(scene, 'rover-metal', new Color3(0.6, 0.62, 0.66), 1, 0.3);
  const tyre = pbr(scene, 'rover-tyre', new Color3(0.2, 0.2, 0.22), 0.3, 0.75);
  const cell = pbr(scene, 'rover-cell', new Color3(0.05, 0.08, 0.22), 0.4, 0.15, new Color3(0.005, 0.01, 0.03));
  const glow = pbr(scene, 'rover-glow', new Color3(0.2, 0.7, 1), 0, 0.3, new Color3(0.3, 0.8, 1));
  const lamp = pbr(scene, 'rover-lamp', new Color3(1, 0.95, 0.8), 0, 0.2, new Color3(1, 0.92, 0.75));
  const red = pbr(scene, 'rover-red', new Color3(0.8, 0.15, 0.1), 0, 0.4, new Color3(0.5, 0.05, 0.02));

  const part = (m: Mesh, material: PBRMaterial, parent: TransformNode, pos: [number, number, number], rot?: [number, number, number]) => {
    m.material = material;
    m.parent = parent;
    m.position = new Vector3(...pos);
    if (rot) m.rotation = new Vector3(...rot);
    return m;
  };

  // Sprung body: a chamfered chassis with a gold-foil belly, radiator fins and a segmented solar deck.
  part(CreateBox('chassis', { width: 1.3, height: 0.42, depth: 1.9 }, scene), white, body, [0, 0.82, 0]);
  for (const s of [-1, 1]) part(CreateBox(`chamfer-${s}`, { width: 0.2, height: 0.3, depth: 1.86 }, scene), white, body, [s * 0.66, 0.92, 0], [0, 0, s * -0.6]);
  part(CreateBox('belly', { width: 1.16, height: 0.16, depth: 1.7 }, scene), foil, body, [0, 0.55, 0]);
  for (let k = 0; k < 6; k++) part(CreateBox(`fin-${k}`, { width: 0.02, height: 0.22, depth: 0.5 }, scene), metal, body, [-0.45 + k * 0.18, 0.86, -1.0], [0.25, 0, 0]);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) part(CreateBox(`cell-${i}-${j}`, { width: 0.52, height: 0.03, depth: 0.34 }, scene), cell, body, [-0.56 + i * 0.56, 1.075, -0.72 + j * 0.37]);
  part(CreateBox('deck-frame', { width: 1.74, height: 0.03, depth: 1.54 }, scene), metal, body, [0, 1.055, -0.17]);
  // Instrument boxes and a warning beacon.
  part(CreateBox('instr-a', { width: 0.34, height: 0.2, depth: 0.28 }, scene), white, body, [0.38, 1.18, 0.62]);
  part(CreateBox('instr-b', { width: 0.24, height: 0.14, depth: 0.22 }, scene), dark, body, [-0.12, 1.16, 0.66]);
  part(CreateSphere('beacon', { diameter: 0.07, segments: 8 }, scene), red, body, [-0.62, 1.12, -0.95]);

  // Six wheels on a rocker-bogie: each wheel has its own sprung mount and a spin pivot.
  const wheels: RoverWheel[] = [];
  for (const side of [-1, 1] as const) {
    part(CreateBox(`rocker-${side}`, { width: 0.08, height: 0.08, depth: 1.2 }, scene), dark, body, [side * 0.74, 0.66, 0.25], [-0.12, 0, 0]);
    part(CreateBox(`bogie-${side}`, { width: 0.07, height: 0.07, depth: 1.0 }, scene), dark, body, [side * 0.74, 0.56, -0.45], [0.1, 0, 0]);
    part(CreateCylinder(`diff-${side}`, { diameter: 0.14, height: 0.12, tessellation: 12 }, scene), metal, body, [side * 0.7, 0.68, -0.05], [0, 0, Math.PI / 2]);
    for (const z of ROVER.axles) {
      const mount = new TransformNode(`mount-${side}-${z}`, scene);
      mount.parent = root;
      mount.position = new Vector3(side * ROVER.halfTrack, ROVER.wheelRadius, z);
      part(CreateCylinder(`strut-${side}-${z}`, { diameter: 0.05, height: 0.36, tessellation: 8 }, scene), metal, mount, [-side * 0.12, 0.2, 0]);
      const pivot = new TransformNode(`wheel-${side}-${z}`, scene);
      pivot.parent = mount;
      part(CreateCylinder('tyre', { diameter: ROVER.wheelRadius * 2, height: 0.26, tessellation: 28 }, scene), tyre, pivot, [0, 0, 0], [0, 0, Math.PI / 2]);
      part(CreateTorus('rim', { diameter: ROVER.wheelRadius * 1.4, thickness: 0.04, tessellation: 24 }, scene), metal, pivot, [side * 0.13, 0, 0], [0, 0, Math.PI / 2]);
      // Grousers: cleats across the tread for grip in loose ground; they make the spin visible.
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI * 2) / 12;
        part(CreateBox('grouser', { width: 0.27, height: 0.035, depth: 0.05 }, scene), dark, pivot, [0, Math.cos(a) * ROVER.wheelRadius, Math.sin(a) * ROVER.wheelRadius], [a, 0, 0]);
      }
      part(CreateCylinder('hub', { diameter: 0.16, height: 0.29, tessellation: 12 }, scene), foil, pivot, [0, 0, 0], [0, 0, Math.PI / 2]);
      wheels.push({ mount, pivot, side, z, offset: 0 });
    }
  }

  // Mast with a camera head: the rover's "face".
  part(CreateCylinder('mast', { diameter: 0.07, height: 0.85, tessellation: 10 }, scene), metal, body, [ROVER.mastSide, 1.45, ROVER.mastForward]);
  const head = new TransformNode('head', scene);
  head.parent = body;
  head.position = new Vector3(ROVER.mastSide, ROVER.mastHeight - 0.15, ROVER.mastForward);
  part(CreateBox('head-box', { width: 0.42, height: 0.22, depth: 0.22 }, scene), white, head, [0, 0, 0]);
  part(CreateBox('head-visor', { width: 0.38, height: 0.1, depth: 0.02 }, scene), dark, head, [0, 0.0, 0.115]);
  for (const x of [-0.1, 0.1]) {
    part(CreateCylinder(`eye-${x}`, { diameter: 0.1, height: 0.06, tessellation: 16 }, scene), dark, head, [x, 0, 0.12], [Math.PI / 2, 0, 0]);
    part(CreateSphere(`lens-${x}`, { diameter: 0.07, segments: 8 }, scene), glow, head, [x, 0, 0.145]);
  }
  const emitter = new TransformNode('emitter', scene);
  emitter.parent = head;
  emitter.position = new Vector3(0, -0.06, 0.15);

  // Robotic arm folded at the front, with a sample scoop.
  const arm = new TransformNode('arm', scene);
  arm.parent = body;
  arm.position = new Vector3(-0.35, 0.8, 0.98);
  part(CreateBox('arm-upper', { width: 0.07, height: 0.07, depth: 0.6 }, scene), metal, arm, [0, 0, 0.25], [0.5, 0, 0]);
  part(CreateBox('arm-lower', { width: 0.06, height: 0.06, depth: 0.5 }, scene), white, arm, [0, -0.25, 0.5], [-0.9, 0, 0]);
  part(CreateBox('scoop', { width: 0.18, height: 0.1, depth: 0.14 }, scene), foil, arm, [0, -0.45, 0.62]);

  // High-gain antenna and a whip antenna at the back.
  part(CreateCylinder('dish', { diameterTop: 0.5, diameterBottom: 0.1, height: 0.12, tessellation: 24 }, scene), white, body, [-0.4, 1.3, -0.75], [-0.5, 0, 0]);
  part(CreateCylinder('dish-post', { diameter: 0.05, height: 0.25, tessellation: 8 }, scene), dark, body, [-0.4, 1.15, -0.75]);
  part(CreateCylinder('whip', { diameter: 0.015, height: 0.9, tessellation: 6 }, scene), dark, body, [0.5, 1.5, -0.85]);
  part(CreateSphere('whip-tip', { diameter: 0.05, segments: 6 }, scene), glow, body, [0.5, 1.95, -0.85]);

  // Headlights.
  const lights = [-0.42, 0.42].map((x) => part(CreateSphere(`lamp-${x}`, { diameter: 0.12, segments: 8 }, scene), lamp, body, [x, 0.85, 0.96]));
  return { root, body, wheels, head, arm, lights, emitter };
}
