import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import '@babylonjs/core/Cameras/Inputs/arcRotateCameraPointersInput';
import '@babylonjs/core/Cameras/Inputs/arcRotateCameraMouseWheelInput';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateLines, CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { Scene } from '@babylonjs/core/scene';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { PlanetarySystem, Planet } from '@genesis/planetary';
import { PlanetSurface } from '@genesis/procedural';

/**
 * Orrery view of one planetary system. Orbits follow Kepler's equation in real time
 * (scaled by `speed` years per second). Distances are drawn on a logarithmic scale and
 * planet sizes are exaggerated so that everything is visible; both are labelled in the UI.
 */
export interface SystemInputs {
  speed: number;
  selected: number | null;
}

export class SystemRenderer {
  readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly planetMeshes: Mesh[] = [];
  private yearsElapsed = 0;
  onPick: (index: number | null) => void = () => {};

  constructor(engine: AbstractEngine, private readonly system: PlanetarySystem, private readonly inputs: () => SystemInputs) {
    this.scene = new Scene(engine);
    this.scene.clearColor = new Color4(0.008, 0.01, 0.022, 1);
    this.camera = new ArcRotateCamera('cam', -Math.PI / 2.4, Math.PI / 3, 140, Vector3.Zero(), this.scene);
    this.camera.attachControl(engine.getRenderingCanvas()!, true);
    this.camera.lowerRadiusLimit = 12;
    this.camera.upperRadiusLimit = 400;
    this.camera.wheelDeltaPercentage = 0.01;
    this.camera.minZ = 0.1;

    const star = system.star;
    const starColor = blackbodyColor(star.teff);
    const light = new PointLight('star-light', Vector3.Zero(), this.scene);
    light.diffuse = starColor;
    light.intensity = 1.4;
    const ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), this.scene);
    ambient.intensity = 0.08;

    const starMesh = CreateSphere('star', { diameter: 2 * (3 + Math.log10(1 + star.radiusSun * 3) * 3), segments: 32 }, this.scene);
    const sm = new StandardMaterial('star-mat', this.scene);
    sm.emissiveColor = starColor;
    sm.disableLighting = true;
    starMesh.material = sm;
    const halo = CreateDisc('halo', { radius: 14, tessellation: 48 }, this.scene);
    halo.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const hm = new StandardMaterial('halo-mat', this.scene);
    const ht = new DynamicTexture('halo-tex', { width: 128, height: 128 }, this.scene, false);
    const hctx = ht.getContext() as CanvasRenderingContext2D;
    const grad = hctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, `rgba(${Math.round(starColor.r * 255)},${Math.round(starColor.g * 255)},${Math.round(starColor.b * 255)},0.55)`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 128, 128);
    ht.update();
    ht.hasAlpha = true;
    hm.diffuseTexture = ht;
    hm.emissiveColor = Color3.White();
    hm.disableLighting = true;
    hm.useAlphaFromDiffuseTexture = true;
    halo.material = hm;

    // Habitable zone annulus and (if young) the protoplanetary disk.
    const hz = system.habitableZone;
    this.annulus('hz', this.r(hz.inner), this.r(hz.outer), new Color3(0.25, 0.8, 0.45), 0.12);
    if (system.disk.present) this.annulus('disk', this.r(system.disk.innerAU), this.r(system.disk.outerAU), new Color3(0.75, 0.55, 0.35), 0.22);
    for (const b of system.belts) {
      const pts: Vector3[] = [];
      const rng = mulberry(b.innerAU * 1e6);
      for (let i = 0; i < 400; i++) {
        const a = b.innerAU * Math.pow(b.outerAU / b.innerAU || 1.05, rng()) * (1 + 0.04 * (rng() - 0.5));
        const th = rng() * Math.PI * 2;
        const rr = this.r(a);
        pts.push(new Vector3(rr * Math.cos(th), (rng() - 0.5) * 0.6, rr * Math.sin(th)));
      }
      const belt = CreateLineSystem(`belt-${b.innerAU}`, { lines: pts.map((q) => [q, q.add(new Vector3(0.18, 0, 0.18))]) }, this.scene);
      belt.color = b.icy ? new Color3(0.6, 0.75, 0.9) : new Color3(0.6, 0.55, 0.5);
      belt.isPickable = false;
    }

    system.planets.forEach((p, i) => {
      const orbit: Vector3[] = [];
      for (let k = 0; k <= 180; k++) orbit.push(this.positionAt(p, (k / 180) * 2 * Math.PI, true));
      const line = CreateLines(`orbit-${i}`, { points: orbit }, this.scene);
      line.color = p.inHabitableZone ? new Color3(0.4, 0.9, 0.55) : new Color3(0.35, 0.42, 0.6);
      line.alpha = 0.6;
      const size = 0.6 + 0.9 * Math.log10(1 + p.radiusEarth);
      const mesh = CreateSphere(`planet-${i}`, { diameter: 2 * size, segments: 24 }, this.scene);
      const mat = new StandardMaterial(`planet-mat-${i}`, this.scene);
      mat.diffuseTexture = planetTexture(p, this.scene);
      mat.specularColor = new Color3(0.05, 0.05, 0.05);
      mesh.material = mat;
      mesh.metadata = { index: i };
      this.planetMeshes.push(mesh);
    });

    this.scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERTAP) return;
      this.onPick(this.pickPlanet(this.scene.pointerX, this.scene.pointerY));
    });

    let last = performance.now();
    this.scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      const inp = this.inputs();
      this.yearsElapsed += ((now - last) / 1000) * inp.speed;
      last = now;
      system.planets.forEach((p, i) => {
        const M = p.phase + (2 * Math.PI * this.yearsElapsed) / p.periodYears;
        this.planetMeshes[i].position.copyFrom(this.positionAt(p, M, false));
        this.planetMeshes[i].rotation.y += 0.01;
        this.planetMeshes[i].scaling.setAll(inp.selected === i ? 1.6 : 1);
      });
    });
  }

  /** Display radius for a distance in AU (logarithmic). */
  private r(aAU: number): number {
    const inner = Math.min(this.system.disk.innerAU, this.system.planets[0]?.aAU ?? 1) * 0.8;
    return 10 + 22 * Math.log10(aAU / inner);
  }

  /** Position for mean anomaly M (or eccentric anomaly when `isE`), solving Kepler's equation. */
  private positionAt(p: Planet, M: number, isE: boolean): Vector3 {
    const e = p.eccentricity;
    let E = M;
    if (!isE) for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const rAU = p.aAU * (1 - e * Math.cos(E));
    const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    const rr = this.r(rAU);
    const inc = (p.inclinationDeg * Math.PI) / 180;
    return new Vector3(rr * Math.cos(nu), rr * Math.sin(nu) * Math.sin(inc), rr * Math.sin(nu) * Math.cos(inc));
  }

  private annulus(name: string, r0: number, r1: number, color: Color3, alpha: number): Mesh {
    const disc = CreateDisc(name, { radius: r1, tessellation: 96 }, this.scene);
    disc.rotation.x = Math.PI / 2;
    const tex = new DynamicTexture(`${name}-tex`, { width: 256, height: 256 }, this.scene, false);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const g = ctx.createRadialGradient(128, 128, (128 * r0) / r1, 128, 128, 128);
    const c = `${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)}`;
    g.addColorStop(0, `rgba(${c},${alpha})`);
    g.addColorStop(1, `rgba(${c},${alpha * 0.4})`);
    ctx.clearRect(0, 0, 256, 256);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(128, 128, 128, 0, Math.PI * 2);
    ctx.arc(128, 128, (128 * r0) / r1, 0, Math.PI * 2, true);
    ctx.fill();
    tex.update();
    tex.hasAlpha = true;
    const m = new StandardMaterial(`${name}-mat`, this.scene);
    m.diffuseTexture = tex;
    m.useAlphaFromDiffuseTexture = true;
    m.emissiveColor = Color3.White();
    m.disableLighting = true;
    m.backFaceCulling = false;
    disc.material = m;
    disc.isPickable = false;
    return disc;
  }

  pickPlanet(x: number, y: number): number | null {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const scale = w / engine.getRenderingCanvasClientRect()!.width;
    const vp = this.camera.viewport.toGlobal(w, h);
    const tm = this.scene.getTransformMatrix();
    let best: number | null = null;
    let bestD = 22 * scale;
    this.planetMeshes.forEach((m, i) => {
      const p = Vector3.Project(m.position, Matrix.IdentityReadOnly, tm, vp);
      if (p.z < 0 || p.z > 1) return;
      const d = Math.hypot(p.x - x * scale, p.y - y * scale);
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** Screen position (CSS px) of planet i. Used by tests. */
  planetScreenPosition(i: number): [number, number] | null {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const scale = w / engine.getRenderingCanvasClientRect()!.width;
    const p = Vector3.Project(this.planetMeshes[i].position, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(w, h));
    return p.z < 0 || p.z > 1 ? null : [p.x / scale, p.y / scale];
  }

  render(): void {
    this.scene.render();
  }

  dispose(): void {
    this.scene.dispose();
  }
}

/** Equirectangular texture painted from the procedural surface model. */
function planetTexture(p: Planet, scene: Scene): DynamicTexture {
  const W = 256, H = 128;
  const tex = new DynamicTexture(`tex-${p.name}`, { width: W, height: H }, scene, false);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const img = ctx.createImageData(W, H);
  paintSurface(new PlanetSurface(p.surface), img.data, W, H);
  ctx.putImageData(img, 0, 0);
  tex.update();
  return tex;
}

export function paintSurface(s: PlanetSurface, data: Uint8ClampedArray, W: number, H: number): void {
  for (let j = 0; j < H; j++) {
    const lat = Math.PI / 2 - (j + 0.5) * (Math.PI / H);
    for (let i = 0; i < W; i++) {
      const lon = (i + 0.5) * ((2 * Math.PI) / W);
      const x = Math.cos(lat) * Math.cos(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.sin(lon);
      const c = s.color(x, y, z);
      const o = 4 * (j * W + i);
      data[o] = c[0] * 255;
      data[o + 1] = c[1] * 255;
      data[o + 2] = c[2] * 255;
      data[o + 3] = 255;
    }
  }
}

/** Approximate sRGB colour of a blackbody (Tanner Helland's fit to CIE data), normalised. */
export function blackbodyColor(T: number): Color3 {
  const t = T / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  const c = (v: number) => Math.max(0, Math.min(255, v)) / 255;
  return new Color3(c(r), c(g), c(b));
}

function mulberry(seed: number): () => number {
  let a = Math.floor(seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
