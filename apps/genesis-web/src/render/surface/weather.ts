import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
import type { Scene } from '@babylonjs/core/scene';
import type { SiteEnvironment } from '@genesis/adventure';
import { softDot, streak } from './textures.ts';

/**
 * Weather and dust particles. Falling particles use the planet's own gravity; on airless worlds
 * rover dust flies on ballistic arcs and falls straight back because there is no air to hold it up.
 */
export class Weather {
  private readonly systems: ParticleSystem[] = [];
  private readonly box: ParticleSystem | null;
  readonly dust: ParticleSystem;
  private readonly thrust: ParticleSystem;
  private readonly windDir: Vector3;

  constructor(scene: Scene, private readonly env: SiteEnvironment, gravity: number, budget: number, groundColor: [number, number, number]) {
    const dot = softDot(scene);
    const angle = 1.3;
    this.windDir = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const w = env.wind;
    let box: ParticleSystem | null = null;
    const make = (name: string, capacity: number) => {
      const ps = new ParticleSystem(name, Math.max(10, Math.round(capacity)), scene);
      this.systems.push(ps);
      return ps;
    };
    const [gr, gg, gb] = groundColor;
    switch (env.weather) {
      case 'rain':
      case 'storm': {
        box = make('rain', budget);
        box.particleTexture = streak(scene);
        box.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
        box.minSize = 0.04;
        box.maxSize = 0.07;
        box.minScaleY = 9;
        box.maxScaleY = 14;
        box.color1 = new Color4(0.7, 0.8, 1, 0.55);
        box.color2 = new Color4(0.6, 0.7, 0.9, 0.4);
        box.colorDead = new Color4(0.6, 0.7, 0.9, 0);
        const fall = env.weather === 'storm' ? 14 : 9;
        box.direction1 = new Vector3(this.windDir.x * w * 4, -fall, this.windDir.z * w * 4);
        box.direction2 = box.direction1.scale(1.15);
        box.minLifeTime = box.maxLifeTime = 1.6;
        box.emitRate = budget / 1.6;
        break;
      }
      case 'snow': {
        box = make('snow', budget);
        box.particleTexture = dot;
        box.minSize = 0.05;
        box.maxSize = 0.14;
        box.color1 = new Color4(1, 1, 1, 0.9);
        box.color2 = new Color4(0.9, 0.95, 1, 0.7);
        box.colorDead = new Color4(1, 1, 1, 0);
        box.direction1 = new Vector3(this.windDir.x * w * 3 - 0.4, -1.2, this.windDir.z * w * 3 - 0.4);
        box.direction2 = new Vector3(this.windDir.x * w * 3 + 0.4, -0.8, this.windDir.z * w * 3 + 0.4);
        box.minLifeTime = box.maxLifeTime = 8;
        box.emitRate = budget / 8;
        break;
      }
      case 'dust': {
        box = make('dust-storm', budget);
        box.particleTexture = dot;
        box.minSize = 0.4;
        box.maxSize = 1.6;
        box.color1 = new Color4(gr * 1.1, gg, gb * 0.9, 0.18);
        box.color2 = new Color4(gr, gg * 0.9, gb * 0.8, 0.1);
        box.colorDead = new Color4(gr, gg, gb, 0);
        box.direction1 = this.windDir.scale(6 * w).add(new Vector3(0, -0.2, 0));
        box.direction2 = this.windDir.scale(9 * w).add(new Vector3(0, 0.4, 0));
        box.minLifeTime = box.maxLifeTime = 5;
        box.emitRate = budget / 5;
        break;
      }
      case 'ash': {
        box = make('ash', budget);
        box.particleTexture = dot;
        box.minSize = 0.05;
        box.maxSize = 0.12;
        box.color1 = new Color4(1, 0.45, 0.1, 1);
        box.color2 = new Color4(0.25, 0.22, 0.2, 0.9);
        box.colorDead = new Color4(0.1, 0.1, 0.1, 0);
        box.blendMode = ParticleSystem.BLENDMODE_ADD;
        box.direction1 = new Vector3(-0.3, 0.2, -0.3).add(this.windDir.scale(w));
        box.direction2 = new Vector3(0.3, 1.2, 0.3).add(this.windDir.scale(w * 2));
        box.minLifeTime = box.maxLifeTime = 6;
        box.emitRate = budget / 6;
        break;
      }
    }
    if (box) {
      box.minEmitBox = new Vector3(-30, -2, -30);
      box.maxEmitBox = new Vector3(30, 18, 30);
      box.emitter = new Vector3(0, 0, 0);
      box.updateSpeed = 1 / 60;
      box.start();
    }
    this.box = box;

    // Dust kicked up by the wheels: ballistic under the planet's gravity; air shortens its flight.
    const dust = (this.dust = make('wheel-dust', Math.min(600, budget / 2)));
    dust.particleTexture = dot;
    dust.emitter = new Vector3(0, 0, 0);
    dust.minEmitBox = new Vector3(-0.8, 0, -1);
    dust.maxEmitBox = new Vector3(0.8, 0.1, -0.6);
    dust.color1 = new Color4(gr * 0.9, gg * 0.85, gb * 0.8, 0.28);
    dust.color2 = new Color4(gr * 0.7, gg * 0.65, gb * 0.6, 0.18);
    dust.colorDead = new Color4(gr, gg, gb, 0);
    dust.minSize = 0.04;
    dust.maxSize = env.atmosphere ? 0.35 : 0.12;
    dust.direction1 = new Vector3(-0.6, 1.2, -1.5);
    dust.direction2 = new Vector3(0.6, 2.5, -0.5);
    dust.gravity = new Vector3(0, -gravity, 0);
    dust.minLifeTime = env.atmosphere ? 0.6 : 1.2;
    dust.maxLifeTime = env.atmosphere ? 1.4 : 2.2;
    dust.minEmitPower = 0.6;
    dust.maxEmitPower = 1.4;
    dust.emitRate = 0;
    dust.updateSpeed = 1 / 60;
    dust.start();

    // Retro-thruster plume for landing and hops.
    const thrust = (this.thrust = make('thrust', 400));
    thrust.particleTexture = dot;
    thrust.emitter = new Vector3(0, 0, 0);
    thrust.minEmitBox = new Vector3(-0.5, 0.2, -0.6);
    thrust.maxEmitBox = new Vector3(0.5, 0.3, 0.6);
    thrust.color1 = new Color4(0.6, 0.8, 1, 0.9);
    thrust.color2 = new Color4(1, 0.7, 0.4, 0.7);
    thrust.colorDead = new Color4(0.3, 0.3, 0.3, 0);
    thrust.blendMode = ParticleSystem.BLENDMODE_ADD;
    thrust.minSize = 0.15;
    thrust.maxSize = 0.45;
    thrust.direction1 = new Vector3(-0.4, -4, -0.4);
    thrust.direction2 = new Vector3(0.4, -7, 0.4);
    thrust.minLifeTime = 0.2;
    thrust.maxLifeTime = 0.5;
    thrust.emitRate = 0;
    thrust.updateSpeed = 1 / 60;
    thrust.start();
  }

  update(camera: Vector3, rover: Vector3, roverYaw: number, speed: number, grounded: boolean, thrusting: boolean) {
    if (this.box) (this.box.emitter as Vector3).copyFrom(camera);
    const e = this.dust.emitter as Vector3;
    e.copyFrom(rover);
    this.dust.worldOffset.set(0, 0, 0);
    // Rotate the emit box with the rover heading.
    const s = Math.sin(roverYaw), c = Math.cos(roverYaw);
    const back = -Math.sign(speed || 1);
    this.dust.direction1.set(-0.6 * c + back * 1.5 * s, 1.2, 0.6 * s + back * 1.5 * c);
    this.dust.direction2.set(0.6 * c + back * 0.5 * s, 2.5, -0.6 * s + back * 0.5 * c);
    this.dust.emitRate = grounded && this.env.material !== 'ice' ? Math.min(90, Math.abs(speed) * 12) : 0;
    (this.thrust.emitter as Vector3).copyFrom(rover);
    this.thrust.emitRate = thrusting ? 260 : 0;
  }

  dispose() {
    for (const s of this.systems) s.dispose();
  }
}
