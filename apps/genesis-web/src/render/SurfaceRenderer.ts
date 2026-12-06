import RAPIER from '@dimforge/rapier3d-compat';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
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
import { buildRover, ROVER, type RoverModel } from './rover.ts';

const GRID = 128;
/** Collider: a capsule 1.9 m tall and 1.5 m wide; its centre sits this far above the ground. */
const HALF_HEIGHT = 0.95;
const PICK_RANGE = 4;
const DRIVE_SPEED = 4;
const BOOST_SPEED = 8;
const TURN_RATE = 1.4;

export type CameraMode = 'chase' | 'mast';

let rapierReady: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

/**
 * Third-person rover exploration. Terrain is a heightfield sampled from the landing site's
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
  private readonly rover: RoverModel;
  private readonly tilt = Quaternion.Identity();
  /** Rover heading (radians, 0 = +z). */
  private yaw = 0;
  /** Camera orbit around the rover, relative to its heading. */
  private camYaw = 0;
  private camPitch = 0.32;
  private camDist = 7.5;
  mode: CameraMode = 'chase';
  private readonly camPos = new Vector3(0, 0, 0);
  private camInit = false;
  speed = 0;
  private vy = 0;
  private grounded = false;
  private airTime = 0;
  maxJumpHeight = 0;
  private jumpStartY: number | null = null;
  nearest: SampleSite | null = null;
  onNearest: (s: SampleSite | null) => void = () => {};
  onInteract: () => void = () => {};
  onScan: () => void = () => {};
  onMode: (m: CameraMode) => void = () => {};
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
    this.camera = new UniversalCamera('eye', new Vector3(0, 3, -7), scene);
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
    this.collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT - 0.75, 0.75), this.body);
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

    this.rover = buildRover(scene);
    this.rover.root.rotationQuaternion = Quaternion.Identity();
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
      if (e.code === 'KeyV') {
        this.mode = this.mode === 'chase' ? 'mast' : 'chase';
        this.onMode(this.mode);
      }
      if (e.code === 'KeyC') {
        this.camYaw = 0;
        this.camPitch = 0.32;
      }
      if (e.code === 'Space') e.preventDefault();
    };
    const upk = (e: KeyboardEvent) => this.keys.delete(e.code);
    const move = (e: PointerEvent) => {
      // Drag with any mouse button to orbit the camera.
      if (!e.buttons || e.target !== canvas) return;
      this.camYaw += e.movementX * 0.0025;
      this.camPitch = Math.max(this.mode === 'mast' ? -0.9 : 0.02, Math.min(1.3, this.camPitch + e.movementY * 0.0025));
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.camDist = Math.max(3.5, Math.min(25, this.camDist * Math.exp(e.deltaY * 0.001)));
    };
    const click = () => canvas.focus();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', upk);
    window.addEventListener('pointermove', move);
    canvas.addEventListener('click', click);
    canvas.addEventListener('wheel', wheel, { passive: false });
    this.cleanup.push(() => {
      canvas.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', upk);
      window.removeEventListener('pointermove', move);
      canvas.removeEventListener('click', click);
    });
  }

  private update(dt: number, t: number) {
    const k = this.keys;
    // Tank steering: W/S throttle, A/D (or arrows) turn; the wheels on each side spin at their own speed.
    const throttle = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const steer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const top = k.has('ShiftLeft') || k.has('ShiftRight') ? BOOST_SPEED : DRIVE_SPEED;
    // Ease towards the commanded speed (about 0.3 s), so the rover rolls rather than teleports.
    this.speed += (throttle * top - this.speed) * Math.min(1, dt * 3.5);
    if (Math.abs(this.speed) < 0.01 && !throttle) this.speed = 0;
    const turn = steer * TURN_RATE * dt * (this.speed < -0.1 ? -1 : 1);
    this.yaw += turn;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const mx = sin * this.speed * dt;
    const mz = cos * this.speed * dt;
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
    this.placeRover(next, dt, turn);
    this.placeCamera(next, dt);

    let best: SampleSite | null = null;
    let bestD = PICK_RANGE;
    for (const s of this.site.samples) {
      const mesh = this.sampleMeshes.get(s.id);
      if (!mesh) continue;
      mesh.rotation.y = t * 0.6;
      // Measured from the arm at the front of the rover.
      const d = Math.hypot(s.x - (next.x + sin * 0.9), s.z - (next.z + cos * 0.9));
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

  /** Put the rover on the terrain: its body follows the ground slope under the wheels; wheels spin with distance. */
  private placeRover(p: { x: number; y: number; z: number }, dt: number, turn: number) {
    const h = (x: number, z: number) => this.site.height(x, z);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const L = ROVER.length / 2;
    const W = ROVER.halfTrack;
    const fx = sin * L, fz = cos * L, rx = cos * W, rz = -sin * W;
    const hf = h(p.x + fx, p.z + fz), hb = h(p.x - fx, p.z - fz), hr = h(p.x + rx, p.z + rz), hl = h(p.x - rx, p.z - rz);
    const forward = new Vector3(2 * fx, hf - hb, 2 * fz).normalize();
    const rightRaw = new Vector3(2 * rx, hr - hl, 2 * rz).normalize();
    const up = Vector3.Cross(forward, rightRaw).normalize();
    const right = Vector3.Cross(up, forward).normalize();
    const target = Quaternion.RotationQuaternionFromAxis(right, up, forward);
    Quaternion.SlerpToRef(this.tilt, target, Math.min(1, dt * 8), this.tilt);
    const root = this.rover.root;
    root.rotationQuaternion!.copyFrom(this.tilt);
    root.position.set(p.x, p.y - HALF_HEIGHT, p.z);
    for (const w of this.rover.wheels) {
      const dist = this.speed * dt + w.side * turn * ROVER.halfTrack;
      w.pivot.rotation.x += dist / ROVER.wheelRadius;
    }
    this.rover.head.rotation.y = this.mode === 'mast' ? this.camYaw : Math.sin(performance.now() / 2600) * 0.35;
  }

  private placeCamera(p: { x: number; y: number; z: number }, dt: number) {
    if (this.mode === 'mast') {
      // The rover's own camera on top of the mast.
      const head = this.rover.head.getAbsolutePosition();
      const a = this.yaw + this.camYaw;
      const pitch = this.camPitch - 0.32;
      this.camera.position.copyFrom(head).addInPlaceFromFloats(Math.sin(a) * 0.2, 0.05, Math.cos(a) * 0.2);
      this.camera.setTarget(this.camera.position.add(new Vector3(Math.sin(a) * Math.cos(pitch), -Math.sin(pitch), Math.cos(a) * Math.cos(pitch))));
      this.camInit = false;
      return;
    }
    const a = this.yaw + this.camYaw;
    const target = new Vector3(p.x, p.y + 0.6, p.z);
    const want = new Vector3(
      p.x - Math.sin(a) * Math.cos(this.camPitch) * this.camDist,
      p.y + 0.6 + Math.sin(this.camPitch) * this.camDist,
      p.z - Math.cos(a) * Math.cos(this.camPitch) * this.camDist,
    );
    // Never dip into a hill between the camera and the rover.
    const floor = this.site.height(want.x, want.z) + 0.6;
    if (want.y < floor) want.y = floor;
    if (!this.camInit) {
      this.camPos.copyFrom(want);
      this.camInit = true;
    } else Vector3.LerpToRef(this.camPos, want, Math.min(1, dt * 6), this.camPos);
    this.camera.position.copyFrom(this.camPos);
    this.camera.setTarget(target);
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
    return { x: p.x, y: p.y, z: p.z, grounded: this.grounded, maxJumpHeight: this.maxJumpHeight, yaw: this.yaw, speed: this.speed, mode: this.mode };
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
