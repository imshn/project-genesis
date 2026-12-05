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
import { registerCosmicWebShaders } from './cosmicWebShaders.ts';
import type { RendererKind } from './engine.ts';

const DISPLAY_SIZE = 100; // world units for the box side

export interface RenderInputs {
  growth: number;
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

  constructor(
    engine: AbstractEngine,
    kind: RendererKind,
    field: FieldPayload,
    private readonly inputs: () => RenderInputs,
  ) {
    registerCosmicWebShaders();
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
    attr(field.displacement, 'psi');
    attr(field.eigenvalues, 'lambda');
    this.particles.forcedInstanceCount = count;
    this.particles.alwaysSelectAsActiveMesh = true; // positions are computed on the GPU

    this.material = new ShaderMaterial(
      'cosmic-web-mat',
      this.scene,
      'cosmicWeb',
      {
        attributes: ['position', 'q', 'psi', 'lambda'],
        uniforms: ['view', 'projection', 'growth', 'boxSize', 'threshold', 'pointSize', 'displayScale', 'brightness'],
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

    this.scene.onBeforeRenderObservable.add(() => {
      const inp = this.inputs();
      this.material.setFloat('growth', inp.growth);
      this.material.setFloat('pointSize', inp.pointSize * this.cellDisplay * 0.5);
      // Additive blending: overlap per pixel grows ∝ n, so scale brightness by 32/n.
      this.material.setFloat('brightness', inp.brightness * Math.min(1, 32 / this.gridN));
      this.box.isVisible = inp.showBox;
    });
  }

  render(): void {
    this.scene.render();
  }

  dispose(): void {
    this.scene.dispose();
  }
}
