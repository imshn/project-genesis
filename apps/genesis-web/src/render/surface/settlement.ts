import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Scene } from '@babylonjs/core/scene';
import type { LandingSite } from '@genesis/adventure';

/** Steps on the rise of minds that change what a settlement looks like, in order. */
const STAGES = ['social-brains', 'upright', 'tool-makers', 'fire', 'symbols', 'farming', 'cities', 'radio'] as const;
export type SettlementStage = (typeof STAGES)[number];

export interface Camp {
  x: number;
  z: number;
  /** The hearth, once they have fire. */
  fire: { x: number; z: number } | null;
  /** How far people roam from the centre, m. */
  radius: number;
  population: number;
}

/** Size of the home range and number of people shown, per stage (FICTIONAL, for the view only). */
const LAYOUT: Record<SettlementStage, { radius: number; population: number }> = {
  'social-brains': { radius: 0, population: 0 },
  upright: { radius: 10, population: 6 },
  'tool-makers': { radius: 12, population: 8 },
  fire: { radius: 12, population: 10 },
  symbols: { radius: 16, population: 12 },
  farming: { radius: 24, population: 16 },
  cities: { radius: 40, population: 22 },
  radio: { radius: 46, population: 26 },
};

export interface SettlementOptions {
  addShadow(m: AbstractMesh): void;
  /** A static collider for a building or wall: centre and half extents, m. */
  addCollider(x: number, y: number, z: number, hx: number, hy: number, hz: number): void;
}

/**
 * Where the people live, built from how far their minds have come: shelters of branches for the
 * first upright walkers, stone-knapping spots, a hearth once they master fire, hide tents and painted
 * stones with language, round huts and fields with farming, mud-brick streets and a stepped temple
 * with cities, and a radio mast at the end. Each step copies what Earth's people built at the same
 * stage; the look is FICTIONAL.
 */
export class Settlement {
  readonly camp: Camp;
  readonly obstacles: { x: number; z: number; r: number }[] = [];
  private readonly meshes: Mesh[] = [];
  private flames: Mesh[] = [];
  private fireLight: PointLight | null = null;
  private beacon: Mesh | null = null;
  private seed: number;

  constructor(private readonly scene: Scene, private readonly site: LandingSite, readonly stage: SettlementStage, centre: { x: number; z: number }, private readonly o: SettlementOptions) {
    this.seed = Math.abs(Math.round(centre.x * 13 + centre.z * 7)) + 11;
    const level = STAGES.indexOf(stage);
    const lay = LAYOUT[stage];
    const fire = level >= STAGES.indexOf('fire') ? { x: centre.x + 1.5, z: centre.z + 1.5 } : null;
    this.camp = { x: centre.x, z: centre.z, fire, radius: lay.radius, population: lay.population };
    if (level < 1) return;
    const mat = (name: string, c: [number, number, number], rough = 0.9) => {
      const m = new PBRMaterial(`set-${name}`, scene);
      m.albedoColor = new Color3(...c);
      m.metallic = 0;
      m.roughness = rough;
      m.environmentIntensity = 0;
      return m;
    };
    const wood = mat('wood', [0.33, 0.23, 0.14]);
    const thatch = mat('thatch', [0.62, 0.5, 0.28]);
    const hide = mat('hide', [0.55, 0.42, 0.3]);
    const brick = mat('brick', [0.68, 0.55, 0.4]);
    const stone = mat('stone', [0.5, 0.48, 0.45]);
    const ochre = mat('ochre', [0.7, 0.25, 0.12]);
    const steel = mat('steel', [0.55, 0.57, 0.6], 0.4);
    const field = mat('field', [0.35, 0.45, 0.16]);
    const roof = mat('roof', [0.45, 0.2, 0.14]);
    // House fronts: plastered walls with doorways and windows (lit from inside once there is power).
    const facade = (name: string, wall: string, lit: boolean) => {
      const t = new DynamicTexture(`facade-${name}`, { width: 128, height: 128 }, scene, true);
      const ctx = t.getContext() as CanvasRenderingContext2D;
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`;
        ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 2);
      }
      ctx.fillStyle = lit ? '#ffd890' : '#2a1d14';
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < 3; col++) if (row < 2 || col !== 1) ctx.fillRect(14 + col * 40, 14 + row * 40, 18, 20);
      ctx.fillStyle = '#2a1d14';
      ctx.fillRect(54, 96, 20, 32);
      t.update();
      const m = mat(name, [1, 1, 1]);
      m.albedoTexture = t;
      if (lit) {
        m.emissiveTexture = t;
        m.emissiveColor = new Color3(0.35, 0.3, 0.2);
      }
      return m;
    };
    const mud = facade('mud', '#b08d64', false);
    const plaster = facade('plaster', '#cfc3ad', true);
    const tower = facade('tower', '#8c97a6', true);

    // Branch windbreaks: the first upright walkers' shelters.
    if (level <= STAGES.indexOf('fire'))
      for (let i = 0; i < 3; i++) {
        const p = this.spot(centre, 5, 9);
        const dome = CreateSphere('shelter', { diameter: 3.2, segments: 8, slice: 0.5 }, scene);
        dome.material = wood;
        this.place(dome, p.x, p.z, 0);
        dome.scaling.y = 0.7;
        this.obstacles.push({ x: p.x, z: p.z, r: 1.6 });
      }
    // Stone-knapping spots: flakes and cores.
    if (level >= STAGES.indexOf('tool-makers') && level < STAGES.indexOf('cities'))
      for (let i = 0; i < 2; i++) {
        const p = this.spot(centre, 3, 7);
        for (let k = 0; k < 6; k++) {
          const r = CreateSphere('flake', { diameter: 0.25 + this.rnd() * 0.25, segments: 4 }, scene);
          r.material = stone;
          this.place(r, p.x + (this.rnd() - 0.5) * 1.4, p.z + (this.rnd() - 0.5) * 1.4, 0.05);
        }
      }
    // The hearth.
    if (fire) {
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const r = CreateSphere('hearth-stone', { diameter: 0.35, segments: 4 }, scene);
        r.material = stone;
        this.place(r, fire.x + Math.cos(a) * 0.8, fire.z + Math.sin(a) * 0.8, 0.08);
      }
      const logs = CreateCylinder('logs', { height: 1.2, diameter: 0.16, tessellation: 6 }, scene);
      logs.material = wood;
      this.place(logs, fire.x, fire.z, 0.1);
      logs.rotation.z = Math.PI / 2;
      const flameMat = new StandardMaterial('flame', scene);
      flameMat.emissiveColor = new Color3(1, 0.55, 0.12);
      flameMat.disableLighting = true;
      flameMat.alpha = 0.85;
      for (let k = 0; k < 3; k++) {
        const f = CreateCylinder('flame', { height: 1, diameterTop: 0, diameterBottom: 0.5, tessellation: 8 }, scene);
        f.material = flameMat;
        this.place(f, fire.x + (k - 1) * 0.15, fire.z + (k % 2) * 0.1, 0.5);
        f.isPickable = false;
        this.flames.push(f);
      }
      const light = new PointLight('hearth-light', new Vector3(fire.x, this.site.height(fire.x, fire.z) + 1.5, fire.z), scene);
      light.diffuse = new Color3(1, 0.6, 0.25);
      light.range = 22;
      light.intensity = 1.2;
      this.fireLight = light;
    }
    // Hide tents and painted standing stones: language and symbols.
    if (level >= STAGES.indexOf('symbols') && level < STAGES.indexOf('farming'))
      for (let i = 0; i < 4; i++) {
        const p = this.spot(centre, 6, 12);
        const tent = CreateCylinder('tent', { height: 2.8, diameterTop: 0.1, diameterBottom: 3, tessellation: 9 }, scene);
        tent.material = hide;
        this.place(tent, p.x, p.z, 1.4);
        this.obstacles.push({ x: p.x, z: p.z, r: 1.5 });
        this.o.addCollider(p.x, this.site.height(p.x, p.z) + 1.4, p.z, 1.2, 1.4, 1.2);
      }
    if (level >= STAGES.indexOf('symbols') && level < STAGES.indexOf('radio'))
      for (let i = 0; i < 3; i++) {
        const p = this.spot(centre, 8, lay.radius * 0.8 + 4);
        const s = CreateBox('standing-stone', { width: 0.7, height: 2.4, depth: 0.35 }, scene);
        s.material = stone;
        this.place(s, p.x, p.z, 1.1);
        s.rotation.y = this.rnd() * 3;
        const band = CreateBox('ochre-band', { width: 0.72, height: 0.25, depth: 0.37 }, scene);
        band.material = ochre;
        this.place(band, p.x, p.z, 1.6);
        band.rotation.y = s.rotation.y;
        this.obstacles.push({ x: p.x, z: p.z, r: 0.6 });
      }
    // Farming: round huts and fields.
    if (level === STAGES.indexOf('farming')) {
      for (let i = 0; i < 7; i++) {
        const p = this.spot(centre, 7, 18);
        const wall = CreateCylinder('hut', { height: 2.2, diameter: 3.6, tessellation: 12 }, scene);
        wall.material = brick;
        this.place(wall, p.x, p.z, 1.1);
        const cap = CreateCylinder('hut-roof', { height: 1.8, diameterTop: 0, diameterBottom: 4.4, tessellation: 12 }, scene);
        cap.material = thatch;
        this.place(cap, p.x, p.z, 3.1);
        this.obstacles.push({ x: p.x, z: p.z, r: 2 });
        this.o.addCollider(p.x, this.site.height(p.x, p.z) + 1.1, p.z, 1.8, 1.1, 1.8);
      }
      for (let i = 0; i < 3; i++) this.fieldPlot(centre, 22, 34, field);
    }
    // Cities: streets of mud-brick houses, a stepped temple, a wall.
    if (level >= STAGES.indexOf('cities')) {
      const tall = level >= STAGES.indexOf('radio');
      for (let gx = -3; gx <= 3; gx++)
        for (let gz = -3; gz <= 3; gz++) {
          if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue; // the square
          if (gz === -2 && Math.abs(gx) <= 1) continue; // the temple
          if (this.rnd() < 0.2) continue;
          const x = centre.x + gx * 10 + (this.rnd() - 0.5) * 2;
          const z = centre.z + gz * 10 + (this.rnd() - 0.5) * 2;
          if (!this.flat(x, z, 4)) continue;
          const w = 5 + this.rnd() * 2.5, d = 5 + this.rnd() * 2.5;
          const h = tall ? 3.5 + this.rnd() ** 2 * 11 : 2.8 + this.rnd() * 2;
          const house = CreateBox('house', { width: w, height: h + 1, depth: d }, scene);
          house.material = tall ? (h > 8 ? tower : plaster) : mud;
          this.place(house, x, z, (h + 1) / 2 - 0.8);
          if (!tall) {
            const r = CreateBox('roof', { width: w + 0.4, height: 0.25, depth: d + 0.4 }, scene);
            r.material = roof;
            this.place(r, x, z, h - 0.6);
          }
          this.obstacles.push({ x, z, r: Math.max(w, d) / 2 + 0.5 });
          this.o.addCollider(x, this.site.height(x, z) + h / 2, z, w / 2, h / 2 + 0.5, d / 2);
        }
      // The stepped temple at the heart of the city.
      for (let k = 0; k < 3; k++) {
        const s = 12 - k * 3.5;
        const tier = CreateBox('temple', { width: s, height: 2.6, depth: s }, scene);
        tier.material = brick;
        this.place(tier, centre.x, centre.z - 18, 0.9 + k * 2.6);
      }
      this.obstacles.push({ x: centre.x, z: centre.z - 18, r: 7 });
      this.o.addCollider(centre.x, this.site.height(centre.x, centre.z - 18) + 3.9, centre.z - 18, 6, 3.9, 6);
      for (let i = 0; i < 4; i++) this.fieldPlot(centre, 42, 60, field);
    }
    // Radio: a lattice mast with a blinking warning light.
    if (level >= STAGES.indexOf('radio')) {
      const p = this.spot(centre, 36, 44);
      const H = 60;
      for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [0, 0.7]]) {
        const leg = CreateCylinder('mast', { height: H, diameter: 0.18, tessellation: 5 }, scene);
        leg.material = steel;
        this.place(leg, p.x + dx! * 0.5, p.z + dz! * 0.5, H / 2);
      }
      for (let k = 1; k < 12; k++) {
        const ring = CreateCylinder('mast-ring', { height: 0.1, diameter: 1.3, tessellation: 3 }, scene);
        ring.material = steel;
        this.place(ring, p.x, p.z, (k * H) / 12);
      }
      const lamp = new StandardMaterial('beacon', scene);
      lamp.emissiveColor = new Color3(1, 0.05, 0.02);
      lamp.disableLighting = true;
      const b = CreateSphere('beacon', { diameter: 0.7, segments: 6 }, scene);
      b.material = lamp;
      this.place(b, p.x, p.z, H + 0.4);
      this.beacon = b;
      this.obstacles.push({ x: p.x, z: p.z, r: 1.2 });
      this.o.addCollider(p.x, this.site.height(p.x, p.z) + H / 2, p.z, 0.8, H / 2, 0.8);
    }
  }

  private rnd() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    return (this.seed >>> 0) / 4294967296;
  }

  /** A random flat spot around the centre that is not already taken. */
  private spot(c: { x: number; z: number }, rMin: number, rMax: number) {
    let best = { x: c.x + rMin, z: c.z };
    for (let i = 0; i < 30; i++) {
      const a = this.rnd() * Math.PI * 2, r = rMin + this.rnd() * (rMax - rMin);
      const p = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
      const free = this.obstacles.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > o.r + 2.5);
      best = p;
      if (free && this.flat(p.x, p.z, 2)) return p;
    }
    return best;
  }

  private flat(x: number, z: number, r: number) {
    const y = this.site.height(x, z);
    if (this.site.liquidLevel != null && y < this.site.liquidLevel + 0.4) return false;
    return Math.abs(this.site.height(x + r, z) - y) + Math.abs(this.site.height(x, z + r) - y) + Math.abs(this.site.height(x - r, z) - y) < r * 0.9;
  }

  private fieldPlot(c: { x: number; z: number }, rMin: number, rMax: number, mat: PBRMaterial) {
    const p = this.spot(c, rMin, rMax);
    const f = CreateGround('field', { width: 12, height: 8, subdivisions: 6 }, this.scene);
    f.material = mat;
    // Drape the field over the ground.
    const pos = f.getVerticesData('position')!;
    const rot = this.rnd() * Math.PI;
    for (let i = 0; i < pos.length; i += 3) {
      const lx = pos[i]!, lz = pos[i + 2]!;
      const wx = p.x + lx * Math.cos(rot) - lz * Math.sin(rot);
      const wz = p.z + lx * Math.sin(rot) + lz * Math.cos(rot);
      pos[i + 1] = this.site.height(wx, wz) + 0.06 - this.site.height(p.x, p.z);
    }
    f.updateVerticesData('position', pos);
    f.position.set(p.x, this.site.height(p.x, p.z), p.z);
    f.rotation.y = -rot;
    f.receiveShadows = true;
    this.meshes.push(f);
    // Crop rows.
    for (let k = -3; k <= 3; k++) {
      const row = CreateBox('crop-row', { width: 11, height: 0.18, depth: 0.3 }, this.scene);
      row.material = mat;
      const ox = -Math.sin(rot) * k, oz = Math.cos(rot) * k;
      this.place(row, p.x + ox, p.z + oz, 0.08);
      row.rotation.y = -rot;
    }
  }

  private place(m: Mesh, x: number, z: number, lift: number) {
    m.position.set(x, this.site.height(x, z) + lift, z);
    m.receiveShadows = true;
    m.isPickable = false;
    this.o.addShadow(m);
    this.meshes.push(m);
  }

  update() {
    const t = performance.now() / 1000;
    this.flames.forEach((f, i) => {
      const k = 0.75 + 0.35 * Math.sin(t * (9 + i * 3) + i) * Math.sin(t * 4.3 + i * 2);
      f.scaling.set(1 - 0.1 * k, k * (1.1 - i * 0.15), 1 - 0.1 * k);
    });
    if (this.fireLight) this.fireLight.intensity = 1.1 + 0.35 * Math.sin(t * 11) * Math.sin(t * 6.7);
    if (this.beacon) this.beacon.isVisible = Math.sin(t * 3.2) > 0;
  }

  dispose() {
    for (const m of this.meshes) m.dispose(false, true);
    this.fireLight?.dispose();
  }
}

/** The settlement stage for the furthest step the people have reached, if they build anything. */
export function settlementStage(mind: string | null | undefined): SettlementStage | null {
  return mind && (STAGES as readonly string[]).includes(mind) && mind !== 'social-brains' ? (mind as SettlementStage) : null;
}
