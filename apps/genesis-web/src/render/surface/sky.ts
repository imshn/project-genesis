import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Scene } from '@babylonjs/core/scene';
import type { LandingSite, SiteEnvironment } from '@genesis/adventure';
import { starTexture, cloudTexture } from './textures.ts';

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Sky: a vertex-coloured dome over a star sphere. With an atmosphere the dome is opaque by day
 * (Rayleigh-tinted, brighter towards the horizon, with forward Mie glow around the star and warm
 * light at low sun) and fades out at night to reveal the stars. Without an atmosphere the sky is
 * black at noon, as on the Moon, and only the star's own glare shows.
 */
export class Sky {
  private readonly dome: Mesh;
  private readonly stars: Mesh;
  private readonly sun: Mesh;
  private readonly clouds: Mesh | null;
  private readonly cloudMat: StandardMaterial | null;
  private readonly base: number[];
  private readonly colors: Float32Array;
  private lastSun = new Vector3(0, -2, 0);
  /** 0 at night, 1 in full daylight. */
  daylight = 1;
  readonly starColor: Color3;

  constructor(scene: Scene, private readonly site: LandingSite, private readonly env: SiteEnvironment, starCount: number, starColor: Color3) {
    this.starColor = starColor;
    this.stars = CreateSphere('star-sphere', { diameter: 7000, segments: 16, sideOrientation: Mesh.BACKSIDE }, scene);
    const sm = new StandardMaterial('star-sphere-mat', scene);
    sm.emissiveTexture = starTexture(scene, starCount, 17);
    sm.diffuseColor = Color3.Black();
    sm.specularColor = Color3.Black();
    sm.disableLighting = true;
    sm.fogEnabled = false;
    this.stars.material = sm;
    this.stars.infiniteDistance = true;
    this.stars.applyFog = false;

    this.dome = CreateSphere('sky-dome', { diameter: 6400, segments: 24, sideOrientation: Mesh.BACKSIDE, updatable: true }, scene);
    const dm = new StandardMaterial('sky-dome-mat', scene);
    dm.diffuseColor = Color3.Black();
    dm.emissiveColor = Color3.White();
    dm.specularColor = Color3.Black();
    dm.disableLighting = true;
    dm.fogEnabled = false;
    dm.backFaceCulling = false;
    this.dome.material = dm;
    this.dome.infiniteDistance = true;
    this.dome.hasVertexAlpha = true;
    this.dome.applyFog = false;
    const pos = this.dome.getVerticesData(VertexBuffer.PositionKind)!;
    this.base = Array.from(pos);
    this.colors = new Float32Array((pos.length / 3) * 4);
    this.dome.setVerticesData(VertexBuffer.ColorKind, this.colors, true);

    // The star's disc at its true angular size (floored at 0.3° so dim distant stars stay visible).
    const ang = (Math.max(0.3, site.starAngularDiameterDeg) * Math.PI) / 180;
    this.sun = CreateDisc('star', { radius: Math.tan(ang / 2) * 3000, tessellation: 48 }, scene);
    this.sun.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const sunMat = new StandardMaterial('star-mat', scene);
    sunMat.emissiveColor = starColor.scale(1.6);
    sunMat.disableLighting = true;
    sunMat.fogEnabled = false;
    this.sun.material = sunMat;
    this.sun.infiniteDistance = true;
    this.sun.applyFog = false;

    if (env.clouds > 0.05) {
      this.clouds = CreateGround('clouds', { width: 5000, height: 5000 }, scene);
      this.clouds.position.y = 450;
      const cm = (this.cloudMat = new StandardMaterial('clouds-mat', scene));
      const tex = cloudTexture(scene, env.clouds, 5);
      tex.uScale = tex.vScale = 4;
      cm.diffuseTexture = tex;
      cm.opacityTexture = tex;
      cm.useAlphaFromDiffuseTexture = true;
      cm.backFaceCulling = false;
      cm.disableLighting = true;
      cm.specularColor = Color3.Black();
      this.clouds.material = cm;
    } else {
      this.clouds = null;
      this.cloudMat = null;
    }
  }

  /** Recompute sky colours when the star has moved; move clouds with the wind. */
  update(sunDir: Vector3, camera: Vector3, t: number) {
    const s = sunDir;
    this.sun.position.copyFrom(s.scale(3000));
    this.daylight = this.env.atmosphere ? smooth(-0.12, 0.18, s.y) : s.y > -0.02 ? 1 : 0;
    if (this.clouds && this.cloudMat) {
      this.clouds.position.x = camera.x;
      this.clouds.position.z = camera.z;
      const tex = this.cloudMat.diffuseTexture as unknown as { uOffset: number; vOffset: number };
      tex.uOffset = (t * 0.004 * this.env.wind + camera.x / 1250) % 1;
      tex.vOffset = (t * 0.0025 * this.env.wind + camera.z / 1250) % 1;
      const d = 0.15 + 0.85 * this.daylight;
      const warm = smooth(0.35, 0.05, Math.abs(s.y)) * this.daylight;
      this.cloudMat.emissiveColor = new Color3(d * (0.95 + 0.1 * warm), d * (0.95 - 0.15 * warm), d * (0.97 - 0.3 * warm));
    }
    if (Vector3.DistanceSquared(s, this.lastSun) < 1e-5) return;
    this.lastSun.copyFrom(s);
    const [sr, sg, sb] = this.site.skyColor;
    const sc = this.starColor;
    const atm = this.env.atmosphere;
    const day = this.daylight;
    const sunset = atm ? smooth(0.4, 0.0, Math.abs(s.y)) : 0;
    const haze = this.env.weather === 'dust' ? 0.6 : this.env.weather === 'ash' || this.env.weather === 'haze' ? 0.5 : this.env.weather === 'storm' || this.env.weather === 'rain' ? 0.45 : 0.15;
    const p = this.base;
    const c = this.colors;
    for (let i = 0, j = 0; i < p.length; i += 3, j += 4) {
      const l = Math.hypot(p[i], p[i + 1], p[i + 2]);
      const vx = p[i] / l, vy = p[i + 1] / l, vz = p[i + 2] / l;
      const cosA = Math.max(0, vx * s.x + vy * s.y + vz * s.z);
      const glow = Math.pow(cosA, 6) * 0.35 + Math.pow(cosA, 64) * 0.8 + Math.pow(cosA, 900) * 2;
      let r: number, g: number, b: number, a: number;
      if (atm) {
        const up = Math.max(0, vy);
        const horizon = Math.pow(1 - up, 3);
        // Zenith colour from the planet's Rayleigh tint, paling towards the horizon.
        r = sr * (1 - horizon) + (sr * 0.6 + 0.45) * horizon;
        g = sg * (1 - horizon) + (sg * 0.6 + 0.42) * horizon;
        b = sb * (1 - horizon) + (sb * 0.6 + 0.4) * horizon;
        // Haze greys the sky; sunsets redden it near the star's azimuth.
        r = r * (1 - haze * 0.5) + 0.55 * haze * 0.5;
        g = g * (1 - haze * 0.5) + 0.5 * haze * 0.5;
        b = b * (1 - haze * 0.5) + 0.45 * haze * 0.5;
        const az = Math.max(0, (vx * s.x + vz * s.z) / (Math.hypot(s.x, s.z) || 1));
        const redden = sunset * horizon * (0.35 + 0.65 * az);
        r = r * day + redden * 0.9 * day + glow * sc.r * day;
        g = g * day + redden * 0.35 * day + glow * sc.g * day;
        b = b * day + redden * 0.12 * day + glow * sc.b * day;
        if (vy < 0) {
          r *= 0.7;
          g *= 0.7;
          b *= 0.7;
        }
        a = Math.min(1, 0.04 + day * 1.1 + (vy < 0.05 ? 0.3 : 0));
      } else {
        r = glow * sc.r;
        g = glow * sc.g;
        b = glow * sc.b;
        a = Math.min(1, glow);
      }
      c[j] = r;
      c[j + 1] = g;
      c[j + 2] = b;
      c[j + 3] = a;
    }
    this.dome.updateVerticesData(VertexBuffer.ColorKind, c);
  }

  /** Colour for fog and the scene background. */
  fogColor(): Color3 {
    const [sr, sg, sb] = this.site.skyColor;
    const d = this.daylight;
    return new Color3((sr * 0.6 + 0.2) * d + 0.01, (sg * 0.6 + 0.2) * d + 0.012, (sb * 0.6 + 0.2) * d + 0.02);
  }
}
