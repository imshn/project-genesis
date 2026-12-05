import RAPIER from '@dimforge/rapier3d-compat';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Scene } from '@babylonjs/core/scene';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { JUMP_SPEED, PATCH_HALF, type LandingSite, type SampleSite } from '@genesis/adventure';
import { blackbodyColor } from './SystemRenderer.ts';

const GRID = 128;
const EYE = 1.6;
const PICK_RANGE = 3.5;

let rapierReady: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

/**
 * First-person surface exploration. Terrain is a heightfield sampled from the landing site's
 * height function; Rapier resolves collisions with a kinematic character controller, and gravity
 * is the planet's computed surface gravity, so jumps and falls follow real ballistics.
 */
export class SurfaceRenderer {
  readonly scene: Scene;
  private readonly camera: UniversalCamera;
  private readonly world: RAPIER.World;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly sampleMeshes = new Map<string, Mesh>();
  private readonly keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private vy = 0;
  private grounded = false;
  private airTime = 0;
  maxJumpHeight = 0;
  private jumpStartY: number | null = null;
  nearest: SampleSite | null = null;
  onNearest: (s: SampleSite | null) => void = () => {};
  onInteract: () => void = () => {};
  onScan: () => void = () => {};
  private readonly cleanup: (() => void)[] = [];

  constructor(engine: AbstractEngine, private readonly site: LandingSite, collected: ReadonlySet<string>) {
    const scene = (this.scene = new Scene(engine));
    const [sr, sg, sb] = site.skyColor;
    scene.clearColor = new Color4(sr, sg, sb, 1);
    if (site.planet.atmosphere) {
      scene.fogMode = Scene.FOGMODE_EXP2;
      scene.fogDensity = 0.0045;
      scene.fogColor = new Color3(sr, sg, sb);
    }
    this.camera = new UniversalCamera('eye', new Vector3(0, EYE, 0), scene);
    this.camera.inputs.clear();
    this.camera.minZ = 0.05;
    this.camera.maxZ = 4000;
    this.camera.fov = 1.1;

    // Light from the star, coloured by its effective temperature.
    const starColor = blackbodyColor(site.star.teff);
    const [dx, dy, dz] = site.sunDirection;
    const sun = new DirectionalLight('sun', new Vector3(-dx, -dy, -dz), scene);
    sun.diffuse = starColor;
    sun.intensity = Math.max(0.35, Math.min(1.6, Math.sqrt(site.planet.insolation) * 1.2));
    const amb = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
    amb.diffuse = new Color3(sr, sg, sb);
    amb.groundColor = new Color3(0.05, 0.05, 0.06);
    amb.intensity = site.planet.atmosphere ? 0.55 : 0.12;

    // Star disc at its true angular size (floored at 0.3° so dim distant stars stay visible).
    const ang = (Math.max(0.3, site.starAngularDiameterDeg) * Math.PI) / 180;
    const dist = 2500;
    const disc = CreateDisc('star', { radius: Math.tan(ang / 2) * dist, tessellation: 48 }, scene);
    disc.position = new Vector3(dx * dist, dy * dist, dz * dist);
    disc.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const dm = new StandardMaterial('star-mat', scene);
    dm.emissiveColor = starColor;
    dm.disableLighting = true;
    dm.fogEnabled = false;
    disc.material = dm;
    disc.infiniteDistance = true;

    // Terrain mesh + heightfield (row index runs along z, column along x; column-major heights).
    const n = GRID;
    const size = PATCH_HALF * 2;
    const heights = new Float32Array((n + 1) * (n + 1));
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const up = site.direction;
    const base = site.surface.color(up[0], up[1], up[2]);
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        const x = (j / n - 0.5) * size;
        const z = (i / n - 0.5) * size;
        const h = site.height(x, z);
        heights[i + j * (n + 1)] = h;
        positions.push(x, h, z);
        const slope = Math.abs(site.height(x + 2, z) - h) + Math.abs(site.height(x, z + 2) - h);
        const shade = 0.82 + 0.18 * Math.sin(x * 0.37 + z * 0.23) * Math.cos(z * 0.11);
        const rock = Math.min(1, slope / 3);
        colors.push(
          (base[0] * (1 - rock) + 0.36 * rock) * shade,
          (base[1] * (1 - rock) + 0.34 * rock) * shade,
          (base[2] * (1 - rock) + 0.32 * rock) * shade,
          1,
        );
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = i * (n + 1) + j;
        const b = a + 1;
        const c = a + (n + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.colors = colors;
    const terrain = new Mesh('terrain', scene);
    vd.applyToMesh(terrain);
    const tm = new StandardMaterial('terrain-mat', scene);
    tm.specularColor = new Color3(0.04, 0.04, 0.04);
    terrain.material = tm;

    if (site.liquidLevel != null && site.liquid) {
      const water = CreateGround('liquid', { width: size, height: size }, scene);
      water.position.y = site.liquidLevel;
      const wm = new StandardMaterial('liquid-mat', scene);
      if (site.liquid === 'lava') {
        wm.emissiveColor = new Color3(1, 0.35, 0.05);
        wm.disableLighting = true;
      } else {
        wm.diffuseColor = new Color3(0.08, 0.25, 0.4);
        wm.specularColor = new Color3(0.6, 0.6, 0.6);
        wm.alpha = 0.85;
      }
      water.material = wm;
    }

    // Physics world.
    const g = site.gravity;
    this.world = new RAPIER.World({ x: 0, y: -g, z: 0 });
    this.world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, heights, { x: size, y: 1, z: size }));
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, site.height(0, 0) + 1.2, 0));
    this.collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3), this.body);
    this.controller = this.world.createCharacterController(0.02);
    this.controller.enableAutostep(0.5, 0.2, true);
    this.controller.enableSnapToGround(0.5);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((60 * Math.PI) / 180);

    // Sample markers.
    for (const s of site.samples) {
      if (collected.has(s.id)) continue;
      const y = site.height(s.x, s.z);
      const rock = CreatePolyhedron(`sample-${s.id}`, { type: s.kind === 'ice' ? 2 : 1, size: 0.35 }, scene);
      rock.position = new Vector3(s.x, y + 0.3, s.z);
      rock.rotation = new Vector3(s.x, s.z, 0.3);
      const rm = new StandardMaterial(`sample-mat-${s.id}`, scene);
      rm.diffuseColor = s.kind === 'ice' ? new Color3(0.8, 0.9, 1) : s.kind === 'regolith' ? new Color3(0.55, 0.5, 0.45) : new Color3(0.4, 0.36, 0.33);
      rm.emissiveColor = new Color3(0.12, 0.18, 0.24);
      rock.material = rm;
      const ring = CreateTorus(`ring-${s.id}`, { diameter: 1.6, thickness: 0.05, tessellation: 32 }, scene);
      ring.parent = rock;
      ring.position.y = -0.25;
      const ringMat = new StandardMaterial(`ring-mat-${s.id}`, scene);
      ringMat.emissiveColor = new Color3(0.45, 0.8, 1);
      ringMat.disableLighting = true;
      ring.material = ringMat;
      this.sampleMeshes.set(s.id, rock);
    }

    this.bindInput(engine.getRenderingCanvas()!);
    let last = performance.now();
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt, now / 1000);
    });
  }

  private bindInput(canvas: HTMLCanvasElement) {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'KeyE') this.onInteract();
      if (e.code === 'KeyQ') this.onScan();
      if (e.code === 'Space') e.preventDefault();
    };
    const upk = (e: KeyboardEvent) => this.keys.delete(e.code);
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      this.yaw += e.movementX * 0.0022;
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + e.movementY * 0.0022));
    };
    const click = () => {
      if (document.pointerLockElement !== canvas) void canvas.requestPointerLock?.()?.catch?.(() => {});
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', upk);
    window.addEventListener('mousemove', move);
    canvas.addEventListener('click', click);
    this.cleanup.push(() => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', upk);
      window.removeEventListener('mousemove', move);
      canvas.removeEventListener('click', click);
    });
  }

  private update(dt: number, t: number) {
    const k = this.keys;
    // Arrow keys turn (for players without a mouse, and for tests).
    if (k.has('ArrowLeft')) this.yaw -= 1.8 * dt;
    if (k.has('ArrowRight')) this.yaw += 1.8 * dt;
    if (k.has('ArrowUp')) this.pitch = Math.max(-1.4, this.pitch - 1.2 * dt);
    if (k.has('ArrowDown')) this.pitch = Math.min(1.4, this.pitch + 1.2 * dt);
    const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 8 : 3.5;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let mx = (fwd * sin + side * cos) * speed * dt;
    let mz = (fwd * cos - side * sin) * speed * dt;
    if (fwd && side) {
      mx *= Math.SQRT1_2;
      mz *= Math.SQRT1_2;
    }
    const g = this.site.gravity;
    if (this.grounded && k.has('Space')) {
      this.vy = JUMP_SPEED;
      this.grounded = false;
      this.jumpStartY = this.body.translation().y;
    }
    this.vy -= g * dt;
    const desired = { x: mx, y: this.vy * dt, z: mz };
    this.controller.computeColliderMovement(this.collider, desired);
    const m = this.controller.computedMovement();
    const p = this.body.translation();
    const lim = PATCH_HALF - 2;
    const next = { x: Math.max(-lim, Math.min(lim, p.x + m.x)), y: p.y + m.y, z: Math.max(-lim, Math.min(lim, p.z + m.z)) };
    this.body.setNextKinematicTranslation(next);
    this.world.step();
    const wasGrounded = this.grounded;
    this.grounded = this.controller.computedGrounded();
    if (this.grounded && this.vy < 0) this.vy = 0;
    if (!this.grounded) this.airTime += dt;
    if (this.jumpStartY != null) {
      this.maxJumpHeight = Math.max(this.maxJumpHeight, next.y - this.jumpStartY);
      if (this.grounded && !wasGrounded) this.jumpStartY = null;
    }
    // Ground safety net (should never trigger with the heightfield present).
    const ground = this.site.height(next.x, next.z);
    if (next.y < ground - 2) this.body.setTranslation({ x: next.x, y: ground + 1.2, z: next.z }, true);
    this.camera.position.set(next.x, next.y + EYE - 0.9, next.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);

    let best: SampleSite | null = null;
    let bestD = PICK_RANGE;
    for (const s of this.site.samples) {
      const mesh = this.sampleMeshes.get(s.id);
      if (!mesh) continue;
      mesh.rotation.y = t * 0.6;
      const d = Math.hypot(s.x - next.x, s.z - next.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    if (best !== this.nearest) {
      this.nearest = best;
      this.onNearest(best);
    }
  }

  remove(id: string) {
    const m = this.sampleMeshes.get(id);
    if (m) {
      m.dispose(false, true);
      this.sampleMeshes.delete(id);
    }
    if (this.nearest?.id === id) {
      this.nearest = null;
      this.onNearest(null);
    }
  }

  /** Test/automation hook: position and state of the explorer. */
  telemetry() {
    const p = this.body.translation();
    return { x: p.x, y: p.y, z: p.z, grounded: this.grounded, maxJumpHeight: this.maxJumpHeight, yaw: this.yaw };
  }

  press(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  dispose() {
    for (const c of this.cleanup) c();
    this.world.free();
    this.scene.dispose();
  }
}
