import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import '@babylonjs/core/Meshes/instancedMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { CreatureSpec } from '@genesis/biology';
import { PATCH_HALF, type LandingSite } from '@genesis/adventure';

/**
 * The animals of the world's deep-time fauna, one herd per species record, as articulated
 * procedural bodies. What comes from the simulation: each species' body plan, mass, length, diet,
 * colour and herd size, and the planet's gravity. What follows from physics here:
 *
 * - Torso girth from mass at the density of water (the body holds the animal's volume).
 * - Leg bone diameter from equal bone stress, d ∝ √(M g) (elephant: ~0.4 m at 6 t on Earth).
 * - Walking and running speeds from Froude-number similarity, v = √(Fr g h) with hip height h
 *   (walk Fr ≈ 0.25, gallop up to Fr ≈ 2.5, heavy animals capped near Fr ≈ 1; Alexander 1989).
 * - Stride frequency from speed and stride length, so big animals step slowly.
 *
 * Shapes, colours, patterns and behaviour (grazing, alarm, flight, hunting, rest at night,
 * bunching in storms) are FICTIONAL.
 */

type Behaviour = 'walk' | 'graze' | 'alert' | 'flee' | 'hunt' | 'feed' | 'rest' | 'down' | 'work' | 'wave';

interface Leg {
  hip: TransformNode;
  knee: TransformNode;
  /** Phase offset in the gait cycle (0..1). */
  offset: number;
  side: -1 | 1;
}

interface Animal {
  spec: CreatureSpec;
  body: Build;
  root: TransformNode;
  herd: Herd;
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  offset: [number, number];
  state: Behaviour;
  timer: number;
  /** Hunter's target, or the hunter chasing this animal. */
  other: Animal | null;
  altitude: number;
  hunger: number;
  visible: boolean;
  /** Kinematic collider updater, for big animals. */
  move: ((x: number, y: number, z: number) => void) | null;
}

interface Herd {
  spec: CreatureSpec;
  x: number;
  z: number;
  tx: number;
  tz: number;
  wait: number;
}

interface Build {
  pelvis: TransformNode;
  neck: TransformNode[];
  head: TransformNode;
  jaw: TransformNode | null;
  tail: TransformNode[];
  legs: Leg[];
  wings: { inner: TransformNode; outer: TransformNode; side: -1 | 1 }[];
  /** Arms of upright walkers (shoulder and elbow). */
  arms: { shoulder: TransformNode; elbow: TransformNode; side: -1 | 1 }[];
  /** Constant forward-up tilt of the body (apes lean on long arms). */
  pitch: number;
  hipHeight: number;
  torsoLen: number;
  girth: number;
  meshes: AbstractMesh[];
}

export interface Observer {
  x: number;
  z: number;
  /** How alarming it is (a driving rover more than a quiet explorer). */
  alarm: number;
}

export interface FaunaOptions {
  detail: number;
  drawDistance: number;
  obstacles: readonly { x: number; z: number; r: number }[];
  addShadow(m: AbstractMesh): void;
  /** A kinematic collider following a big animal; returns its mover. */
  addBody(radius: number, halfHeight: number): (x: number, y: number, z: number) => void;
  /** Where the people live, and their fire, if there are people. */
  camp?: { x: number; z: number; fire: { x: number; z: number } | null; radius: number; population: number } | null;
}

const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};

/** A species skin: countershaded (pale belly, dark back) with stripes, spots or mottling. */
function skin(scene: Scene, spec: CreatureSpec, seed: number) {
  const W = 128, H = 128;
  const t = new DynamicTexture(`skin-${spec.id}`, { width: W, height: H }, scene, true);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(W, H);
  const [r, g, b] = hsl(spec.hue, 0.42, 0.42);
  const [pr, pg, pb] = hsl((spec.hue + 0.08) % 1, 0.32, 0.18);
  const pattern = ['stripes', 'spots', 'mottle', 'plain'][seed % 4];
  let s = seed + 1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const spots = Array.from({ length: 26 }, () => [rnd() * W, rnd() * H, 3 + rnd() * 7] as const);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // Sphere and cylinder UVs: v = 0 at the bottom, 1 at the top.
      const v = 1 - y / H;
      const belly = Math.max(0, Math.min(1, (0.42 - Math.abs(v - 0.15)) * 2.5));
      let mark = 0;
      if (pattern === 'stripes') mark = Math.sin(x * 0.32 + Math.sin(y * 0.09) * 2.4) > 0.55 ? 1 : 0;
      else if (pattern === 'spots') mark = spots.some(([sx, sy, sr]) => Math.hypot(((x - sx + W * 1.5) % W) - W / 2, y - sy) < sr) ? 1 : 0;
      else if (pattern === 'mottle') mark = Math.sin(x * 0.21) * Math.cos(y * 0.17) + Math.sin((x + y) * 0.11) > 0.8 ? 0.7 : 0;
      mark *= Math.max(0, v - 0.25) * 1.4;
      const grain = 0.92 + 0.1 * rnd();
      const k = (1 + 0.45 * belly) * grain;
      const R = (r * (1 - mark) + pr * mark) * k, G = (g * (1 - mark) + pg * mark) * k, B = (b * (1 - mark) + pb * mark) * k;
      img.data.set([Math.min(255, R * 255), Math.min(255, G * 255), Math.min(255, B * 255), 255], 4 * (y * W + x));
    }
  ctx.putImageData(img, 0, 0);
  t.update();
  return t;
}

function lump(m: Mesh, amount: number, k: number) {
  const p = m.getVerticesData(VertexBuffer.PositionKind)!;
  for (let i = 0; i < p.length; i += 3) {
    const n = 1 + amount * Math.sin(p[i] * 9 + k) * Math.cos(p[i + 2] * 7 + p[i + 1] * 5);
    p[i] *= n;
    p[i + 1] *= n;
    p[i + 2] *= n;
  }
  m.updateVerticesData(VertexBuffer.PositionKind, p);
  const normals: number[] = [];
  VertexData.ComputeNormals(p, m.getIndices()!, normals);
  m.updateVerticesData(VertexBuffer.NormalKind, normals);
  return m;
}

/** Per-species part templates, drawn through GPU instances (one draw call per part and species). */
class Kit {
  private readonly templates = new Map<string, Mesh>();
  readonly skin: PBRMaterial;
  readonly dark: PBRMaterial;
  readonly bone: PBRMaterial;
  readonly membrane: PBRMaterial;
  readonly cloth: PBRMaterial;
  readonly wood: PBRMaterial;
  constructor(scene: Scene, readonly spec: CreatureSpec, seed: number) {
    const m = (name: string, color: Color3, rough: number) => {
      const p = new PBRMaterial(name, scene);
      p.albedoColor = color;
      p.metallic = 0;
      p.roughness = rough;
      p.environmentIntensity = 0;
      p.directIntensity = 1.15;
      return p;
    };
    this.skin = m(`skin-mat-${spec.id}`, Color3.White(), 0.72);
    this.skin.albedoTexture = skin(scene, spec, seed);
    this.dark = m(`eye-mat-${spec.id}`, new Color3(0.02, 0.02, 0.025), 0.05);
    this.bone = m(`bone-mat-${spec.id}`, new Color3(0.82, 0.78, 0.66), 0.5);
    const [r, g, b] = hsl(spec.hue, 0.35, 0.3);
    this.membrane = m(`membrane-${spec.id}`, new Color3(r, g, b), 0.6);
    this.membrane.backFaceCulling = false;
    this.membrane.subSurface.isTranslucencyEnabled = true;
    this.membrane.subSurface.translucencyIntensity = 0.8;
    const [cr, cg, cb] = hsl((spec.hue + 0.45) % 1, 0.45, 0.38);
    this.cloth = m(`cloth-${spec.id}`, new Color3(cr, cg, cb), 0.9);
    this.wood = m(`wood-${spec.id}`, new Color3(0.36, 0.25, 0.15), 0.85);
  }
  part(key: string, make: () => Mesh, material: PBRMaterial): AbstractMesh {
    let t = this.templates.get(key);
    if (!t) {
      t = make();
      t.material = material;
      t.receiveShadows = true;
      t.isPickable = false;
      // The template itself is never drawn; only its instances are.
      t.isVisible = false;
      this.templates.set(key, t);
    }
    const inst = t.createInstance(`${key}-i`);
    inst.isPickable = false;
    return inst;
  }
  dispose() {
    for (const t of this.templates.values()) t.dispose(false, true);
  }
}

export class Fauna {
  private readonly animals: Animal[] = [];
  private readonly herds: Herd[] = [];
  private readonly kits: Kit[] = [];
  private readonly nodes: TransformNode[] = [];
  private rnd: () => number;
  private readonly g: number;
  private night = false;
  private storm = false;

  constructor(private readonly scene: Scene, private readonly site: LandingSite, fauna: readonly CreatureSpec[], private readonly o: FaunaOptions) {
    let seed = site.id.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 2166136261);
    this.rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    this.g = site.gravity;
    let near = 0;
    fauna.forEach((spec, k) => {
      const kit = new Kit(scene, spec, k * 7 + spec.name.length);
      this.kits.push(kit);
      if (spec.plan === 'biped') {
        // The people live together at their camp, village or city.
        const camp = o.camp;
        if (!camp) return;
        const herd: Herd = { spec, x: camp.x, z: camp.z, tx: camp.x, tz: camp.z, wait: 1e9 };
        this.herds.push(herd);
        const n = Math.max(3, Math.round(camp.population * (o.detail >= 1 ? 1 : 0.6)));
        for (let i = 0; i < n; i++) {
          const a = this.makeAnimal(kit, herd);
          const t = this.rnd() * 6.28, r = 4 + this.rnd() * camp.radius;
          a.offset = [Math.cos(t) * r, Math.sin(t) * r];
          a.x = camp.x + a.offset[0];
          a.z = camp.z + a.offset[1];
          a.state = 'work';
          this.animals.push(a);
        }
        return;
      }
      const swimmer = spec.plan === 'swimmer';
      const herds = spec.plan === 'flyer' ? 1 : spec.mass > 5000 ? 1 : 2;
      for (let h = 0; h < herds; h++) {
        // The first herd of the first few land species grazes within sight of the landing.
        const close = !swimmer && spec.plan !== 'flyer' && h === 0 && near < 2;
        const p = swimmer ? this.waterPoint(10, PATCH_HALF * 0.85) : close ? (this.landPoint(28, 75) ?? this.landPoint(30, PATCH_HALF * 0.8)) : this.landPoint(30, PATCH_HALF * 0.8);
        if (close && p) near++;
        if (!p) continue;
        const herd: Herd = { spec, x: p[0], z: p[1], tx: p[0], tz: p[1], wait: 0 };
        this.herds.push(herd);
        const n = Math.max(1, Math.round(spec.herd * (o.detail >= 1 ? 1 : 0.6)));
        for (let i = 0; i < n; i++) this.animals.push(this.makeAnimal(kit, herd));
      }
    });
  }

  private landPoint(rMin: number, rMax: number): [number, number] | null {
    for (let tries = 0; tries < 40; tries++) {
      const r = rMin + (rMax - rMin) * Math.sqrt(this.rnd());
      const a = this.rnd() * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      if (this.isLand(x, z)) return [x, z];
    }
    return null;
  }

  private waterPoint(rMin: number, rMax: number): [number, number] | null {
    if (this.site.liquidLevel == null || this.site.liquid !== 'water') return null;
    for (let tries = 0; tries < 80; tries++) {
      const r = rMin + (rMax - rMin) * Math.sqrt(this.rnd());
      const a = this.rnd() * Math.PI * 2;
      const x = r * Math.cos(a), z = r * Math.sin(a);
      if (this.isWater(x, z)) return [x, z];
    }
    return null;
  }

  /** Deep enough to swim in. */
  private isWater(x: number, z: number, depth = 0.8): boolean {
    if (this.site.liquidLevel == null || Math.abs(x) > PATCH_HALF + 300 || Math.abs(z) > PATCH_HALF + 300) return false;
    return this.site.height(x, z) < this.site.liquidLevel - depth;
  }

  private isLand(x: number, z: number, maxSlope = 1.2): boolean {
    if (Math.abs(x) > PATCH_HALF - 4 || Math.abs(z) > PATCH_HALF - 4) return false;
    const y = this.site.height(x, z);
    if (this.site.liquidLevel != null && y < this.site.liquidLevel + 0.3) return false;
    const slope = Math.abs(this.site.height(x + 2, z) - y) + Math.abs(this.site.height(x, z + 2) - y);
    return slope < maxSlope;
  }

  private blocked(x: number, z: number, r: number) {
    for (const o of this.o.obstacles) if (Math.abs(o.x - x) < o.r + r && Math.abs(o.z - z) < o.r + r && Math.hypot(o.x - x, o.z - z) < o.r + r) return true;
    return false;
  }

  /** Build an articulated body. Units: metres; the root sits on the ground, facing +z. */
  private build(kit: Kit, root: TransformNode): Build {
    if (kit.spec.plan === 'biped') return this.buildBiped(kit, root);
    if (kit.spec.plan === 'swimmer') return this.buildSwimmer(kit, root);
    const spec = kit.spec;
    const scene = this.scene;
    const L = spec.length;
    const meshes: AbstractMesh[] = [];
    const node = (name: string, parent: TransformNode, pos: [number, number, number]) => {
      const n = new TransformNode(name, scene);
      n.parent = parent;
      n.position.set(...pos);
      this.nodes.push(n);
      return n;
    };
    const attach = (m: AbstractMesh, parent: TransformNode, pos: [number, number, number] = [0, 0, 0], scale?: [number, number, number], rot?: [number, number, number]) => {
      m.parent = parent;
      m.position.set(...pos);
      if (scale) m.scaling.set(...scale);
      if (rot) m.rotation.set(...rot);
      this.o.addShadow(m);
      meshes.push(m);
      return m;
    };
    const flyer = spec.plan === 'flyer';
    const crawler = spec.plan === 'crawler';
    const hexapod = spec.plan === 'hexapod';
    const ape = spec.plan === 'ape';
    const volume = spec.mass / 1000;
    const torsoLen = L * (flyer ? 0.42 : crawler ? 0.62 : ape ? 0.5 : 0.56);
    // Torso holds ~85% of the volume: an ellipsoid of length torsoLen and diameter `girth`.
    const girth = Math.min(torsoLen * 0.95, 2 * Math.sqrt((0.85 * volume) / ((4 / 3) * Math.PI * (torsoLen / 2))));
    const big = spec.mass > 3000;
    const hipHeight = flyer ? 0 : crawler ? girth * 0.45 : ape ? L * 0.36 : Math.max(girth * 0.75, L * (big ? 0.26 : 0.22));
    const pelvis = node('pelvis', root, [0, hipHeight + girth * (crawler ? 0.1 : 0.3), 0]);
    attach(kit.part('torso', () => lump(CreateSphere('torso', { diameter: 1, segments: 14 }, scene), 0.04, 1), kit.skin), pelvis, [0, 0, 0], [girth * (crawler ? 1.15 : 0.82), girth * (crawler ? 0.8 : 1.12), torsoLen]);
    if (big && spec.diet === 'grazer') attach(kit.part('hump', () => CreateSphere('hump', { diameter: 1, segments: 10 }, scene), kit.skin), pelvis, [0, girth * 0.32, torsoLen * 0.1], [girth * 0.6, girth * 0.4, torsoLen * 0.5]);

    // Neck: a chain of segments. Long for big grazers (browsing high), short for hunters.
    const neckLen = flyer ? L * 0.12 : ape ? L * 0.06 : (big && spec.diet === 'grazer' ? 0.42 : spec.diet === 'hunter' ? 0.14 : 0.2) * L;
    const segs = neckLen > L * 0.3 ? 5 : 3;
    const neck: TransformNode[] = [];
    let parent: TransformNode = node('neck-base', pelvis, [0, girth * 0.15, torsoLen * 0.42]);
    parent.rotation.x = big && spec.diet === 'grazer' ? -0.9 : flyer ? -0.1 : -0.35;
    const segLen = neckLen / segs;
    for (let i = 0; i < segs; i++) {
      const d0 = girth * 0.42 * (1 - (0.55 * i) / segs);
      const d1 = girth * 0.42 * (1 - (0.55 * (i + 1)) / segs);
      const seg = node(`neck-${i}`, parent, [0, 0, i === 0 ? 0 : segLen]);
      attach(kit.part(`neck-${i}`, () => CreateCylinder('n', { height: 1, diameterTop: d1 / d0, diameterBottom: 1, tessellation: 10 }, scene), kit.skin), seg, [0, 0, segLen / 2], [d0, segLen * 1.4, d0], [Math.PI / 2, 0, 0]);
      neck.push(seg);
      parent = seg;
    }
    const headSize = ape ? L * 0.2 : Math.max(girth * 0.32, L * (spec.diet === 'hunter' ? 0.12 : 0.08));
    const head = node('head', parent, [0, 0, segLen]);
    head.rotation.x = big && spec.diet === 'grazer' ? 0.8 : 0.3;
    attach(kit.part('skull', () => lump(CreateSphere('h', { diameter: 1, segments: 10 }, scene), 0.05, 4), kit.skin), head, [0, 0, headSize * 0.35], [headSize * 0.8, headSize * 0.75, headSize * 1.25]);
    let jaw: TransformNode | null = null;
    if (!flyer) {
      jaw = node('jaw', head, [0, -headSize * 0.18, headSize * 0.25]);
      attach(kit.part('jaw', () => CreateSphere('j', { diameter: 1, segments: 8 }, scene), kit.skin), jaw, [0, 0, headSize * 0.4], [headSize * 0.6, headSize * 0.3, headSize * 1.05]);
      if (spec.diet === 'hunter')
        for (const sx of [-1, 1])
          for (let k = 0; k < 3; k++)
            attach(kit.part('tooth', () => CreateCylinder('tooth', { height: 1, diameterTop: 0, diameterBottom: 0.4, tessellation: 4 }, scene), kit.bone), head, [sx * headSize * 0.22, -headSize * 0.2, headSize * (0.55 + k * 0.15)], [headSize * 0.07, headSize * 0.18, headSize * 0.07], [Math.PI, 0, 0]);
    } else {
      attach(kit.part('beak', () => CreateCylinder('beak', { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 6 }, scene), kit.bone), head, [0, -headSize * 0.05, headSize * 1.1], [headSize * 0.35, headSize * 1.1, headSize * 0.3], [Math.PI / 2, 0, 0]);
    }
    // Eyes: forward-facing for hunters (depth vision), to the side for grazers (wide watch).
    const eyeAngle = spec.diet === 'hunter' ? 0.35 : 1.0;
    for (const sx of [-1, 1])
      attach(kit.part('eye', () => CreateSphere('e', { diameter: 1, segments: 8 }, scene), kit.dark), head, [sx * Math.sin(eyeAngle) * headSize * 0.38, headSize * 0.16, headSize * (0.35 + Math.cos(eyeAngle) * 0.42)], [headSize * 0.17, headSize * 0.17, headSize * 0.17]);
    if (big && spec.diet === 'grazer')
      for (const sx of [-1, 1]) attach(kit.part('horn', () => CreateCylinder('horn', { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 7 }, scene), kit.bone), head, [sx * headSize * 0.3, headSize * 0.42, headSize * 0.1], [headSize * 0.16, headSize * 0.6, headSize * 0.16], [-0.5, 0, sx * -0.35]);

    // Tail: a tapering chain that sways.
    const tail: TransformNode[] = [];
    const tailLen = L * (flyer ? 0.3 : crawler ? 0.12 : ape ? 0.02 : 0.32);
    const tsegs = 4;
    parent = node('tail-base', pelvis, [0, girth * 0.05, -torsoLen * 0.42]);
    parent.rotation.x = flyer ? 0 : -0.25;
    for (let i = 0; i < tsegs; i++) {
      const d = girth * 0.38 * (1 - i / tsegs) + 0.01;
      const seg = node(`tail-${i}`, parent, [0, 0, i === 0 ? 0 : -tailLen / tsegs]);
      attach(kit.part(`tail-${i}`, () => CreateCylinder('t', { height: 1, diameterTop: 1, diameterBottom: Math.max(0.2, 1 - 1 / tsegs), tessellation: 8 }, scene), kit.skin), seg, [0, 0, -tailLen / tsegs / 2], [d, (tailLen / tsegs) * 1.4, d], [Math.PI / 2, 0, 0]);
      tail.push(seg);
      parent = seg;
    }

    // Legs: hip and knee joints. Bone diameter from equal stress: d ∝ √(M g).
    const legs: Leg[] = [];
    if (!flyer) {
      const pairs = crawler || hexapod ? 3 : 2;
      const legD = Math.max(L * 0.025, Math.min(girth * 0.34, 0.4 * Math.sqrt((spec.mass / 6000) / pairs * 2) * spec.legFactor));
      const upper = hipHeight * (crawler ? 0.7 : 0.52);
      const lower = hipHeight * (crawler ? 0.7 : 0.55);
      // Walk: lateral sequence for four legs, alternating tripods for six.
      const offsets = pairs === 2 ? [0, 0.5, 0.75, 0.25] : [0, 0.5, 0.5, 0, 0, 0.5];
      for (let p = 0; p < pairs; p++) {
        for (const side of [-1, 1] as const) {
          const z = (pairs === 2 ? (p === 0 ? 0.32 : -0.3) : 0.3 - p * 0.3) * torsoLen;
          const hip = node(`hip-${p}-${side}`, pelvis, [side * girth * (crawler ? 0.48 : 0.3), -girth * 0.15, z]);
          if (crawler || hexapod) hip.rotation.z = side * 0.8;
          // Apes lean on long arms: the front limbs are a third longer than the legs.
          const k = ape && p === 0 ? 1.45 : 1;
          attach(kit.part('thigh', () => CreateCylinder('u', { height: 1, diameterTop: 1.25, diameterBottom: 0.85, tessellation: 9 }, scene), kit.skin), hip, [0, (-upper * k) / 2, 0], [legD, upper * 1.08 * k, legD]);
          const knee = node(`knee-${p}-${side}`, hip, [0, -upper * k, 0]);
          if (crawler || hexapod) knee.rotation.z = side * -1.3;
          attach(kit.part('shin', () => CreateCylinder('l', { height: 1, diameterTop: 0.85, diameterBottom: 0.7, tessellation: 8 }, scene), kit.skin), knee, [0, (-lower * k) / 2, 0], [legD * 0.85, lower * k, legD * 0.85]);
          attach(kit.part('foot', () => CreateSphere('f', { diameter: 1, segments: 6 }, scene), kit.skin), knee, [0, -lower * k, legD * 0.25], [legD * 1.25, legD * 0.45, legD * 1.6]);
          legs.push({ hip, knee, offset: offsets[legs.length], side });
        }
      }
    }
    const wings: Build['wings'] = [];
    if (flyer) {
      const span = L * 1.6;
      for (const side of [-1, 1] as const) {
        const inner = node(`wing-in-${side}`, pelvis, [side * girth * 0.4, girth * 0.2, torsoLen * 0.05]);
        attach(kit.part('wing-a', () => CreateSphere('w', { diameter: 1, segments: 8 }, scene), kit.membrane), inner, [side * span * 0.2, 0, 0], [span * 0.42, girth * 0.08, torsoLen * 0.9]);
        const outer = node(`wing-out-${side}`, inner, [side * span * 0.4, 0, 0]);
        attach(kit.part('wing-b', () => CreateSphere('w', { diameter: 1, segments: 8 }, scene), kit.membrane), outer, [side * span * 0.2, 0, -torsoLen * 0.12], [span * 0.42, girth * 0.06, torsoLen * 0.65]);
        wings.push({ inner, outer, side });
      }
    }
    if (ape) pelvis.rotation.x = -0.35;
    return { pelvis, neck, head, jaw, tail, legs, wings, arms: [], pitch: ape ? -0.35 : 0, hipHeight, torsoLen, girth, meshes };
  }

  private parts(kit: Kit, root: TransformNode) {
    const scene = this.scene;
    const meshes: AbstractMesh[] = [];
    const node = (name: string, parent: TransformNode, pos: [number, number, number]) => {
      const n = new TransformNode(name, scene);
      n.parent = parent;
      n.position.set(...pos);
      this.nodes.push(n);
      return n;
    };
    const attach = (m: AbstractMesh, parent: TransformNode, pos: [number, number, number] = [0, 0, 0], scale?: [number, number, number], rot?: [number, number, number]) => {
      m.parent = parent;
      m.position.set(...pos);
      if (scale) m.scaling.set(...scale);
      if (rot) m.rotation.set(...rot);
      this.o.addShadow(m);
      meshes.push(m);
      return m;
    };
    void root;
    return { node, attach, meshes, kit };
  }

  /**
   * People: upright, two legs, two free arms, a big head. Height and mass copy Earth's hominins.
   * What they wear and carry follows their stage: bare and furred before language, dressed after;
   * spears once they make stone tools.
   */
  private buildBiped(kit: Kit, root: TransformNode): Build {
    const { node, attach, meshes } = this.parts(kit, root);
    const scene = this.scene;
    const spec = kit.spec;
    const H = spec.length;
    const stages = ['upright', 'tool-makers', 'fire', 'symbols', 'farming', 'cities', 'radio'];
    const level = stages.indexOf(spec.mind ?? 'upright');
    const dressed = level >= 3;
    const hipHeight = H * 0.5;
    const torsoLen = H * 0.3;
    const width = H * 0.2;
    const pelvis = node('pelvis', root, [0, hipHeight, 0]);
    const chest = node('chest', pelvis, [0, torsoLen * 0.5, 0]);
    const body = dressed ? kit.cloth : kit.skin;
    attach(kit.part('b-torso', () => lump(CreateSphere('bt', { diameter: 1, segments: 12 }, scene), 0.03, 2), body), chest, [0, 0, 0], [width, torsoLen * 1.15, width * 0.62]);
    attach(kit.part('b-hips', () => CreateSphere('bh', { diameter: 1, segments: 10 }, scene), body), pelvis, [0, 0, 0], [width * 0.9, torsoLen * 0.45, width * 0.6]);
    const neck = node('neck', chest, [0, torsoLen * 0.55, 0]);
    const head = node('head', neck, [0, H * 0.07, 0]);
    // A large rounded braincase over a small face.
    attach(kit.part('b-head', () => lump(CreateSphere('bhd', { diameter: 1, segments: 12 }, scene), 0.025, 5), kit.skin), head, [0, 0, 0], [H * 0.12, H * 0.14, H * 0.135]);
    for (const sx of [-1, 1]) attach(kit.part('eye', () => CreateSphere('e', { diameter: 1, segments: 8 }, scene), kit.dark), head, [sx * H * 0.025, H * 0.01, H * 0.062], [H * 0.018, H * 0.018, H * 0.012]);
    if (!dressed) attach(kit.part('b-brow', () => CreateSphere('bb', { diameter: 1, segments: 8 }, scene), kit.skin), head, [0, H * 0.028, H * 0.05], [H * 0.1, H * 0.025, H * 0.04]);
    const legs: Leg[] = [];
    const legD = H * 0.065;
    for (const side of [-1, 1] as const) {
      const hip = node(`b-hip-${side}`, pelvis, [side * width * 0.28, 0, 0]);
      attach(kit.part('b-thigh', () => CreateCylinder('bth', { height: 1, diameterTop: 1.2, diameterBottom: 0.8, tessellation: 9 }, scene), body), hip, [0, -hipHeight * 0.25, 0], [legD, hipHeight * 0.52, legD]);
      const knee = node(`b-knee-${side}`, hip, [0, -hipHeight * 0.5, 0]);
      attach(kit.part('b-shin', () => CreateCylinder('bsh', { height: 1, diameterTop: 0.85, diameterBottom: 0.6, tessellation: 8 }, scene), dressed && level >= 5 ? kit.cloth : kit.skin), knee, [0, -hipHeight * 0.24, 0], [legD * 0.85, hipHeight * 0.5, legD * 0.85]);
      attach(kit.part('b-foot', () => CreateSphere('bf', { diameter: 1, segments: 6 }, scene), dressed ? kit.wood : kit.skin), knee, [0, -hipHeight * 0.48, legD * 0.5], [legD * 1.1, legD * 0.5, legD * 2.2]);
      legs.push({ hip, knee, offset: side < 0 ? 0 : 0.5, side });
    }
    const arms: Build['arms'] = [];
    const armD = H * 0.05;
    for (const side of [-1, 1] as const) {
      const shoulder = node(`b-sh-${side}`, chest, [side * width * 0.55, torsoLen * 0.38, 0]);
      attach(kit.part('b-upper', () => CreateCylinder('bua', { height: 1, diameterTop: 1, diameterBottom: 0.8, tessellation: 8 }, scene), body), shoulder, [0, -H * 0.085, 0], [armD, H * 0.18, armD]);
      const elbow = node(`b-el-${side}`, shoulder, [0, -H * 0.17, 0]);
      attach(kit.part('b-fore', () => CreateCylinder('bfa', { height: 1, diameterTop: 0.85, diameterBottom: 0.65, tessellation: 8 }, scene), kit.skin), elbow, [0, -H * 0.08, 0], [armD * 0.85, H * 0.16, armD * 0.85]);
      attach(kit.part('b-hand', () => CreateSphere('bha', { diameter: 1, segments: 6 }, scene), kit.skin), elbow, [0, -H * 0.17, 0], [armD * 1.2, armD * 1.5, armD * 0.8]);
      // Tool makers carry a spear (later a staff) in the right hand.
      if (side === 1 && level >= 1 && level < 6)
        attach(kit.part('b-spear', () => CreateCylinder('bsp', { height: 1, diameter: 1, tessellation: 5 }, scene), kit.wood), elbow, [0, -H * 0.17, 0], [H * 0.02, H * 1.15, H * 0.02], [0.25, 0, 0]);
      arms.push({ shoulder, elbow, side });
    }
    if (level >= 3) attach(kit.part('b-hair', () => CreateSphere('bhr', { diameter: 1, segments: 10 }, scene), kit.dark), head, [0, H * 0.03, -H * 0.012], [H * 0.125, H * 0.11, H * 0.13]);
    return { pelvis, neck: [neck], head, jaw: null, tail: [], legs, wings: [], arms, pitch: 0, hipHeight, torsoLen, girth: width, meshes };
  }

  /** Sea animals: a streamlined body, a tail fin that drives it, side fins. */
  private buildSwimmer(kit: Kit, root: TransformNode): Build {
    const { node, attach, meshes } = this.parts(kit, root);
    const scene = this.scene;
    const L = kit.spec.length;
    const torsoLen = L * 0.62;
    const girth = Math.min(torsoLen * 0.4, 2 * Math.sqrt((0.9 * kit.spec.mass / 1000) / ((4 / 3) * Math.PI * (torsoLen / 2))));
    const pelvis = node('pelvis', root, [0, 0, 0]);
    attach(kit.part('fish-body', () => lump(CreateSphere('fb', { diameter: 1, segments: 14 }, scene), 0.03, 3), kit.skin), pelvis, [0, 0, 0], [girth * 0.7, girth, torsoLen]);
    attach(kit.part('fish-dorsal', () => CreateSphere('fd', { diameter: 1, segments: 8 }, scene), kit.membrane), pelvis, [0, girth * 0.55, -torsoLen * 0.05], [girth * 0.06, girth * 0.6, torsoLen * 0.3], [0.4, 0, 0]);
    for (const sx of [-1, 1]) {
      attach(kit.part('fish-pec', () => CreateSphere('fp', { diameter: 1, segments: 8 }, scene), kit.membrane), pelvis, [sx * girth * 0.4, -girth * 0.2, torsoLen * 0.18], [girth * 0.7, girth * 0.05, girth * 0.35], [0, sx * 0.5, sx * -0.4]);
      attach(kit.part('eye', () => CreateSphere('e', { diameter: 1, segments: 8 }, scene), kit.dark), pelvis, [sx * girth * 0.28, girth * 0.12, torsoLen * 0.4], [girth * 0.12, girth * 0.12, girth * 0.12]);
    }
    const head = node('head', pelvis, [0, 0, torsoLen * 0.45]);
    const tail: TransformNode[] = [];
    let parent: TransformNode = node('tail-base', pelvis, [0, 0, -torsoLen * 0.45]);
    for (let i = 0; i < 3; i++) {
      const seg = node(`tail-${i}`, parent, [0, 0, i === 0 ? 0 : -L * 0.08]);
      const d = girth * 0.5 * (1 - i / 3) + 0.01;
      attach(kit.part(`fish-tail-${i}`, () => CreateSphere('ft', { diameter: 1, segments: 8 }, scene), kit.skin), seg, [0, 0, -L * 0.04], [d * 0.6, d, L * 0.1]);
      tail.push(seg);
      parent = seg;
    }
    attach(kit.part('fish-fluke', () => CreateSphere('ff', { diameter: 1, segments: 8 }, scene), kit.membrane), parent, [0, 0, -L * 0.1], [girth * 0.06, girth * 1.1, L * 0.12]);
    return { pelvis, neck: [], head, jaw: null, tail, legs: [], wings: [], arms: [], pitch: 0, hipHeight: 0, torsoLen, girth, meshes };
  }

  private makeAnimal(kit: Kit, herd: Herd): Animal {
    const spec = kit.spec;
    const root = new TransformNode(`animal-${spec.id}-${this.animals.length}`, this.scene);
    this.nodes.push(root);
    const scale = 0.85 + 0.3 * this.rnd();
    const body = this.build(kit, root);
    root.scaling.setAll(scale);
    root.metadata = { species: spec.id };
    const a = this.rnd() * Math.PI * 2;
    const spread = Math.max(3, spec.length * 2.5);
    const offset: [number, number] = [Math.cos(a) * spread * Math.sqrt(this.rnd()) * 2, Math.sin(a) * spread * Math.sqrt(this.rnd()) * 2];
    const animal: Animal = {
      spec, body, root, herd, offset,
      x: herd.x + offset[0], z: herd.z + offset[1], heading: this.rnd() * 6.28, speed: 0, phase: this.rnd(),
      state: spec.diet === 'grazer' ? 'graze' : 'walk', timer: 3 + 10 * this.rnd(), other: null,
      altitude: spec.plan === 'flyer' ? 25 + 30 * this.rnd() : spec.plan === 'swimmer' ? -(0.4 + this.rnd() * 1.2) : 0, hunger: this.rnd(), visible: true,
      move: spec.plan !== 'flyer' && spec.plan !== 'swimmer' && spec.length > 1.6 ? this.o.addBody(body.girth * 0.5 * scale, (body.hipHeight + body.girth) * 0.5 * scale) : null,
    };
    return animal;
  }

  /** Walking and top speeds from Froude similarity at this gravity, m/s. */
  private speeds(a: Animal) {
    const h = Math.max(0.05, a.body.hipHeight || a.spec.length * 0.2);
    const walk = Math.sqrt(0.25 * this.g * h);
    const maxFr = a.spec.mass > 8000 ? 1 : a.spec.plan === 'crawler' ? 1.2 : 2.5;
    return { walk: Math.min(walk, 6), run: Math.min(Math.sqrt(maxFr * this.g * h), 22) };
  }

  /** Night: animals rest. Storms: herds bunch up. */
  setConditions(night: boolean, storm: boolean) {
    this.night = night;
    this.storm = storm;
  }

  update(dt: number, observers: readonly Observer[], viewer: { x: number; z: number }) {
    for (const h of this.herds) {
      h.wait -= dt;
      const d = Math.hypot(h.tx - h.x, h.tz - h.z);
      if (d < 2 || h.wait < -40) {
        if (h.wait <= 0) {
          if (h.spec.plan === 'biped') continue;
          const p = (h.spec.plan === 'swimmer' ? this.waterPoint(10, PATCH_HALF * 0.85) : this.landPoint(10, PATCH_HALF * 0.85)) ?? [h.x, h.z];
          const k = h.spec.diet === 'hunter' ? 1 : 0.35;
          h.tx = h.x + (p[0] - h.x) * k;
          h.tz = h.z + (p[1] - h.z) * k;
          h.wait = 8 + 20 * this.rnd();
        }
      } else if (!this.night && h.spec.plan !== 'biped') {
        const v = 0.6 * Math.sqrt(0.25 * this.g * Math.max(0.2, h.spec.length * 0.22));
        h.x += ((h.tx - h.x) / d) * v * dt;
        h.z += ((h.tz - h.z) / d) * v * dt;
      }
    }
    for (const a of this.animals) this.think(a, dt, observers);
    for (const a of this.animals) this.pose(a, dt, viewer);
  }

  private think(a: Animal, dt: number, observers: readonly Observer[]) {
    if (a.spec.plan === 'biped') return this.thinkPerson(a, dt, observers);
    if (a.spec.plan === 'swimmer') return this.thinkSwimmer(a, dt, observers);
    const spec = a.spec;
    const flyer = spec.plan === 'flyer';
    a.timer -= dt;
    a.hunger = Math.min(1, a.hunger + dt / 240);
    const sp = this.speeds(a);
    let tx = a.herd.x + a.offset[0] * (this.storm ? 0.4 : 1);
    let tz = a.herd.z + a.offset[1] * (this.storm ? 0.4 : 1);
    let want = sp.walk;
    if (a.state === 'down') {
      a.speed = 0;
      if (a.timer < 0) this.respawn(a);
      return;
    }
    if (flyer) {
      a.heading += dt * 0.25;
      tx = a.herd.x + Math.cos(a.heading + a.phase * 6.28) * 40;
      tz = a.herd.z + Math.sin(a.heading + a.phase * 6.28) * 40;
      a.x += (tx - a.x) * Math.min(1, dt * 0.8);
      a.z += (tz - a.z) * Math.min(1, dt * 0.8);
      a.speed = 8;
      return;
    }
    // Threats: the explorer and the rover, and hunters closing in.
    let threat: { x: number; z: number; d: number } | null = null;
    const shy = spec.diet === 'grazer' && spec.mass < 20_000;
    if (shy)
      for (const o of observers) {
        const d = Math.hypot(a.x - o.x, a.z - o.z);
        const flee = 8 + 10 * o.alarm;
        if (d < flee * 1.6 && (!threat || d < threat.d)) threat = { x: o.x, z: o.z, d };
      }
    if (a.other && a.other.state === 'hunt' && a.other.other === a) {
      const d = Math.hypot(a.x - a.other.x, a.z - a.other.z);
      if (d < 35) threat = { x: a.other.x, z: a.other.z, d };
    }
    if (threat && a.state !== 'feed') {
      const close = threat.d < (a.other ? 35 : 14);
      a.state = close ? 'flee' : 'alert';
      a.timer = 4;
      if (close) {
        tx = a.x + ((a.x - threat.x) / (threat.d || 1)) * 20;
        tz = a.z + ((a.z - threat.z) / (threat.d || 1)) * 20;
        want = sp.run;
      } else {
        // Stop, lift the head and face the disturbance.
        tx = a.x;
        tz = a.z;
        want = 0;
        a.heading = this.turn(a.heading, Math.atan2(threat.x - a.x, threat.z - a.z), dt * 2);
      }
    } else if (this.night) {
      a.state = 'rest';
      want = 0;
      tx = a.x;
      tz = a.z;
    } else if (a.state === 'feed') {
      want = 0;
      tx = a.x;
      tz = a.z;
      if (a.timer < 0) {
        a.state = 'walk';
        a.hunger = 0;
        a.other = null;
      }
    } else if (spec.diet === 'hunter') {
      if (a.state !== 'hunt' && a.hunger > 0.6) {
        // Prey: grazers it could overpower (up to ~1.5× its mass), within sight.
        let best: Animal | null = null;
        let bd = 90;
        for (const b of this.animals) {
          if (b === a || b.spec.diet !== 'grazer' || b.spec.plan === 'flyer' || b.state === 'down') continue;
          if (b.spec.mass > spec.mass * 1.5 || b.spec.mass < spec.mass * 0.02) continue;
          const d = Math.hypot(b.x - a.x, b.z - a.z);
          if (d < bd) {
            bd = d;
            best = b;
          }
        }
        if (best) {
          a.state = 'hunt';
          a.other = best;
          best.other = a;
          a.timer = 25;
        }
      }
      if (a.state === 'hunt' && a.other) {
        const p = a.other;
        tx = p.x;
        tz = p.z;
        want = sp.run;
        const d = Math.hypot(p.x - a.x, p.z - a.z);
        if (d < (spec.length + p.spec.length) * 0.35) {
          // Caught: the prey goes down and the hunter feeds.
          a.state = 'feed';
          a.timer = 30;
          p.state = 'down';
          p.timer = 45;
          p.other = null;
        } else if (a.timer < 0 || p.state === 'down') {
          // Gave up: the chase lasted too long.
          a.state = 'walk';
          a.hunger = 0.3;
          if (p.other === a) p.other = null;
          a.other = null;
        }
      }
    } else if (a.state === 'graze' || a.state === 'walk' || a.state === 'alert' || a.state === 'flee' || a.state === 'rest') {
      // Wander with the herd; stop to graze now and then.
      if (a.timer < 0) {
        a.state = a.state === 'graze' ? 'walk' : 'graze';
        a.timer = a.state === 'graze' ? 6 + 14 * this.rnd() : 4 + 8 * this.rnd();
        if (a.state === 'walk') {
          const r = Math.max(3, spec.length * 2.5);
          const t = this.rnd() * 6.28;
          a.offset = [Math.cos(t) * r * 2 * Math.sqrt(this.rnd()), Math.sin(t) * r * 2 * Math.sqrt(this.rnd())];
        }
      }
      if (a.state === 'graze') {
        want = 0;
        tx = a.x;
        tz = a.z;
      }
    }
    const dx = tx - a.x, dz = tz - a.z;
    const dist = Math.hypot(dx, dz);
    const target = dist > 0.6 ? Math.min(want, dist * 1.5 + (want > sp.walk ? want : 0)) : 0;
    // Big bodies accelerate slowly.
    a.speed += (target - a.speed) * Math.min(1, dt * (spec.mass > 5000 ? 0.8 : 2.2));
    if (dist > 0.2 && a.speed > 0.05) a.heading = this.turn(a.heading, Math.atan2(dx, dz), dt * (want > sp.walk ? 3.5 : 2));
    const r = a.body.girth * 0.5;
    const nx = a.x + Math.sin(a.heading) * a.speed * dt;
    const nz = a.z + Math.cos(a.heading) * a.speed * dt;
    if (this.isLand(nx, nz, 2) && !this.blocked(nx, nz, r)) {
      a.x = nx;
      a.z = nz;
    } else a.heading += 2 * dt;
  }

  /**
   * People go about their day around the camp: walking between places, working, gathering at the
   * fire at night. A rover nearby makes them stop and look; up close they step back, and some wave.
   * (Behaviour is FICTIONAL.)
   */
  private thinkPerson(a: Animal, dt: number, observers: readonly Observer[]) {
    const camp = this.o.camp;
    if (!camp) return;
    a.timer -= dt;
    const sp = { walk: Math.min(1.6, Math.sqrt(0.25 * this.g * a.body.hipHeight) * 1.1) };
    let tx = camp.x + a.offset[0], tz = camp.z + a.offset[1];
    let want = sp.walk;
    let near: { x: number; z: number; d: number } | null = null;
    for (const o of observers) {
      const d = Math.hypot(a.x - o.x, a.z - o.z);
      if (d < 26 && (!near || d < near.d)) near = { x: o.x, z: o.z, d };
    }
    if (this.night) {
      // Sit by the fire (or at home) through the night.
      const f = camp.fire ?? camp;
      const ang = a.phase * 6.28;
      tx = f.x + Math.cos(ang) * (3 + a.phase * 2);
      tz = f.z + Math.sin(ang) * (3 + a.phase * 2);
      if (Math.hypot(tx - a.x, tz - a.z) < 0.8) {
        a.state = 'rest';
        want = 0;
        a.heading = this.turn(a.heading, Math.atan2(f.x - a.x, f.z - a.z), dt * 2);
      } else a.state = 'walk';
    } else if (near) {
      a.heading = this.turn(a.heading, Math.atan2(near.x - a.x, near.z - a.z), dt * 3);
      if (near.d < 7) {
        // Too close: back away while watching.
        tx = a.x + ((a.x - near.x) / (near.d || 1)) * 4;
        tz = a.z + ((a.z - near.z) / (near.d || 1)) * 4;
        a.state = 'alert';
      } else {
        tx = a.x;
        tz = a.z;
        want = 0;
        if (a.state !== 'wave' && a.state !== 'alert') a.state = a.phase > 0.55 ? 'wave' : 'alert';
      }
    } else {
      if (a.state === 'alert' || a.state === 'wave' || a.state === 'rest') a.state = 'walk';
      if (a.timer < 0) {
        a.state = a.state === 'work' ? 'walk' : 'work';
        a.timer = a.state === 'work' ? 6 + 16 * this.rnd() : 5 + 8 * this.rnd();
        if (a.state === 'walk') {
          const t = this.rnd() * 6.28, r = 4 + this.rnd() * camp.radius;
          a.offset = [Math.cos(t) * r, Math.sin(t) * r];
        }
      }
      if (a.state === 'work') {
        tx = a.x;
        tz = a.z;
        want = 0;
      }
    }
    this.steer(a, tx, tz, want, sp.walk, dt);
  }

  /** Sea animals school and cruise below the surface; they dart away from a rover in the water. */
  private thinkSwimmer(a: Animal, dt: number, observers: readonly Observer[]) {
    a.timer -= dt;
    const v = Math.min(6, 0.6 + Math.sqrt(a.spec.length) * 1.2);
    let tx = a.herd.x + a.offset[0], tz = a.herd.z + a.offset[1];
    let want = v * 0.5;
    for (const o of observers) {
      const d = Math.hypot(a.x - o.x, a.z - o.z);
      if (d < 10) {
        tx = a.x + ((a.x - o.x) / (d || 1)) * 15;
        tz = a.z + ((a.z - o.z) / (d || 1)) * 15;
        want = v * 1.6;
      }
    }
    if (a.timer < 0) {
      a.timer = 4 + 6 * this.rnd();
      const t = this.rnd() * 6.28, r = Math.max(2, a.spec.length * 3);
      a.offset = [Math.cos(t) * r, Math.sin(t) * r];
    }
    const dx = tx - a.x, dz = tz - a.z;
    const dist = Math.hypot(dx, dz);
    a.speed += ((dist > 0.5 ? want : 0) - a.speed) * Math.min(1, dt * 2);
    if (dist > 0.2) a.heading = this.turn(a.heading, Math.atan2(dx, dz), dt * 2.5);
    const nx = a.x + Math.sin(a.heading) * a.speed * dt;
    const nz = a.z + Math.cos(a.heading) * a.speed * dt;
    if (this.isWater(nx, nz, 0.5)) {
      a.x = nx;
      a.z = nz;
    } else a.heading += 2.5 * dt;
  }

  private steer(a: Animal, tx: number, tz: number, want: number, walk: number, dt: number) {
    const dx = tx - a.x, dz = tz - a.z;
    const dist = Math.hypot(dx, dz);
    const target = dist > 0.4 ? Math.min(want, dist * 1.5) : 0;
    a.speed += (target - a.speed) * Math.min(1, dt * 3);
    if (dist > 0.2 && a.speed > 0.05) a.heading = this.turn(a.heading, Math.atan2(dx, dz), dt * 3);
    const nx = a.x + Math.sin(a.heading) * a.speed * dt;
    const nz = a.z + Math.cos(a.heading) * a.speed * dt;
    if (this.isLand(nx, nz, 2) && !this.blocked(nx, nz, 0.3)) {
      a.x = nx;
      a.z = nz;
    } else a.heading += 2 * dt;
    void walk;
  }

  private turn(from: number, to: number, k: number) {
    const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return from + diff * Math.min(1, k);
  }

  private respawn(a: Animal) {
    // A replacement joins the herd from beyond the edge of view.
    const p = this.landPoint(PATCH_HALF * 0.6, PATCH_HALF * 0.9);
    if (p) {
      a.x = p[0];
      a.z = p[1];
      a.herd.x = p[0];
      a.herd.z = p[1];
      a.herd.tx = p[0];
      a.herd.tz = p[1];
    }
    a.state = 'walk';
    a.timer = 5;
  }

  /** Place the body and animate the skeleton for the current behaviour. */
  private pose(a: Animal, dt: number, viewer: { x: number; z: number }) {
    const b = a.body;
    const spec = a.spec;
    const ground = this.site.height(a.x, a.z);
    const far = Math.hypot(a.x - viewer.x, a.z - viewer.z) > this.o.drawDistance;
    if (far !== !a.visible) {
      a.visible = !far;
      a.root.setEnabled(a.visible);
    }
    a.move?.(a.x, ground + (b.hipHeight + b.girth * 0.5) * a.root.scaling.y, a.z);
    if (!a.visible) return;
    if (spec.plan === 'biped') return this.posePerson(a, dt, ground);
    if (spec.plan === 'swimmer') return this.poseSwimmer(a, dt);
    const flyer = spec.plan === 'flyer';
    a.root.position.set(a.x, ground + a.altitude, a.z);
    a.root.rotation.y = flyer ? Math.atan2(-Math.sin(a.heading + a.phase * 6.28), Math.cos(a.heading + a.phase * 6.28)) : a.heading;
    // Body follows the slope along its length.
    const L = b.torsoLen * a.root.scaling.z;
    const fwd = this.site.height(a.x + Math.sin(a.heading) * L * 0.5, a.z + Math.cos(a.heading) * L * 0.5);
    const back = this.site.height(a.x - Math.sin(a.heading) * L * 0.5, a.z - Math.cos(a.heading) * L * 0.5);
    a.root.rotation.x = flyer ? 0 : -Math.atan2(fwd - back, L) * 0.8;
    const t = performance.now() / 1000;

    if (flyer) {
      a.phase += dt * (5 / Math.sqrt(spec.length + 0.5)) / (Math.PI * 2);
      const glide = Math.sin(t * 0.3 + a.offset[0]) > 0.3;
      const flap = glide ? 0.12 : Math.sin(a.phase * Math.PI * 2);
      for (const w of b.wings) {
        w.inner.rotation.z = w.side * -flap * 0.55;
        w.outer.rotation.z = w.side * -Math.sin(a.phase * Math.PI * 2 - 0.8) * (glide ? 0.05 : 0.45);
      }
      a.root.rotation.z = Math.sin(t * 0.25 + a.offset[1]) * 0.25;
      b.pelvis.position.y = b.girth * 0.3 + Math.sin(a.phase * Math.PI * 2 + 1) * b.girth * 0.08;
      b.tail.forEach((s, i) => (s.rotation.y = Math.sin(t * 2 + i) * 0.08));
      return;
    }
    const sp = this.speeds(a);
    const running = a.speed > sp.walk * 1.4;
    // Stride length grows with hip height and with speed.
    const stride = Math.max(0.2, b.hipHeight * (running ? 2.4 : 1.3));
    a.phase = (a.phase + (a.speed * dt) / stride) % 1;
    const moving = a.speed > 0.05;
    const swing = Math.min(running ? 0.75 : 0.45, a.speed / (sp.walk + 0.01) * 0.35);
    b.legs.forEach((leg, i) => {
      // Running quadrupeds switch to a gallop: front pair and hind pair each move together.
      const off = running && b.legs.length === 4 ? [0, 0.1, 0.5, 0.6][i] : leg.offset;
      const ph = (a.phase + off) * Math.PI * 2;
      const lift = Math.max(0, Math.sin(ph + Math.PI / 2));
      leg.hip.rotation.x = moving ? Math.sin(ph) * swing : 0;
      const sprawl = spec.plan === 'crawler' || spec.plan === 'hexapod';
      if (sprawl) {
        leg.hip.rotation.z = leg.side * (0.8 + (moving ? 0.25 * lift : 0));
        leg.knee.rotation.x = 0;
      } else leg.knee.rotation.x = moving ? lift * swing * 1.6 : 0;
    });
    // Rest: fold the legs and settle the body down.
    const resting = a.state === 'rest' || a.state === 'down';
    const sink = resting ? b.hipHeight * 0.7 : 0;
    const bob = moving ? Math.abs(Math.sin(a.phase * Math.PI * 2)) * b.hipHeight * (running ? 0.07 : 0.03) : Math.sin(t * 1.4 + a.offset[0]) * b.girth * 0.01;
    const baseY = b.hipHeight + b.girth * (spec.plan === 'crawler' ? 0.1 : 0.3);
    b.pelvis.position.y += (baseY - sink + bob - b.pelvis.position.y) * Math.min(1, dt * 6);
    if (resting) for (const leg of b.legs) {
      leg.hip.rotation.x = -0.9;
      leg.knee.rotation.x = 1.9;
    }
    b.pelvis.rotation.z = a.state === 'down' ? 1.3 : 0;
    b.pelvis.rotation.x = b.pitch;
    // Head and neck: down to the ground to graze or feed, up when alert, level when travelling.
    const big = spec.mass > 3000 && spec.diet === 'grazer';
    // Total bend along the neck, shared between its segments, so the head reaches the ground to graze.
    const total = a.state === 'graze' || a.state === 'feed' ? (big ? 1.55 : 1.0) : a.state === 'alert' ? -0.3 : running ? 0.25 : 0.05;
    const bend = total / Math.max(1, b.neck.length);
    b.neck.forEach((s, i) => {
      const target = bend + (a.state === 'graze' ? Math.sin(t * 0.7 + i) * 0.03 : 0);
      s.rotation.x += (target - s.rotation.x) * Math.min(1, dt * 3);
      s.rotation.y = a.state === 'alert' ? 0 : Math.sin(t * 0.5 + a.offset[1] + i * 0.4) * 0.06;
    });
    if (b.jaw) b.jaw.rotation.x = a.state === 'graze' || a.state === 'feed' ? Math.max(0, Math.sin(t * 6)) * 0.25 : 0;
    b.tail.forEach((s, i) => {
      s.rotation.y = Math.sin(t * (running ? 4 : 1.5) + i * 0.7 + a.offset[0]) * (running ? 0.12 : 0.2);
      s.rotation.x = running ? 0.05 : -0.08;
    });
  }

  private posePerson(a: Animal, dt: number, ground: number) {
    const b = a.body;
    a.root.position.set(a.x, ground, a.z);
    a.root.rotation.y = a.heading;
    a.root.rotation.x = 0;
    const t = performance.now() / 1000;
    const stride = b.hipHeight * 1.4;
    a.phase = (a.phase + (a.speed * dt) / stride) % 1;
    const moving = a.speed > 0.08;
    const ph = a.phase * Math.PI * 2;
    const swing = moving ? Math.min(0.55, 0.25 + a.speed * 0.2) : 0;
    const sitting = a.state === 'rest';
    const working = a.state === 'work';
    b.legs.forEach((leg) => {
      const p = ph + (leg.side < 0 ? 0 : Math.PI);
      if (sitting) {
        leg.hip.rotation.x = -1.45;
        leg.knee.rotation.x = 1.5;
      } else if (working) {
        leg.hip.rotation.x = -0.9;
        leg.knee.rotation.x = 1.6;
      } else {
        leg.hip.rotation.x = Math.sin(p) * swing;
        leg.knee.rotation.x = moving ? Math.max(0, Math.sin(p + Math.PI / 2)) * swing * 1.5 : 0;
      }
    });
    const crouch = sitting ? b.hipHeight * 0.68 : working ? b.hipHeight * 0.42 : 0;
    const bob = moving ? Math.abs(Math.sin(ph)) * b.hipHeight * 0.04 : Math.sin(t * 1.3 + a.offset[0]) * 0.004;
    b.pelvis.position.y += (b.hipHeight - crouch + bob - b.pelvis.position.y) * Math.min(1, dt * 6);
    b.arms.forEach((arm) => {
      const p = ph + (arm.side < 0 ? Math.PI : 0);
      if (a.state === 'wave' && arm.side === -1) {
        arm.shoulder.rotation.z = -2.6;
        arm.elbow.rotation.z = -0.4 + Math.sin(t * 7) * 0.45;
        arm.shoulder.rotation.x = 0;
      } else if (working) {
        // Hands busy in front: shaping a tool, tending a fire or a crop.
        arm.shoulder.rotation.x = -0.9 + Math.sin(t * 3 + arm.side) * 0.25;
        arm.elbow.rotation.x = -0.8;
        arm.shoulder.rotation.z = arm.side * 0.15;
        arm.elbow.rotation.z = 0;
      } else {
        arm.shoulder.rotation.x = moving ? Math.sin(p) * swing * 0.8 : 0;
        arm.elbow.rotation.x = moving ? -0.3 : -0.1;
        arm.shoulder.rotation.z = arm.side * 0.08;
        arm.elbow.rotation.z = 0;
      }
    });
    if (b.neck[0]) b.neck[0].rotation.x = working ? 0.5 : a.state === 'alert' ? -0.1 : 0;
    b.head.rotation.y = a.state === 'alert' || a.state === 'wave' ? 0 : Math.sin(t * 0.4 + a.offset[1]) * 0.3;
  }

  private poseSwimmer(a: Animal, dt: number) {
    const b = a.body;
    const level = this.site.liquidLevel ?? 0;
    const t = performance.now() / 1000;
    // Large swimmers rise to breathe now and then, so their backs break the surface.
    const big = a.spec.length > 1.5;
    const surfacing = big ? Math.max(0, Math.sin(t * 0.25 + a.offset[0] * 3)) ** 8 : 0;
    const floor = this.site.height(a.x, a.z) + b.girth;
    const y = Math.max(floor, level + a.altitude * (1 - surfacing) + surfacing * b.girth * 0.2);
    a.root.position.set(a.x, y, a.z);
    a.root.rotation.y = a.heading;
    a.root.rotation.x = -surfacing * 0.15;
    a.phase = (a.phase + dt * (1 + a.speed) / Math.max(0.3, a.spec.length)) % 1;
    b.tail.forEach((s, i) => (s.rotation.y = Math.sin(a.phase * Math.PI * 2 - i * 0.8) * (0.25 + i * 0.12)));
    b.pelvis.rotation.y = Math.sin(a.phase * Math.PI * 2 + 1) * 0.06;
  }

  /** The closest animal within `range` metres of a point. */
  nearest(x: number, z: number, range: number): { spec: CreatureSpec; distance: number; node: TransformNode; meshes: AbstractMesh[] } | null {
    let best: { spec: CreatureSpec; distance: number; node: TransformNode; meshes: AbstractMesh[] } | null = null;
    for (const a of this.animals) {
      if (a.state === 'down') continue;
      const d = Math.hypot(a.x - x, a.z - z) - a.spec.length / 2;
      if (d < range && (!best || d < best.distance)) best = { spec: a.spec, distance: Math.max(0, d), node: a.root, meshes: a.body.meshes };
    }
    return best;
  }

  /** Behaviour of each animal (tests and the field guide). */
  states() {
    return this.animals.map((a) => ({ species: a.spec.id, plan: a.spec.plan, mass: a.spec.mass, state: a.state, x: a.x, z: a.z, speed: a.speed }));
  }

  get count() {
    return this.animals.length;
  }

  dispose() {
    for (const n of this.nodes) n.dispose(false, false);
    for (const k of this.kits) k.dispose();
  }
}
