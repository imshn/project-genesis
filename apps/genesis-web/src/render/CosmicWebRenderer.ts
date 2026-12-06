import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import '@babylonjs/core/Cameras/Inputs/arcRotateCameraPointersInput';
import '@babylonjs/core/Cameras/Inputs/arcRotateCameraMouseWheelInput';
import '@babylonjs/core/Behaviors/Cameras/autoRotationBehavior';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import { Scene } from '@babylonjs/core/scene';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { FieldPayload } from '../sim/protocol.ts';
import { registerCosmicWebShaders, registerGalaxyShaders } from './cosmicWebShaders.ts';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { galaxyMorphology, type GalaxySummary } from '@genesis/astrophysics';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { GRAPHICS, useSettings } from '../state/settings.ts';
import type { NBodyPayload } from '../sim/protocol.ts';
import type { RendererKind } from './engine.ts';

const DISPLAY_SIZE = 100; // world units for the box side

export interface RenderInputs {
  growth: number;
  scaleFactor: number;
  nbody: NBodyPayload | null;
  galaxies: readonly GalaxySummary[];
  selectedGalaxy: string | null;
  showGalaxies: boolean;
  pointSize: number;
  brightness: number;
  showBox: boolean;
}

/**
 * Babylon.js view of the shared universe state: one instanced billboard per Zel'dovich
 * particle. Holds no simulation state of its own; each frame it reads the latest growth
 * factor published by the simulation worker.
 */
export class CosmicWebRenderer {
  readonly scene: Scene;
  private material: ShaderMaterial;
  private particles: Mesh;
  private box: LinesMesh;
  private camera: ArcRotateCamera;
  private readonly cellDisplay: number;
  private readonly gridN: number;
  private galaxyMesh: Mesh;
  private galaxyList: readonly GalaxySummary[] = [];
  private galaxySelected: string | null = null;
  private galaxyBuffers: VertexBuffer[] = [];
  private readonly boxSize: number;
  private psiA: VertexBuffer;
  private psiB: VertexBuffer;
  private bufA: Float32Array;
  private bufB: Float32Array;
  private nbody: NBodyPayload | null | undefined = undefined;
  private bracket: [number, number] = [-1, -1];
  private readonly zeldovich: Float32Array;
  onPickGalaxy: (id: string | null) => void = () => {};

  constructor(
    engine: AbstractEngine,
    kind: RendererKind,
    field: FieldPayload,
    private readonly inputs: () => RenderInputs,
  ) {
    registerCosmicWebShaders();
    registerGalaxyShaders();
    this.boxSize = field.boxSize;
    this.scene = new Scene(engine);
    this.scene.clearColor = new Color4(0.012, 0.016, 0.035, 1);
    this.scene.skipPointerMovePicking = true;

    this.camera = new ArcRotateCamera('cam', -Math.PI / 3, Math.PI / 2.6, DISPLAY_SIZE * 2.3, Vector3.Zero(), this.scene);
    this.camera.fov = 0.7;
    this.camera.attachControl(engine.getRenderingCanvas()!, true);
    this.camera.lowerRadiusLimit = 10;
    this.camera.upperRadiusLimit = DISPLAY_SIZE * 6;
    this.camera.wheelDeltaPercentage = 0.01;
    this.camera.minZ = 0.1;
    this.camera.useAutoRotationBehavior = true;
    if (this.camera.autoRotationBehavior) this.camera.autoRotationBehavior.idleRotationSpeed = 0.05;

    const n = field.n;
    const count = n * n * n;
    this.cellDisplay = DISPLAY_SIZE / n;
    this.gridN = n;

    // Unit quad, instanced once per particle.
    this.particles = new Mesh('cosmic-web', this.scene);
    const quad = new VertexData();
    quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
    quad.indices = [0, 1, 2, 0, 2, 3];
    quad.applyToMesh(this.particles);
    const cell = field.boxSize / n;
    const q = new Float32Array(3 * count);
    for (let i = 0, idx = 0; i < n; i++)
      for (let j = 0; j < n; j++)
        for (let k = 0; k < n; k++, idx++) {
          q[3 * idx] = (i + 0.5) * cell;
          q[3 * idx + 1] = (j + 0.5) * cell;
          q[3 * idx + 2] = (k + 0.5) * cell;
        }
    const attr = (data: Float32Array, kindName: string) =>
      this.particles.setVerticesBuffer(new VertexBuffer(engine, data, kindName, { updatable: false, instanced: true, size: 3, stride: 3 }));
    attr(q, 'q');
    this.zeldovich = field.displacement;
    this.bufA = new Float32Array(3 * count);
    this.bufB = new Float32Array(3 * count);
    this.psiA = new VertexBuffer(engine, this.bufA, 'psi', { updatable: true, instanced: true, size: 3, stride: 3 });
    this.psiB = new VertexBuffer(engine, this.bufB, 'psiB', { updatable: true, instanced: true, size: 3, stride: 3 });
    this.particles.setVerticesBuffer(this.psiA);
    this.particles.setVerticesBuffer(this.psiB);
    attr(field.eigenvalues, 'lambda');
    this.particles.forcedInstanceCount = count;
    this.particles.alwaysSelectAsActiveMesh = true; // positions are computed on the GPU

    this.material = new ShaderMaterial(
      'cosmic-web-mat',
      this.scene,
      'cosmicWeb',
      {
        attributes: ['position', 'q', 'psi', 'psiB', 'lambda'],
        uniforms: ['view', 'projection', 'growth', 'gA', 'gB', 'boxSize', 'threshold', 'pointSize', 'displayScale', 'brightness'],
        needAlphaBlending: true,
        shaderLanguage: kind === 'WebGPU' ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
      },
    );
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.alphaMode = Constants.ALPHA_ONEONE;
    this.material.setFloat('boxSize', field.boxSize);
    this.material.setFloat('threshold', field.webThreshold);
    this.material.setFloat('displayScale', DISPLAY_SIZE / field.boxSize);
    this.particles.material = this.material;

    const h = DISPLAY_SIZE / 2;
    const c = [-h, h];
    const edges: Vector3[][] = [];
    for (const a of c) for (const b of c) {
      edges.push([new Vector3(-h, a, b), new Vector3(h, a, b)]);
      edges.push([new Vector3(a, -h, b), new Vector3(a, h, b)]);
      edges.push([new Vector3(a, b, -h), new Vector3(a, b, h)]);
    }
    this.box = CreateLineSystem('box', { lines: edges }, this.scene);
    this.box.color = new Color3(0.3, 0.42, 0.65);
    this.box.alpha = 0.45;
    this.box.isPickable = false;

    this.galaxyMesh = new Mesh('galaxies', this.scene);
    quad.applyToMesh(this.galaxyMesh);
    const gmat = new ShaderMaterial('galaxy-mat', this.scene, 'galaxyMarker', {
      attributes: ['position', 'center', 'style'],
      uniforms: ['view', 'projection'],
      needAlphaBlending: true,
      shaderLanguage: kind === 'WebGPU' ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    });
    gmat.backFaceCulling = false;
    gmat.disableDepthWrite = true;
    gmat.alphaMode = Constants.ALPHA_ONEONE;
    this.galaxyMesh.material = gmat;
    this.galaxyMesh.alwaysSelectAsActiveMesh = true;
    this.galaxyMesh.isVisible = false;

    const profile = GRAPHICS[useSettings.getState().graphics];
    if (profile.bloom) {
      const pipe = new DefaultRenderingPipeline('cosmic-post', true, this.scene, [this.camera]);
      pipe.bloomEnabled = true;
      pipe.bloomThreshold = 0.55;
      pipe.bloomWeight = 0.45;
      pipe.bloomKernel = 48;
      pipe.bloomScale = 0.5;
      pipe.fxaaEnabled = true;
    }

    this.scene.onPointerObservable.add((info) => {
      if (info.type !== PointerEventTypes.POINTERTAP) return;
      this.onPickGalaxy(this.pickGalaxy(this.scene.pointerX, this.scene.pointerY));
    });

    this.scene.onBeforeRenderObservable.add(() => {
      const inp = this.inputs();
      if (inp.galaxies !== this.galaxyList || inp.selectedGalaxy !== this.galaxySelected) this.updateGalaxies(inp.galaxies, inp.selectedGalaxy);
      this.galaxyMesh.isVisible = inp.showGalaxies && this.galaxyList.length > 0;
      this.material.setFloat('growth', inp.growth);
      this.placeParticles(inp);
      this.material.setFloat('pointSize', inp.pointSize * this.cellDisplay * 0.5);
      // Additive blending: overlap per pixel grows ∝ n, so scale brightness by 32/n.
      this.material.setFloat('brightness', inp.brightness * Math.min(1, 32 / this.gridN));
      this.box.isVisible = inp.showBox;
    });
  }

  /** Choose Zel'dovich or the two N-body snapshots around the current scale factor. */
  private placeParticles(inp: RenderInputs): void {
    if (inp.nbody !== this.nbody) {
      this.nbody = inp.nbody;
      this.bracket = [-1, -1];
      if (!this.nbody) {
        this.bufA.set(this.zeldovich);
        this.psiA.update(this.bufA);
      }
    }
    const t = this.nbody;
    if (!t) {
      this.material.setFloat('gA', inp.growth);
      this.material.setFloat('gB', 0);
      return;
    }
    const last = t.a.length - 1;
    const a = inp.scaleFactor;
    let i0 = 0, i1 = 0, w = 0, early = 1;
    if (a <= t.a[0]) early = Math.max(0, a / t.a[0]);
    else if (a >= t.a[last]) i0 = i1 = last;
    else {
      while (t.a[i0 + 1] < a) i0++;
      i1 = i0 + 1;
      w = Math.log(a / t.a[i0]) / Math.log(t.a[i1] / t.a[i0]);
    }
    const k = this.boxSize / this.gridN / t.scale;
    const load = (buf: Float32Array, vb: VertexBuffer, idx: number) => {
      const src = t.displacement[idx];
      for (let i = 0; i < src.length; i++) buf[i] = src[i] * k;
      vb.update(buf);
    };
    if (this.bracket[0] !== i0) load(this.bufA, this.psiA, i0);
    if (this.bracket[1] !== i1) load(this.bufB, this.psiB, i1);
    this.bracket = [i0, i1];
    this.material.setFloat('gA', early * (1 - w));
    this.material.setFloat('gB', early * w);
  }

  private toDisplay(p: readonly [number, number, number]): Vector3 {
    const k = DISPLAY_SIZE / this.boxSize;
    return new Vector3((p[0] - this.boxSize / 2) * k, (p[1] - this.boxSize / 2) * k, (p[2] - this.boxSize / 2) * k);
  }

  private updateGalaxies(list: readonly GalaxySummary[], selected: string | null): void {
    this.galaxyList = list;
    this.galaxySelected = selected;
    for (const b of this.galaxyBuffers) b.dispose();
    this.galaxyBuffers = [];
    if (!list.length) return;
    const centers = new Float32Array(list.length * 3);
    const style = new Float32Array(list.length * 4);
    list.forEach((g, i) => {
      const d = this.toDisplay(g.position);
      centers.set([d.x, d.y, d.z], 3 * i);
      const size = 0.8 + 0.45 * Math.max(0, Math.log10(Math.max(g.stellarMass, 1)) - 9);
      const m = galaxyMorphology(g.id, g.stellarMass);
      style.set([g.id === selected ? size * 2.2 : size, g.id === selected ? 1 : 0, m.kind === 'elliptical' ? 1 : 0, m.orientation], 4 * i);
    });
    const engine = this.scene.getEngine();
    const c = new VertexBuffer(engine, centers, 'center', { updatable: false, instanced: true, size: 3, stride: 3 });
    const s = new VertexBuffer(engine, style, 'style', { updatable: false, instanced: true, size: 4, stride: 4 });
    this.galaxyMesh.setVerticesBuffer(c);
    this.galaxyMesh.setVerticesBuffer(s);
    this.galaxyBuffers = [c, s];
    this.galaxyMesh.forcedInstanceCount = list.length;
  }

  /** Screen position (CSS px, canvas-relative) of a galaxy, or null when behind the camera. Used by tests. */
  galaxyScreenPosition(id: string): [number, number] | null {
    const g = this.galaxyList.find((x) => x.id === id);
    if (!g) return null;
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const scale = w / engine.getRenderingCanvasClientRect()!.width;
    const p = Vector3.Project(this.toDisplay(g.position), Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(w, h));
    return p.z < 0 || p.z > 1 ? null : [p.x / scale, p.y / scale];
  }

  /** CPU picking: nearest projected galaxy within 16 px of the pointer. */
  pickGalaxy(x: number, y: number): string | null {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth();
    const h = engine.getRenderHeight();
    const scaleX = w / engine.getRenderingCanvasClientRect()!.width;
    const vp = this.camera.viewport.toGlobal(w, h);
    const transform = this.scene.getTransformMatrix();
    let best: string | null = null;
    let bestD = 16 * scaleX;
    for (const g of this.galaxyList) {
      const p = Vector3.Project(this.toDisplay(g.position), Matrix.IdentityReadOnly, transform, vp);
      if (p.z < 0 || p.z > 1) continue;
      const d = Math.hypot(p.x - x * scaleX, p.y - y * scaleX);
      if (d < bestD) [best, bestD] = [g.id, d];
    }
    return best;
  }

  /** Cinematic dolly towards a galaxy; resolves when the camera arrives. */
  flyTo(id: string, ms = 1100): Promise<void> {
    const g = this.galaxyList.find((x) => x.id === id);
    if (!g) return Promise.resolve();
    const cam = this.camera;
    cam.useAutoRotationBehavior = false;
    const from = { t: cam.target.clone(), r: cam.radius, a: cam.alpha };
    const to = this.toDisplay(g.position);
    const start = performance.now();
    return new Promise((resolve) => {
      const obs = this.scene.onBeforeRenderObservable.add(() => {
        const u = Math.min(1, (performance.now() - start) / ms);
        const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
        cam.target = Vector3.Lerp(from.t, to, e);
        cam.radius = from.r + (2.5 - from.r) * e;
        cam.alpha = from.a + 0.6 * e;
        if (u >= 1) {
          this.scene.onBeforeRenderObservable.remove(obs);
          resolve();
        }
      });
    });
  }

  render(): void {
    this.scene.render();
  }

  dispose(): void {
    this.scene.dispose();
  }
}
