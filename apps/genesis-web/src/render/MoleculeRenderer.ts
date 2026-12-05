import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { element, type MoleculeGeometry } from '@genesis/chemistry';

/** Three.js ball-and-stick viewer for the chemistry lab (CPK colours, van der Waals-scaled balls). */
export class MoleculeRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private readonly controls: OrbitControls;
  private readonly group = new THREE.Group();
  private frame = 0;
  private readonly resize: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.add(new THREE.HemisphereLight(0xdde8ff, 0x202030, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 6, 8);
    this.scene.add(key);
    this.scene.add(this.group);
    this.camera.position.set(0, 0, 9);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.2;
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
    const loop = () => {
      this.frame = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  private fit() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  show(g: MoleculeGeometry) {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
    const p = g.positions;
    const at = (i: number) => new THREE.Vector3(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
    let radius = 1;
    g.spec.atoms.forEach((sym, i) => {
      const e = element(sym);
      const r = ((e.vdwRadius ?? 150) / 100) * 0.32;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(r, 32, 24),
        new THREE.MeshStandardMaterial({ color: e.cpkColor ?? '#ff66cc', roughness: 0.35, metalness: 0.05 }),
      );
      mesh.position.copy(at(i));
      this.group.add(mesh);
      radius = Math.max(radius, at(i).length() + r);
    });
    const up = new THREE.Vector3(0, 1, 0);
    for (const [i, j, order] of g.spec.bonds) {
      const a = at(i);
      const b = at(j);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const n = order >= 3 ? 3 : order >= 2 ? 2 : 1;
      const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.clone().normalize().dot(up)) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      for (let k = 0; k < n; k++) {
        const offset = side.clone().multiplyScalar((k - (n - 1) / 2) * 0.16);
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(n > 1 ? 0.055 : 0.08, n > 1 ? 0.055 : 0.08, len, 12),
          new THREE.MeshStandardMaterial({ color: order === 1.5 ? 0xb8a0ff : 0xc8d0e0, roughness: 0.5 }),
        );
        cyl.position.copy(a.clone().add(b).multiplyScalar(0.5).add(offset));
        cyl.quaternion.setFromUnitVectors(up, dir.clone().normalize());
        this.group.add(cyl);
      }
    }
    this.camera.position.setLength(Math.max(5, radius * 3.2));
    this.controls.target.set(0, 0, 0);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
