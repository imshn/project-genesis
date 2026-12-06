import RAPIER from '@dimforge/rapier3d-compat';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Scene } from '@babylonjs/core/scene';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { JUMP_SPEED, PATCH_HALF, siteEnvironment, sunDirectionAt, type LandingSite, type SampleSite, type SiteEnvironment } from '@genesis/adventure';
import { GRAPHICS, useSettings, type GraphicsProfile } from '../state/settings.ts';
import { audio } from '../audio/AudioEngine.ts';
import { Sky } from './surface/sky.ts';
import { Weather } from './surface/weather.ts';
import { scatterRocks } from './surface/rocks.ts';
import { terrainDetail, tileFbm } from './surface/textures.ts';
import { blackbodyColor } from './SystemRenderer.ts';
import { buildRover, ROVER, type RoverModel } from './rover.ts';
import { attachRoverModel, scatterPlants } from './surface/models.ts';
import { SurfaceLife } from './surface/life.ts';
import type { CreatureSpec, FloraSpec } from '@genesis/biology';

/** Collider: a capsule 1.9 m tall and 1.5 m wide; its centre sits this far above the ground. */
const HALF_HEIGHT = 0.95;
const PICK_RANGE = 4;
const DRIVE_SPEED = 4;
const BOOST_SPEED = 8;
const TURN_RATE = 1.4;

export type CameraMode = 'chase' | 'mast';

/** Terrain palettes by material (FICTIONAL appearance, chosen by the planet's computed surface kind). */
const MATERIAL_TINT: Record<string, [number, number, number]> = {
  basalt: [0.42, 0.4, 0.38], regolith: [0.55, 0.53, 0.5], sand: [0.78, 0.62, 0.42], soil: [0.42, 0.36, 0.26],
  ice: [0.78, 0.86, 0.95], snow: [0.93, 0.95, 0.98], obsidian: [0.12, 0.1, 0.1],
};
/** Real seconds per hour of local time: a 24-hour day passes in 12 minutes. */
const SECONDS_PER_HOUR = 30;
const INTRO_SECONDS = 5;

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
  private camPitch = 0.22;
  private camDist = 7.5;
  mode: CameraMode = 'chase';
  private readonly camPos = new Vector3(0, 0, 0);
  private camInit = false;
  speed = 0;
  readonly env: SiteEnvironment;
  readonly profile: GraphicsProfile;
  private readonly sky: Sky;
  private readonly weather: Weather;
  private readonly sunLight: DirectionalLight;
  private readonly ambient: HemisphericLight;
  private readonly headlights: SpotLight[] = [];
  private lavaGlow: PointLight | null = null;
  private readonly shadows: ShadowGenerator | null = null;
  private readonly sunDir = new Vector3(0, 1, 0);
  private readonly baseSunIntensity: number;
  /** Local time of day, 0..1 (0.5 = noon). */
  timeOfDay = 0.5;
  /** Seconds left in the landing sequence (0 when the player has control). */
  intro = INTRO_SECONDS;
  private thrusting = 0;
  onLanded: () => void = () => {};
  private elapsed = 0;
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
  /** Forests and animals, when the world's biosphere has reached them in deep time. */
  readonly life: SurfaceLife | null = null;

  constructor(engine: AbstractEngine, private readonly site: LandingSite, collected: ReadonlySet<string>, biota?: { flora: FloraSpec; fauna: readonly CreatureSpec[] }) {
    const scene = (this.scene = new Scene(engine));
    const profile = (this.profile = GRAPHICS[useSettings.getState().graphics]);
    const env = (this.env = siteEnvironment(site));
    this.timeOfDay = env.startTimeOfDay;
    engine.setHardwareScalingLevel(profile.renderScale / (window.devicePixelRatio > 1 ? Math.min(2, window.devicePixelRatio) : 1));
    const [sr, sg, sb] = site.skyColor;
    scene.clearColor = new Color4(0, 0, 0, 1);
    if (env.atmosphere) {
      scene.fogMode = Scene.FOGMODE_EXP2;
      scene.fogDensity = env.haze;
      scene.fogColor = new Color3(sr, sg, sb);
    }
    this.camera = new UniversalCamera('eye', new Vector3(0, 3, -7), scene);
    this.camera.inputs.clear();
    this.camera.minZ = 0.05;
    this.camera.maxZ = 8000;
    this.camera.fov = 1.0;

    // Light from the star, coloured by its effective temperature; brightness follows the starlight the planet receives.
    const starColor = blackbodyColor(site.star.teff);
    const sun = (this.sunLight = new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    sun.diffuse = starColor;
    sun.specular = starColor;
    this.baseSunIntensity = Math.max(0.45, Math.min(1.9, Math.sqrt(site.planet.insolation) * 1.4));
    const amb = (this.ambient = new HemisphericLight('sky', new Vector3(0, 1, 0), scene));
    amb.diffuse = new Color3(sr * 0.8 + 0.2, sg * 0.8 + 0.2, sb * 0.8 + 0.2);
    amb.specular = Color3.Black();
    this.sky = new Sky(scene, site, env, profile.skyStars, starColor);

    if (profile.shadowMap > 0) {
      sun.autoUpdateExtends = false;
      sun.orthoLeft = sun.orthoBottom = -28;
      sun.orthoRight = sun.orthoTop = 28;
      sun.shadowMinZ = 1;
      sun.shadowMaxZ = 400;
      const sg2 = new ShadowGenerator(profile.shadowMap, sun);
      sg2.bias = 0.0015;
      sg2.normalBias = 0.02;
      if (profile.softShadows) {
        sg2.usePercentageCloserFiltering = true;
        sg2.filteringQuality = profile.shadowMap >= 4096 ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_MEDIUM;
      } else {
        sg2.usePercentageCloserFiltering = true;
        sg2.filteringQuality = ShadowGenerator.QUALITY_LOW;
      }
      // No sky light fills shadows on airless worlds, but light reflected off the ground still does.
      sg2.darkness = env.atmosphere ? 0.45 : 0.3;
      this.shadows = sg2;
    }

    // Terrain mesh + heightfield (row index runs along z, column along x; column-major heights).
    const n = profile.terrainGrid;
    const size = PATCH_HALF * 2;
    const heights = new Float32Array((n + 1) * (n + 1));
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const up = site.direction;
    const planetColor = site.surface.color(up[0], up[1], up[2]);
    const tint = MATERIAL_TINT[env.material];
    // Blend the planet's own surface colour (from its temperature, water and ice) with the material palette.
    const base = [planetColor[0] * 0.55 + tint[0] * 0.45, planetColor[1] * 0.55 + tint[1] * 0.45, planetColor[2] * 0.55 + tint[2] * 0.45];
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        const x = (j / n - 0.5) * size;
        const z = (i / n - 0.5) * size;
        const h = site.height(x, z);
        heights[i + j * (n + 1)] = h;
        positions.push(x, h, z);
        const slope = Math.abs(site.height(x + 2, z) - h) + Math.abs(site.height(x, z + 2) - h);
        // Patches of lighter and darker ground at two scales.
        const patch = tileFbm(x / 512 + 0.5, z / 512 + 0.5, 6, 4, 21) - 0.5;
        const shade = 0.85 + 0.55 * patch;
        // Hollows collect fine dark grains; ridges are scoured lighter (a cheap curvature term).
        const avg = (site.height(x + 6, z) + site.height(x - 6, z) + site.height(x, z + 6) + site.height(x, z - 6)) / 4;
        const curve = Math.max(-0.25, Math.min(0.25, (h - avg) * 0.12));
        const rock = Math.min(1, slope / 2.5);
        const rc = env.material === 'ice' || env.material === 'snow' ? [0.55, 0.62, 0.7] : env.material === 'obsidian' ? [0.05, 0.04, 0.04] : [0.3, 0.28, 0.27];
        const k = shade * (1 + curve);
        colors.push(
          (base[0] * (1 - rock) + rc[0] * rock) * k,
          (base[1] * (1 - rock) + rc[1] * rock) * k,
          (base[2] * (1 - rock) + rc[2] * rock) * k,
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
    const glossy = env.material === 'ice' || env.material === 'obsidian';
    tm.specularColor = glossy ? new Color3(0.35, 0.37, 0.4) : env.material === 'snow' ? new Color3(0.12, 0.12, 0.13) : new Color3(0.03, 0.03, 0.03);
    tm.specularPower = glossy ? 48 : 12;
    const detail = terrainDetail(scene, 3, env.material === 'sand' || env.material === 'snow' ? 0.45 : 1);
    detail.albedo.uScale = detail.albedo.vScale = size / 6;
    detail.normal.uScale = detail.normal.vScale = size / 6;
    tm.diffuseTexture = detail.albedo;
    tm.bumpTexture = detail.normal;
    tm.bumpTexture.level = env.material === 'snow' ? 0.4 : 0.9;
    if (env.glowing) tm.emissiveColor = new Color3(0.06, 0.012, 0);
    terrain.material = tm;
    terrain.receiveShadows = true;

    if (site.liquidLevel != null && site.liquid) {
      const water = CreateGround('liquid', { width: size, height: size }, scene);
      water.position.y = site.liquidLevel;
      const wm = new StandardMaterial('liquid-mat', scene);
      if (site.liquid === 'lava') {
        wm.emissiveColor = new Color3(1, 0.35, 0.05);
        wm.disableLighting = true;
        const glow = new PointLight('lava-glow', new Vector3(0, site.liquidLevel + 6, 0), scene);
        glow.diffuse = new Color3(1, 0.4, 0.1);
        glow.range = 120;
        glow.intensity = 0.8;
        this.lavaGlow = glow;
      } else {
        wm.diffuseColor = new Color3(0.05, 0.2, 0.32);
        wm.specularColor = new Color3(0.9, 0.9, 0.9);
        wm.specularPower = 128;
        wm.alpha = 0.82;
        const ripples = terrainDetail(scene, 11, 0.5).normal;
        ripples.uScale = ripples.vScale = size / 10;
        wm.bumpTexture = ripples;
        wm.bumpTexture.level = 0.35;
        scene.onBeforeRenderObservable.add(() => {
          ripples.uOffset = (performance.now() / 40000) % 1;
          ripples.vOffset = (performance.now() / 55000) % 1;
        });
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
    for (const x of [-0.42, 0.42]) {
      const h = new SpotLight(`headlight-${x}`, new Vector3(x, 0.85, 1), new Vector3(0, -0.15, 1), Math.PI / 3.2, 2, scene);
      h.parent = this.rover.root;
      h.diffuse = new Color3(1, 0.95, 0.85);
      h.range = 60;
      h.intensity = 0;
      this.headlights.push(h);
    }

    const rocks = scatterRocks(scene, site, env, profile.rocks, new Color3(base[0], base[1], base[2]), site.samples);
    for (const b of rocks.boulders) {
      this.world.createCollider(RAPIER.ColliderDesc.ball(b.r).setTranslation(b.x, b.y, b.z));
    }
    if (this.shadows) {
      for (const m of this.rover.root.getChildMeshes()) this.shadows.addShadowCaster(m);
      for (const m of rocks.meshes) {
        this.shadows.addShadowCaster(m);
        m.receiveShadows = true;
      }
    }
    // Optional generated art (see surface/models.ts); the procedural versions stay if it is missing.
    void attachRoverModel(scene, this.rover.root, this.rover.root.getChildMeshes(), 2.4, 0).then((ms) => {
      if (ms && this.shadows) for (const m of ms) this.shadows.addShadowCaster(m);
    });
    const vegetation = site.planet.surface.vegetation;
    const cover = biota?.flora.cover ?? 0;
    if (vegetation)
      void scatterPlants(scene, site, vegetation, Math.round(profile.rocks * 0.6 * (1 + 2 * cover)), site.gravity).then((plant) => {
        if (plant && this.shadows) {
          this.shadows.addShadowCaster(plant);
          plant.receiveShadows = true;
        }
      });
    if (biota && (biota.flora.treeHeight > 2 || biota.fauna.length > 0)) {
      this.life = new SurfaceLife(
        scene, site, biota.flora, biota.fauna, vegetation ?? [0.2, 0.38, 0.16], Math.min(1.5, profile.rocks / GRAPHICS.high.rocks + 0.3),
        (x, y, z, r, h) => void this.world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, y + h / 2, z)),
        (m) => this.shadows?.addShadowCaster(m),
      );
    }
    this.weather = new Weather(scene, env, site.gravity, profile.particles, [base[0], base[1], base[2]]);

    // Post-processing: filmic tone mapping everywhere; bloom and ambient occlusion on High and Ultra.
    try {
      const pipe = new DefaultRenderingPipeline('post', true, scene, [this.camera]);
      pipe.fxaaEnabled = true;
      pipe.imageProcessingEnabled = true;
      pipe.imageProcessing.toneMappingEnabled = true;
      pipe.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
      pipe.imageProcessing.exposure = 1.35;
      pipe.imageProcessing.contrast = 1.12;
      pipe.imageProcessing.vignetteEnabled = true;
      pipe.imageProcessing.vignetteWeight = 1.6;
      pipe.bloomEnabled = profile.bloom;
      pipe.bloomThreshold = 0.82;
      pipe.bloomWeight = 0.35;
      pipe.bloomKernel = 48;
      if (profile.ambientOcclusion) {
        const ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [this.camera]);
        ssao.radius = 1.6;
        ssao.totalStrength = 1.1;
        ssao.samples = profile.shadowMap >= 4096 ? 16 : 8;
        ssao.maxZ = 120;
      }
    } catch (e) {
      console.warn('[genesis] post-processing unavailable', e);
    }
    this.bindInput(engine.getRenderingCanvas()!);
    let last = performance.now();
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt, now / 1000);
      if (this.life) {
        const p = this.body.translation();
        this.life.update(dt, { x: p.x, z: p.z });
      }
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
        this.camPitch = 0.22;
      }
      if (e.code === 'Space') e.preventDefault();
    };
    const upk = (e: KeyboardEvent) => this.keys.delete(e.code);
    const move = (e: PointerEvent) => {
      // Drag with any mouse button to orbit the camera.
      if (!e.buttons || e.target !== canvas) return;
      const st = useSettings.getState();
      const k = 0.0025 * st.mouseSensitivity;
      this.camYaw += e.movementX * k;
      this.camPitch = Math.max(this.mode === 'mast' ? -0.9 : 0.02, Math.min(1.3, this.camPitch + e.movementY * k * (st.invertY ? -1 : 1)));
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
    this.elapsed += dt;
    this.advanceTime(dt);
    if (this.intro > 0) return this.landingSequence(dt);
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
      this.thrusting = 0.35;
      audio.cue('hop');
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
    this.thrusting = Math.max(0, this.thrusting - dt);
    this.weather.update(this.camera.position, new Vector3(next.x, next.y - HALF_HEIGHT, next.z), this.yaw, this.speed, this.grounded, this.thrusting > 0);
    audio.rover(this.speed, this.grounded, this.env.atmosphere);
    if (this.grounded && !wasGrounded && this.airTime > 0.4) audio.cue('land');
    if (this.grounded) this.airTime = 0;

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

  /** Day and night: the star crosses the sky over the planet's (fictional) rotation period. */
  private advanceTime(dt: number) {
    const env = this.env;
    if (env.dayLengthHours != null) this.timeOfDay = (this.timeOfDay + dt / (env.dayLengthHours * SECONDS_PER_HOUR)) % 1;
    const d = sunDirectionAt(this.site, env, this.timeOfDay);
    this.sunDir.set(d[0], d[1], d[2]);
    const p = this.body.translation();
    this.sky.update(this.sunDir, this.camera.position, this.elapsed);
    const day = this.sky.daylight;
    const lit = Math.max(0, Math.min(1, (this.sunDir.y + 0.03) / 0.15));
    this.sunLight.direction.set(-d[0], -d[1], -d[2]);
    this.sunLight.position.set(p.x + d[0] * 150, p.y + d[1] * 150, p.z + d[2] * 150);
    this.sunLight.intensity = this.baseSunIntensity * lit;
    // Low sun through an atmosphere is reddened (longer path through air).
    const sc = this.sky.starColor;
    const red = this.env.atmosphere ? Math.max(0, Math.min(1, 1 - this.sunDir.y / 0.35)) * lit : 0;
    this.sunLight.diffuse.set(sc.r, sc.g * (1 - 0.35 * red), sc.b * (1 - 0.6 * red));
    this.ambient.intensity = this.env.atmosphere ? 0.15 + 0.55 * day : 0.1 + 0.12 * day;
    const night = day < 0.35;
    for (const h of this.headlights) h.intensity = night ? 2.4 : 0;
    if (this.env.atmosphere) {
      const fc = this.sky.fogColor();
      this.scene.fogColor = fc;
      this.scene.clearColor.set(fc.r, fc.g, fc.b, 1);
    }
    if (this.lavaGlow) this.lavaGlow.intensity = 0.7 + 0.15 * Math.sin(this.elapsed * 3.1) * Math.sin(this.elapsed * 1.7);
  }

  /** Cinematic landing: the rover descends on its thrusters while the camera swings in behind it. Any key skips. */
  private landingSequence(dt: number) {
    if (this.keys.size) this.intro = Math.min(this.intro, 0.4);
    this.intro = Math.max(0, this.intro - dt);
    const f = 1 - this.intro / INTRO_SECONDS;
    const ease = 1 - Math.pow(1 - f, 3);
    const ground = this.site.height(0, 0) + HALF_HEIGHT + 0.05;
    const altitude = 160 * Math.pow(1 - ease, 1.4);
    const pos = { x: 0, y: ground + altitude, z: 0 };
    this.body.setTranslation(pos, true);
    this.yaw = 0;
    this.placeRover(pos, dt, 0);
    // Camera: from high and wide, spiralling down to the chase position.
    const a = (1 - ease) * 2.4;
    const dist = this.camDist + 60 * (1 - ease);
    const h = pos.y + 0.6 + Math.sin(this.camPitch + (1 - ease) * 0.6) * dist;
    this.camera.position.set(pos.x - Math.sin(a) * dist * 0.9, h, pos.z - Math.cos(a) * dist * 0.9);
    this.camera.setTarget(new Vector3(pos.x, pos.y, pos.z));
    this.camInit = false;
    this.weather.update(this.camera.position, new Vector3(pos.x, pos.y - HALF_HEIGHT, pos.z), 0, 0, false, altitude > 0.2);
    if (this.intro === 0) {
      this.grounded = true;
      this.vy = 0;
      audio.cue('land');
      this.onLanded();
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
    // Look a little above and ahead of the rover so the horizon and sky stay in frame.
    const target = new Vector3(p.x + Math.sin(a) * 3, p.y + 1.4, p.z + Math.cos(a) * 3);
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
    return { x: p.x, y: p.y, z: p.z, grounded: this.grounded, maxJumpHeight: this.maxJumpHeight, yaw: this.yaw, speed: this.speed, mode: this.mode, intro: this.intro, timeOfDay: this.timeOfDay, weather: this.env.weather };
  }

  /** Skip the landing sequence (tests and impatient players). */
  skipIntro() {
    this.intro = Math.min(this.intro, 0.01);
  }

  press(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  /** The closest animal within `range` metres of the rover. */
  creatureNear(range = 30): { spec: CreatureSpec; distance: number } | null {
    if (!this.life) return null;
    const p = this.body.translation();
    return this.life.nearest(p.x, p.z, range);
  }

  dispose() {
    this.life?.dispose();
    audio.stopRover();
    this.weather.dispose();
    for (const c of this.cleanup) c();
    this.world.free();
    this.scene.dispose();
  }
}
