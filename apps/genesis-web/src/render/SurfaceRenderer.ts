import RAPIER from '@dimforge/rapier3d-compat';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { HighlightLayer } from '@babylonjs/core/Layers/highlightLayer';
import '@babylonjs/core/Layers/effectLayerSceneComponent';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import { VolumetricLightScatteringPostProcess } from '@babylonjs/core/PostProcesses/volumetricLightScatteringPostProcess';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Scene } from '@babylonjs/core/scene';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { PATCH_HALF, landformsFor, siteEnvironment, sunDirectionAt, withLandforms, JUMP_SPEED, type LandingSite, type Landforms, type SampleSite, type SiteEnvironment, type TerrainMaterial } from '@genesis/adventure';
import { GRAPHICS, useSettings, type GraphicsProfile } from '../state/settings.ts';
import { audio } from '../audio/AudioEngine.ts';
import { Sky } from './surface/sky.ts';
import { Weather } from './surface/weather.ts';
import { scatterRocks } from './surface/rocks.ts';
import { terrainDetail } from './surface/textures.ts';
import { buildTerrain } from './surface/terrain.ts';
import { buildFormations } from './surface/formations.ts';
import { blackbodyColor } from './SystemRenderer.ts';
import { buildRover, ROVER, type RoverModel } from './rover.ts';
import { attachRoverModel, scatterPlants } from './surface/models.ts';
import { SurfaceLife } from './surface/life.ts';
import type { CreatureSpec, FloraSpec } from '@genesis/biology';

/** Rover collider: a capsule; its centre sits this far above the ground. */
const HALF_HEIGHT = 0.95;
/** Explorer on foot: a 1.8 m capsule, eyes at 1.65 m. */
const FOOT_HALF = 0.9;
const EYE = 1.65;
const PICK_RANGE = 4;
const FOOT_REACH = 2.5;
const DRIVE_SPEED = 4;
const BOOST_SPEED = 8;
const TURN_RATE = 1.4;
/** A person's standing-jump take-off speed (~0.3 m high on Earth). */
const HUMAN_JUMP = 2.4;
/** Leg length used for walking speeds, m. */
const LEG = 0.9;

export type CameraMode = 'chase' | 'mast';
export type Explorer = 'rover' | 'foot';

/**
 * Wheel-ground friction and rolling resistance by surface (approximate textbook values for rubber
 * and metal wheels: loose sand sinks and drags, ice barely grips; Wong, Theory of Ground Vehicles).
 */
const GROUND: Record<TerrainMaterial, { mu: number; crr: number }> = {
  basalt: { mu: 0.8, crr: 0.03 }, regolith: { mu: 0.6, crr: 0.07 }, sand: { mu: 0.5, crr: 0.13 }, soil: { mu: 0.7, crr: 0.05 },
  ice: { mu: 0.1, crr: 0.01 }, snow: { mu: 0.3, crr: 0.09 }, obsidian: { mu: 0.55, crr: 0.02 },
};

/** Real seconds per hour of local time: a 24-hour day passes in 12 minutes. */
const SECONDS_PER_HOUR = 30;
const INTRO_SECONDS = 5;
const SCAN_SECONDS = 1.3;

let rapierReady: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

export type ScanTarget = { kind: 'creature'; spec: CreatureSpec } | { kind: 'sample'; sample: SampleSite };

/**
 * Exploration of a landing site, by rover (third person) or on foot (first person). Terrain is a
 * heightfield sampled from the site's height function plus its landforms; Rapier resolves
 * collisions with kinematic character controllers, and gravity is the planet's computed surface
 * gravity, so jumps, slopes and falls follow real mechanics.
 */
export class SurfaceRenderer {
  readonly scene: Scene;
  readonly site: LandingSite;
  readonly forms: Landforms;
  private readonly camera: UniversalCamera;
  private readonly world: RAPIER.World;
  readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly footBody: RAPIER.RigidBody;
  private readonly footCollider: RAPIER.Collider;
  private readonly footController: RAPIER.KinematicCharacterController;
  private readonly sampleMeshes = new Map<string, Mesh>();
  private readonly keys = new Set<string>();
  private readonly rover: RoverModel;
  private readonly tilt = Quaternion.Identity();
  /** Rover heading (radians, 0 = +z). */
  yaw = 0;
  /** Camera orbit around the rover, relative to its heading. */
  private camYaw = 0;
  private camPitch = 0.22;
  private camDist = 7.5;
  private lastLook = 0;
  mode: CameraMode = 'chase';
  explorer: Explorer = 'rover';
  private readonly camPos = new Vector3(0, 0, 0);
  private readonly camTarget = new Vector3(0, 0, 0);
  private camInit = false;
  /** Rover velocity over the ground (m/s, world x and z) and its forward component. */
  private readonly vel = { x: 0, z: 0 };
  speed = 0;
  private accel = 0;
  /** Explorer on foot. */
  private footYaw = 0;
  private footPitch = 0;
  private footVy = 0;
  private footGrounded = false;
  private stepClock = 0;
  /** 0..1 blend of the camera between rover and explorer (for the transition). */
  private blend = 0;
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
  private readonly ground: { mu: number; crr: number };
  private readonly highlight: HighlightLayer | null = null;
  private readonly beam: Mesh;
  private readonly scanRing: Mesh;
  private scanning: { t: number; start: number; target: ScanTarget; at: () => Vector3; size: number; meshes: AbstractMesh[] } | null = null;
  private glow: { meshes: AbstractMesh[]; t: number } | null = null;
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
  /** A scan finished: the object is now recorded by the caller. */
  onScanned: (t: ScanTarget) => void = () => {};
  /** Nothing in range to scan. */
  onScanMiss: () => void = () => {};
  onMode: (m: CameraMode) => void = () => {};
  onExplorer: (e: Explorer) => void = () => {};
  private readonly cleanup: (() => void)[] = [];
  /** Forests and animals, when the world's biosphere has reached them in deep time. */
  readonly life: SurfaceLife | null = null;
  private readonly canvas: HTMLCanvasElement;
  private readonly roverWheelBase: Vector3[] = [];
  /** True once the generated (Higgsfield) rover model has replaced the procedural one. */
  generatedRover = false;

  constructor(engine: AbstractEngine, rawSite: LandingSite, collected: ReadonlySet<string>, biota?: { flora: FloraSpec; fauna: readonly CreatureSpec[] }) {
    const scene = (this.scene = new Scene(engine));
    const profile = (this.profile = GRAPHICS[useSettings.getState().graphics]);
    const env = (this.env = siteEnvironment(rawSite));
    this.forms = landformsFor(rawSite, env);
    const site = (this.site = withLandforms(rawSite, this.forms));
    this.ground = GROUND[env.material];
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

    const terrain = buildTerrain(scene, site, env, this.forms, profile.terrainGrid);
    const base = terrain.base;
    // Light bounced off the ground fills shadows from below with the ground's own colour.
    amb.groundColor = base.scale(0.35);

    if (profile.shadowMap > 0) {
      let sg2: ShadowGenerator;
      if (profile.cascades && engine.version >= 2) {
        const csm = new CascadedShadowGenerator(profile.shadowMap, sun);
        csm.numCascades = profile.shadowMap >= 4096 ? 4 : 3;
        csm.shadowMaxZ = 320;
        csm.lambda = 0.82;
        csm.stabilizeCascades = true;
        csm.cascadeBlendPercentage = 0.08;
        csm.autoCalcDepthBounds = false;
        sg2 = csm;
      } else {
        sun.autoUpdateExtends = false;
        sun.orthoLeft = sun.orthoBottom = -32;
        sun.orthoRight = sun.orthoTop = 32;
        sun.shadowMinZ = 1;
        sun.shadowMaxZ = 400;
        sg2 = new ShadowGenerator(profile.shadowMap, sun);
      }
      sg2.bias = 0.0015;
      sg2.normalBias = 0.02;
      sg2.usePercentageCloserFiltering = true;
      sg2.filteringQuality = profile.softShadows ? (profile.shadowMap >= 4096 ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_MEDIUM) : ShadowGenerator.QUALITY_LOW;
      // No sky light fills shadows on airless worlds, but light reflected off the ground still does.
      sg2.darkness = env.atmosphere ? 0.4 : 0.25;
      this.shadows = sg2;
      if (sg2 instanceof CascadedShadowGenerator) sg2.addShadowCaster(terrain.mesh);
    }
    const size = PATCH_HALF * 2;

    if (site.liquidLevel != null && site.liquid) {
      const water = CreateGround('liquid', { width: size + 2400, height: size + 2400, subdivisions: 4 }, scene);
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
        ripples.uScale = ripples.vScale = (size + 2400) / 10;
        wm.bumpTexture = ripples;
        wm.bumpTexture.level = 0.35;
        scene.onBeforeRenderObservable.add(() => {
          ripples.uOffset = (performance.now() / 40000) % 1;
          ripples.vOffset = (performance.now() / 55000) % 1;
        });
      }
      water.material = wm;
    }

    // Physics world: terrain heightfield, rover and explorer.
    const g = site.gravity;
    const n = terrain.n;
    this.world = new RAPIER.World({ x: 0, y: -g, z: 0 });
    this.world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, terrain.heights, { x: size, y: 1, z: size }));
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, site.height(0, 0) + 1.2, 0));
    this.collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT - 0.75, 0.75), this.body);
    this.controller = this.world.createCharacterController(0.02);
    this.controller.enableAutostep(0.5, 0.2, true);
    this.controller.enableSnapToGround(0.5);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    // The explorer waits inside the rover until they step out (kept far below, collisions off).
    this.footBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0));
    this.footCollider = this.world.createCollider(RAPIER.ColliderDesc.capsule(FOOT_HALF - 0.3, 0.3), this.footBody);
    this.footCollider.setEnabled(false);
    this.footController = this.world.createCharacterController(0.02);
    this.footController.enableAutostep(0.4, 0.15, true);
    this.footController.enableSnapToGround(0.3);
    this.footController.setMaxSlopeClimbAngle((45 * Math.PI) / 180);
    this.footController.setMinSlopeSlideAngle((55 * Math.PI) / 180);

    // Sample markers: the rock itself and a pulsing beacon ring.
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
    for (const w of this.rover.wheels) this.roverWheelBase.push(new Vector3(w.side * ROVER.halfTrack, ROVER.wheelRadius, w.z));
    for (const x of [-0.42, 0.42]) {
      const h = new SpotLight(`headlight-${x}`, new Vector3(x, 0.85, 1), new Vector3(0, -0.15, 1), Math.PI / 3.2, 2, scene);
      h.parent = this.rover.body;
      h.diffuse = new Color3(1, 0.95, 0.85);
      h.range = 60;
      h.intensity = 0;
      this.headlights.push(h);
    }

    const rocks = scatterRocks(scene, site, env, profile.rocks, base, site.samples);
    for (const b of rocks.boulders) this.world.createCollider(RAPIER.ColliderDesc.ball(b.r).setTranslation(b.x, b.y, b.z));
    const formations = buildFormations(scene, site, env, this.forms, profile.formations, base);
    const obstacles: { x: number; z: number; r: number }[] = [];
    for (const s of formations.solids) {
      const desc =
        s.kind === 'ball' ? RAPIER.ColliderDesc.ball(s.r)
        : s.kind === 'box' ? RAPIER.ColliderDesc.cuboid(s.r, s.h, s.r).setRotation(Quaternion.RotationAxis(Vector3.Up(), s.yaw ?? 0))
        : RAPIER.ColliderDesc.cylinder(s.h, s.r);
      this.world.createCollider(desc.setTranslation(s.x, s.y, s.z));
      obstacles.push({ x: s.x, z: s.z, r: s.r });
    }
    for (const b of rocks.boulders) obstacles.push({ x: b.x, z: b.z, r: b.r });
    if (this.shadows) {
      for (const m of this.rover.root.getChildMeshes()) this.shadows.addShadowCaster(m);
      for (const m of [...rocks.meshes, ...formations.meshes]) {
        this.shadows.addShadowCaster(m);
        m.receiveShadows = true;
      }
    }
    // The generated rover model rides on the sprung body; the procedural rover stays as a fallback.
    if (useSettings.getState().roverModel === 'higgsfield')
      void attachRoverModel(scene, this.rover.body, this.rover.root.getChildMeshes(), 2.4, 0).then((ms) => {
        if (ms && this.shadows) for (const m of ms) this.shadows.addShadowCaster(m);
        this.generatedRover = !!ms;
      });
    const vegetation = site.planet.surface.vegetation;
    const cover = biota?.flora.cover ?? 0;
    if (vegetation && !biota)
      void scatterPlants(scene, site, vegetation, Math.round(profile.rocks * 0.4), site.gravity).then((plant) => {
        if (plant && this.shadows) {
          this.shadows.addShadowCaster(plant);
          plant.receiveShadows = true;
        }
      });
    if (biota && (biota.flora.treeHeight > 2 || biota.flora.cover > 0.05 || biota.fauna.length > 0)) {
      this.life = new SurfaceLife(scene, site, {
        flora: biota.flora.cover > 0 ? biota.flora : { cover: vegetation ? Math.max(0.15, cover) : 0, treeHeight: biota.flora.treeHeight },
        fauna: biota.fauna,
        tint: vegetation ?? [0.2, 0.38, 0.16],
        detail: profile.vegetation,
        drawDistance: profile.drawDistance,
        avoid: site.samples,
        obstacles,
        addTrunk: (x, y, z, r, h) => void this.world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, y + h / 2, z)),
        addShadow: (m) => this.shadows?.addShadowCaster(m),
        addCollider: (x, y, z, hx, hy, hz) => void this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z)),
        addBody: (r, hh) => {
          const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -400, 0));
          this.world.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.05, hh - r), r), b);
          return (x, y, z) => b.setNextKinematicTranslation({ x, y, z });
        },
      });
    }
    this.weather = new Weather(scene, env, site.gravity, profile.particles, [base.r, base.g, base.b]);

    // Scanner: a beam from the emitter and a ring that sweeps over the target.
    this.beam = CreateCylinder('scan-beam', { height: 1, diameterTop: 0.02, diameterBottom: 0.35, tessellation: 12 }, scene);
    const bm = new StandardMaterial('scan-beam-mat', scene);
    bm.emissiveColor = new Color3(0.35, 0.85, 1);
    bm.disableLighting = true;
    bm.alpha = 0.35;
    this.beam.material = bm;
    this.beam.isVisible = false;
    this.beam.isPickable = false;
    this.scanRing = CreateTorus('scan-ring', { diameter: 1, thickness: 0.03, tessellation: 48 }, scene);
    this.scanRing.material = bm;
    this.scanRing.isVisible = false;
    this.scanRing.isPickable = false;
    try {
      this.highlight = new HighlightLayer('scan-glow', scene, { blurHorizontalSize: 0.6, blurVerticalSize: 0.6 });
      this.highlight.innerGlow = false;
    } catch {
      this.highlight = null;
    }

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
      if (profile.bloom) {
        pipe.grainEnabled = true;
        pipe.grain.intensity = 4;
        pipe.grain.animated = true;
      }
      if (profile.ambientOcclusion) {
        const ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [this.camera]);
        ssao.radius = 1.6;
        ssao.totalStrength = 1.1;
        ssao.samples = profile.shadowMap >= 4096 ? 16 : 8;
        ssao.maxZ = 120;
      }
      // Light shafts from the star through air (scattering needs an atmosphere to scatter in).
      if (profile.godRays && env.atmosphere) {
        const vls = new VolumetricLightScatteringPostProcess('shafts', 0.5, this.camera, this.sky.sun, 80, 1, engine, false, scene);
        vls.exposure = 0.18 + env.haze * 12;
        vls.decay = 0.965;
        vls.weight = 0.55;
        vls.density = 0.92;
      }
    } catch (e) {
      console.warn('[genesis] post-processing unavailable', e);
    }
    this.canvas = engine.getRenderingCanvas()!;
    this.bindInput(this.canvas);
    let last = performance.now();
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt, now / 1000);
      if (this.life) {
        const p = this.body.translation();
        const f = this.footBody.translation();
        const observers = [{ x: p.x, z: p.z, alarm: Math.min(1, Math.abs(this.speed) / 4) * 0.8 + 0.2 }];
        if (this.explorer === 'foot') observers.push({ x: f.x, z: f.z, alarm: 0.15 });
        const view = this.explorer === 'foot' ? f : p;
        this.life.update(dt, observers, { x: view.x, z: view.z }, this.sky.daylight < 0.2, this.env.weather === 'storm');
      }
      this.updateScan(dt);
    });
  }

  private bindInput(canvas: HTMLCanvasElement) {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'KeyE') this.onInteract();
      if (e.code === 'KeyQ') this.scan();
      if (e.code === 'KeyF') this.toggleExplorer();
      if (e.code === 'KeyV' && this.explorer === 'rover') {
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
      const locked = document.pointerLockElement === canvas;
      // Drag with any mouse button to look around (or move freely with the pointer locked on foot).
      if (!locked && (!e.buttons || e.target !== canvas)) return;
      const st = useSettings.getState();
      const k = 0.0025 * st.mouseSensitivity;
      const dy = e.movementY * k * (st.invertY ? -1 : 1);
      if (this.explorer === 'foot') {
        this.footYaw += e.movementX * k;
        this.footPitch = Math.max(-1.45, Math.min(1.45, this.footPitch + dy));
        return;
      }
      this.lastLook = this.elapsed;
      this.camYaw += e.movementX * k;
      this.camPitch = Math.max(this.mode === 'mast' ? -0.9 : 0.02, Math.min(1.3, this.camPitch + dy));
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.camDist = Math.max(3.5, Math.min(25, this.camDist * Math.exp(e.deltaY * 0.001)));
    };
    const click = () => {
      canvas.focus();
      if (this.explorer === 'foot' && document.pointerLockElement !== canvas) void canvas.requestPointerLock?.()?.catch?.(() => {});
    };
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
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
    });
  }

  /** Step out of the rover, or climb back in when standing beside it. */
  toggleExplorer() {
    if (this.intro > 0 || this.scanning) return;
    const p = this.body.translation();
    if (this.explorer === 'rover') {
      if (!this.grounded || Math.abs(this.speed) > 0.6) return;
      // Step out on the left side, facing the way the rover faces.
      const side = -1;
      const x = p.x + Math.cos(this.yaw) * side * 2.1, z = p.z - Math.sin(this.yaw) * side * 2.1;
      const y = this.site.height(x, z) + FOOT_HALF + 0.15;
      this.footBody.setTranslation({ x, y: Math.max(y, p.y), z }, true);
      this.footCollider.setEnabled(true);
      this.footYaw = this.yaw;
      this.footPitch = 0.05;
      this.footVy = 0;
      this.speed = 0;
      this.vel.x = this.vel.z = 0;
      this.explorer = 'foot';
      this.mode = 'chase';
      audio.cue('door');
      audio.stopRover();
    } else {
      const f = this.footBody.translation();
      if (Math.hypot(f.x - p.x, f.z - p.z) > 4.2) return;
      this.footCollider.setEnabled(false);
      this.footBody.setTranslation({ x: 0, y: -500, z: 0 }, true);
      this.explorer = 'rover';
      this.camYaw = 0;
      audio.cue('door');
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    }
    this.onExplorer(this.explorer);
  }

  /** Can the explorer climb back in from where they stand? */
  nearRover(): boolean {
    if (this.explorer !== 'foot') return false;
    const p = this.body.translation(), f = this.footBody.translation();
    return Math.hypot(f.x - p.x, f.z - p.z) <= 4.2;
  }

  private update(dt: number, t: number) {
    this.elapsed += dt;
    this.advanceTime(dt);
    if (this.intro > 0) return this.landingSequence(dt);
    this.driveRover(dt);
    if (this.explorer === 'foot') this.walk(dt);
    this.blend += ((this.explorer === 'foot' ? 1 : 0) - this.blend) * Math.min(1, dt * 4);
    if (Math.abs(this.blend - (this.explorer === 'foot' ? 1 : 0)) < 0.002) this.blend = this.explorer === 'foot' ? 1 : 0;
    this.world.step();
    this.placeCamera(dt);

    // Nearest sample to the rover's arm, or to the explorer's hands.
    const from = this.explorer === 'foot' ? this.footBody.translation() : this.body.translation();
    const reach = this.explorer === 'foot' ? FOOT_REACH : PICK_RANGE;
    const fx = this.explorer === 'foot' ? 0 : Math.sin(this.yaw) * 0.9, fz = this.explorer === 'foot' ? 0 : Math.cos(this.yaw) * 0.9;
    let best: SampleSite | null = null;
    let bestD = reach;
    for (const s of this.site.samples) {
      const mesh = this.sampleMeshes.get(s.id);
      if (!mesh) continue;
      mesh.rotation.y = t * 0.6;
      const ring = mesh.getChildMeshes()[0];
      if (ring) ring.scaling.setAll(1 + 0.08 * Math.sin(t * 3 + s.x));
      const d = Math.hypot(s.x - (from.x + fx), s.z - (from.z + fz));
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

  /** Grade-aware, friction-limited driving: the rover slows uphill, slides on ice, bogs in sand. */
  private driveRover(dt: number) {
    const k = this.keys;
    const driving = this.explorer === 'rover' && !this.scanning;
    const throttle = driving ? (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) : 0;
    const steer = driving ? (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) : 0;
    const top = k.has('ShiftLeft') || k.has('ShiftRight') ? BOOST_SPEED : DRIVE_SPEED;
    const g = this.site.gravity;
    const p0 = this.body.translation();
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // Ground slope along the heading.
    const L = ROVER.length / 2;
    const ahead = this.site.height(p0.x + sin * L, p0.z + cos * L), behind = this.site.height(p0.x - sin * L, p0.z - cos * L);
    const theta = Math.atan2(ahead - behind, 2 * L);
    const wet = this.env.weather === 'rain' || this.env.weather === 'storm' ? 0.8 : 1;
    const mu = this.ground.mu * wet;
    let fwd = this.vel.x * sin + this.vel.z * cos;
    let lat = this.vel.x * cos - this.vel.z * sin;
    if (this.grounded) {
      // Traction limit: the wheels can't push or brake harder than friction allows (μ g cosθ).
      const grip = mu * g * Math.cos(theta);
      const motor = Math.max(-Math.min(2.5, grip), Math.min(Math.min(2.5, grip), (throttle * top - fwd) * 3.5));
      const roll = this.ground.crr * g * Math.cos(theta) * Math.sign(fwd) * Math.min(1, Math.abs(fwd) * 4);
      const a = motor - roll - g * Math.sin(theta);
      fwd += a * dt;
      if (!throttle && Math.abs(fwd) < 0.03 && Math.abs(g * Math.sin(theta)) < grip) fwd = 0;
      this.accel += (a - this.accel) * Math.min(1, dt * 6);
      // Sideways grip: friction kills sliding quickly on rock, slowly on ice.
      const cut = Math.min(Math.abs(lat), grip * 1.4 * dt);
      lat -= Math.sign(lat) * cut;
    }
    // Skid steering turns more slowly when the ground drags at the wheels.
    const turnK = 1 / (1 + this.ground.crr * 4);
    const turn = steer * TURN_RATE * turnK * dt * (fwd < -0.1 ? -1 : 1);
    this.yaw += turn;
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw);
    this.vel.x = s2 * fwd + c2 * lat;
    this.vel.z = c2 * fwd - s2 * lat;
    this.speed = fwd;
    if (driving && this.grounded && k.has('Space')) {
      this.vy = JUMP_SPEED;
      this.grounded = false;
      this.thrusting = 0.35;
      audio.cue('hop');
      this.jumpStartY = p0.y;
    }
    this.vy -= g * dt;
    const desired = { x: this.vel.x * dt, y: this.vy * dt, z: this.vel.z * dt };
    this.controller.computeColliderMovement(this.collider, desired);
    const m = this.controller.computedMovement();
    const lim = PATCH_HALF - 2;
    const next = { x: Math.max(-lim, Math.min(lim, p0.x + m.x)), y: p0.y + m.y, z: Math.max(-lim, Math.min(lim, p0.z + m.z)) };
    // Blocked by a rock: lose the speed into it.
    if (dt > 0) {
      const ax = (next.x - p0.x) / dt, az = (next.z - p0.z) / dt;
      if (Math.hypot(ax, az) < Math.hypot(this.vel.x, this.vel.z) * 0.5) {
        this.vel.x = ax;
        this.vel.z = az;
        this.speed = ax * s2 + az * c2;
      }
    }
    this.body.setNextKinematicTranslation(next);
    const wasGrounded = this.grounded;
    this.grounded = this.controller.computedGrounded();
    if (this.grounded && this.vy < 0) this.vy = 0;
    if (!this.grounded) this.airTime += dt;
    if (this.jumpStartY != null) {
      this.maxJumpHeight = Math.max(this.maxJumpHeight, next.y - this.jumpStartY);
      if (this.grounded && !wasGrounded) this.jumpStartY = null;
    }
    const groundY = this.site.height(next.x, next.z);
    if (next.y < groundY - 2) this.body.setTranslation({ x: next.x, y: groundY + 1.2, z: next.z }, true);
    this.placeRover(next, dt, turn);
    this.thrusting = Math.max(0, this.thrusting - dt);
    this.weather.update(this.camera.position, new Vector3(next.x, next.y - HALF_HEIGHT, next.z), this.yaw, this.speed, this.grounded, this.thrusting > 0);
    if (this.explorer === 'rover') audio.rover(this.speed, this.grounded, this.env.atmosphere);
    if (this.grounded && !wasGrounded && this.airTime > 0.4) audio.cue('land');
    if (this.grounded) this.airTime = 0;
  }

  /**
   * Walking on foot. Top walking and running speeds scale with gravity by Froude similarity
   * (walk ≈ √(0.25 g l), run ≈ √(2 g l) for leg length l): slow, loping steps on small worlds.
   */
  private walk(dt: number) {
    const k = this.keys;
    const g = this.site.gravity;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const vmax = run ? Math.min(4.5, Math.sqrt(2 * g * LEG)) : Math.min(1.6, Math.sqrt(0.25 * g * LEG));
    const sin = Math.sin(this.footYaw), cos = Math.cos(this.footYaw);
    let dx = sin * fwd + cos * side, dz = cos * fwd - sin * side;
    const l = Math.hypot(dx, dz);
    if (l > 0) {
      dx /= l;
      dz /= l;
    }
    if (this.scanning) dx = dz = 0;
    if (this.footGrounded && k.has('Space') && !this.scanning) {
      this.footVy = HUMAN_JUMP;
      this.footGrounded = false;
    }
    this.footVy -= g * dt;
    const control = this.footGrounded ? 1 : 0.35;
    const desired = { x: dx * vmax * dt * control, y: this.footVy * dt, z: dz * vmax * dt * control };
    this.footController.computeColliderMovement(this.footCollider, desired);
    const m = this.footController.computedMovement();
    const p = this.footBody.translation();
    const lim = PATCH_HALF - 2;
    const next = { x: Math.max(-lim, Math.min(lim, p.x + m.x)), y: p.y + m.y, z: Math.max(-lim, Math.min(lim, p.z + m.z)) };
    this.footBody.setNextKinematicTranslation(next);
    const was = this.footGrounded;
    this.footGrounded = this.footController.computedGrounded();
    if (this.footGrounded && this.footVy < 0) this.footVy = 0;
    if (this.footGrounded && !was) audio.cue('land');
    const groundY = this.site.height(next.x, next.z);
    if (next.y < groundY - 2) this.footBody.setTranslation({ x: next.x, y: groundY + FOOT_HALF + 0.2, z: next.z }, true);
    const moved = Math.hypot(m.x, m.z);
    if (this.footGrounded && moved > 0.001) {
      this.stepClock += moved;
      if (this.stepClock > (run ? 1.3 : 0.75)) {
        this.stepClock = 0;
        if (this.env.atmosphere) audio.cue('step');
      }
    }
  }

  /** Day and night: the star crosses the sky over the planet's (fictional) rotation period. */
  private advanceTime(dt: number) {
    const env = this.env;
    if (env.dayLengthHours != null) this.timeOfDay = (this.timeOfDay + dt / (env.dayLengthHours * SECONDS_PER_HOUR)) % 1;
    const d = sunDirectionAt(this.site, env, this.timeOfDay);
    this.sunDir.set(d[0], d[1], d[2]);
    const p = this.explorer === 'foot' ? this.footBody.translation() : this.body.translation();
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
    this.ambient.intensity = this.env.atmosphere ? 0.18 + 0.6 * day : 0.08 + 0.12 * day;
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

  /** Ground (or rock) height under a point, by a ray into the physics world. */
  private groundAt(x: number, z: number, from: number): number {
    const hit = this.world.castRay(new RAPIER.Ray({ x, y: from + 1.5, z }, { x: 0, y: -1, z: 0 }), 4, true, undefined, undefined, this.collider, undefined, (c) => c !== this.footCollider);
    return hit ? from + 1.5 - hit.timeOfImpact : this.site.height(x, z);
  }

  /**
   * Put the rover on the ground: the chassis frame follows the ground plane under it, each wheel
   * rides its own suspension over bumps and rocks, and the sprung body pitches and rolls with the
   * wheels and squats under acceleration. Wheels spin with the distance they roll.
   */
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
    root.computeWorldMatrix(true);
    const world = root.getWorldMatrix();
    const R = ROVER.wheelRadius;
    let front = 0, rear = 0, left = 0, rightSum = 0, mean = 0;
    const airborne = this.intro > 0 || !this.grounded;
    this.rover.wheels.forEach((w, i) => {
      const base = Vector3.TransformCoordinates(this.roverWheelBase[i], world);
      const ground = airborne ? -Infinity : this.groundAt(base.x, base.z, base.y);
      // Spring towards contact, limited by the suspension travel; droop fully in the air.
      const want = airborne ? -ROVER.travel : Math.max(-ROVER.travel, Math.min(ROVER.travel, ground + R - base.y));
      w.offset += (want - w.offset) * Math.min(1, dt * 14);
      w.mount.position.y = R + w.offset;
      const dist = this.speed * dt + w.side * turn * ROVER.halfTrack;
      w.pivot.rotation.x += dist / R;
      if (w.z > 0) front += w.offset;
      if (w.z < 0) rear += w.offset;
      if (w.side > 0) rightSum += w.offset;
      else left += w.offset;
      mean += w.offset;
    });
    const body = this.rover.body;
    const pitch = -Math.atan2((front - rear) / 2, ROVER.axles[2] - ROVER.axles[0]) * 0.8 - this.accel * 0.012;
    const roll = Math.atan2((rightSum - left) / 3, 2 * ROVER.halfTrack) * 0.8;
    body.position.y += (mean / 6 * 0.7 - body.position.y) * Math.min(1, dt * 10);
    body.rotation.x += (pitch - body.rotation.x) * Math.min(1, dt * 8);
    body.rotation.z += (roll - body.rotation.z) * Math.min(1, dt * 8);
    this.rover.head.rotation.y = this.mode === 'mast' && this.explorer === 'rover' ? this.camYaw : Math.sin(performance.now() / 2600) * 0.35;
  }

  private placeCamera(dt: number) {
    const p = this.body.translation();
    if (this.explorer === 'rover' && this.mode === 'mast' && this.blend === 0) {
      // The rover's own camera on top of the mast.
      const head = this.rover.head.getAbsolutePosition();
      const a = this.yaw + this.camYaw;
      const pitch = this.camPitch - 0.32;
      this.camera.position.copyFrom(head).addInPlaceFromFloats(Math.sin(a) * 0.2, 0.05, Math.cos(a) * 0.2);
      this.camera.setTarget(this.camera.position.add(new Vector3(Math.sin(a) * Math.cos(pitch), -Math.sin(pitch), Math.cos(a) * Math.cos(pitch))));
      this.camInit = false;
      return;
    }
    // Chase camera: swings back behind the rover once the player stops looking around.
    if (this.explorer === 'rover' && Math.abs(this.speed) > 1 && this.elapsed - this.lastLook > 2.5) {
      this.camYaw *= 1 - Math.min(1, dt * 1.2);
      this.camPitch += (0.22 - this.camPitch) * Math.min(1, dt * 0.8);
    }
    const a = this.yaw + this.camYaw;
    const chaseTarget = new Vector3(p.x + Math.sin(a) * 3, p.y + 1.4, p.z + Math.cos(a) * 3);
    const chase = new Vector3(
      p.x - Math.sin(a) * Math.cos(this.camPitch) * this.camDist,
      p.y + 0.6 + Math.sin(this.camPitch) * this.camDist,
      p.z - Math.cos(a) * Math.cos(this.camPitch) * this.camDist,
    );
    const floor = this.site.height(chase.x, chase.z) + 0.6;
    if (chase.y < floor) chase.y = floor;
    if (!this.camInit) {
      this.camPos.copyFrom(chase);
      this.camTarget.copyFrom(chaseTarget);
      this.camInit = true;
    } else {
      Vector3.LerpToRef(this.camPos, chase, Math.min(1, dt * 6), this.camPos);
      Vector3.LerpToRef(this.camTarget, chaseTarget, Math.min(1, dt * 8), this.camTarget);
    }
    let pos = this.camPos, tgt = this.camTarget;
    if (this.blend > 0) {
      const f = this.footBody.translation();
      const bob = this.footGrounded ? Math.sin(this.stepClock * Math.PI * 2 / 0.75) * 0.025 : 0;
      const eye = new Vector3(f.x, f.y - FOOT_HALF + EYE + bob, f.z);
      const look = eye.add(new Vector3(Math.sin(this.footYaw) * Math.cos(this.footPitch), -Math.sin(this.footPitch), Math.cos(this.footYaw) * Math.cos(this.footPitch)));
      const e = this.blend * this.blend * (3 - 2 * this.blend);
      pos = Vector3.Lerp(pos, eye, e);
      tgt = Vector3.Lerp(tgt, look, e);
    }
    this.camera.position.copyFrom(pos);
    this.camera.setTarget(tgt);
    // A slightly wider view at speed.
    const fovWant = this.explorer === 'foot' ? 1.15 : 1.0 + Math.min(0.12, Math.abs(this.speed) * 0.015);
    this.camera.fov += (fovWant - this.camera.fov) * Math.min(1, dt * 3);
  }

  /** Start a scan of the nearest animal, or else the nearest sample, in range. */
  scan() {
    if (this.scanning || this.intro > 0) return;
    const c = this.creatureNear(30);
    const meshes: AbstractMesh[] = [];
    if (c && this.life) {
      const hit = this.life.nearest(this.observer().x, this.observer().z, 30)!;
      meshes.push(...hit.meshes);
      const node = hit.node;
      const size = Math.max(0.6, c.spec.length * node.scaling.x);
      this.scanning = { t: 0, start: performance.now(), target: { kind: 'creature', spec: c.spec }, at: () => node.getAbsolutePosition().add(new Vector3(0, size * 0.25, 0)), size, meshes };
    } else if (this.nearest) {
      const s = this.nearest;
      const mesh = this.sampleMeshes.get(s.id);
      if (mesh) meshes.push(mesh);
      const at = new Vector3(s.x, this.site.height(s.x, s.z) + 0.3, s.z);
      this.scanning = { t: 0, start: performance.now(), target: { kind: 'sample', sample: s }, at: () => at, size: 0.9, meshes };
    } else {
      this.onScanMiss();
      return;
    }
    audio.cue('scan');
  }

  private observer() {
    return this.explorer === 'foot' ? this.footBody.translation() : this.body.translation();
  }

  private updateScan(dt: number) {
    if (this.glow) {
      this.glow.t += dt;
      if (this.glow.t > 2.2) {
        for (const m of this.glow.meshes) if (m instanceof Mesh) this.highlight?.removeMesh(m);
        this.glow = null;
      }
    }
    const s = this.scanning;
    if (!s) return;
    // Wall-clock time, so a scan takes the same time at any frame rate.
    s.t = (performance.now() - s.start) / 1000;
    const target = s.at();
    const from = this.explorer === 'foot' ? this.camera.position.add(new Vector3(0, -0.35, 0)) : this.rover.emitter.getAbsolutePosition();
    const d = target.subtract(from);
    const len = d.length();
    this.beam.isVisible = true;
    this.beam.scaling.set(Math.max(0.3, s.size * 0.6), len, Math.max(0.3, s.size * 0.6));
    this.beam.position.copyFrom(from.add(d.scale(0.5)));
    const dir = d.normalize();
    // Point the cylinder's +y axis along the beam.
    const axis = Vector3.Cross(Vector3.Up(), dir);
    const ang = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(Vector3.Up(), dir))));
    this.beam.rotationQuaternion = axis.lengthSquared() > 1e-8 ? Quaternion.RotationAxis(axis.normalize(), ang) : Quaternion.Identity();
    const f = Math.min(1, s.t / SCAN_SECONDS);
    (this.beam.material as StandardMaterial).alpha = 0.18 + 0.2 * Math.sin(s.t * 30) ** 2;
    // The ring sweeps up over the target, then back down.
    this.scanRing.isVisible = true;
    this.scanRing.scaling.setAll(s.size * 1.6);
    const sweep = Math.sin(f * Math.PI);
    this.scanRing.position.set(target.x, target.y - s.size * 0.4 + sweep * s.size * 0.9, target.z);
    if (s.t >= SCAN_SECONDS) {
      this.beam.isVisible = false;
      this.scanRing.isVisible = false;
      this.scanning = null;
      // Mark the discovery: a glow on the scanned object.
      if (this.highlight) {
        for (const m of s.meshes) if (m instanceof Mesh) this.highlight.addMesh(m, new Color3(0.4, 0.9, 1));
        this.glow = { meshes: s.meshes, t: 0 };
      }
      this.onScanned(s.target);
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
    const f = this.footBody.translation();
    return {
      x: p.x, y: p.y, z: p.z, grounded: this.grounded, maxJumpHeight: this.maxJumpHeight, yaw: this.yaw, speed: this.speed, mode: this.mode, intro: this.intro,
      timeOfDay: this.timeOfDay, weather: this.env.weather, explorer: this.explorer, foot: { x: f.x, y: f.y, z: f.z, grounded: this.footGrounded },
      suspension: this.rover.wheels.map((w) => w.offset), landforms: this.forms.kinds, generatedRover: this.generatedRover,
    };
  }

  /** Test hook: the animals on the surface. */
  animals() {
    return this.life?.fauna.states() ?? [];
  }

  /** Skip the landing sequence (tests and impatient players). */
  skipIntro() {
    this.intro = Math.min(this.intro, 0.01);
  }

  press(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  /** The closest animal within `range` metres of the rover or the explorer. */
  creatureNear(range = 30): { spec: CreatureSpec; distance: number } | null {
    if (!this.life) return null;
    const p = this.observer();
    const n = this.life.nearest(p.x, p.z, range);
    return n ? { spec: n.spec, distance: n.distance } : null;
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

