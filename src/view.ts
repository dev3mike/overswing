import * as THREE from 'three';
import { air, sunDirection } from './atmosphere';
import { SEAT_HEIGHT, type City } from './cities';
import { Pipeline } from './pipeline';
import { Rider } from './rider';
import { TOP_SPEED, type Ride } from './rules';
import { World, type Detail } from './world';

const small = matchMedia('(pointer: coarse)').matches;
const detail: Detail = small
  ? { skyWidth: 2048, shadowSize: 2048, cityRadius: 1900, crowd: 0.5 }
  : { skyWidth: 4096, shadowSize: 4096, cityRadius: 2800, crowd: 1 };

const portrait = () => innerHeight > innerWidth;
/** Field of view when the swing has no speed to widen it. */
const restingFov = () => (portrait() ? 84 : 68);
/** How far to move towards a target this frame, the same at any frame rate. */
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** The 3D view: the city, the rider and the cameras between them. */
export class View {
  readonly rider = new Rider();
  world!: World;
  /** Speed as shown, from 0 to 1. It follows the real speed smoothly. */
  rush = 0;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly pipeline: Pipeline;
  /** Two cameras in one place: `far` sees the city and `near` the rider, each with its own depth range. */
  private readonly far = new THREE.PerspectiveCamera(80, 1, 1, 30000);
  private readonly near = new THREE.PerspectiveCamera(80, 1, 0.05, 1000);
  /** Lights only the rider. The city has its own sun. */
  private readonly sun = new THREE.DirectionalLight();
  /** Street and window light from below, which is most of what lights a person in a city at night. */
  private readonly cityGlow = new THREE.HemisphereLight('#ffe9d2', '#ffb878', 0);
  /** 1 while waiting to start: looks up at the tower instead of down at the path. */
  private lookUp = 1;
  private quality = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
  private slowFrames = 0;
  private countedFrames = 0;
  private readonly tilt = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    // Checking each shader for errors makes the browser wait for it, which takes seconds on a phone's first visit.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;

    this.pipeline = new Pipeline(this.renderer, small ? 2 : 4);
    this.pipeline.riderScene.add(this.rider.pivot);

    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.1, far: 8 });
    sun.shadow.normalBias = 0.006;
    sun.shadow.radius = 3;
    this.pipeline.riderScene.add(sun, sun.target, this.cityGlow);

    addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** What the last frame cost, for development. */
  get info(): THREE.WebGLRenderer['info'] {
    return this.renderer.info;
  }

  /** Half the width of the view one metre ahead, at a turn. */
  get widthAtTurn(): number {
    return Math.tan(THREE.MathUtils.degToRad(restingFov() / 2)) * this.near.aspect;
  }

  setLoop(frame: ((now: number) => void) | null): void {
    this.renderer.setAnimationLoop(frame);
  }

  /** Replaces the city. The heavy work happens at once, so hide the view first. */
  buildCity(city: City): void {
    const { pipeline, rider, sun } = this;
    // Undefined the first time.
    const old = this.world as World | undefined;
    if (old?.weather) pipeline.riderScene.remove(old.weather.mesh);
    old?.dispose();

    this.world = new World(this.renderer, city, detail);
    if (this.world.weather) pipeline.riderScene.add(this.world.weather.mesh);
    rider.setChain(city.height, SEAT_HEIGHT);

    const { night } = city.sky;
    sun.color.set(city.sun.color);
    sun.intensity = city.sun.intensity * (night ? 1.8 : 0.85);
    this.cityGlow.intensity = night ? 1.1 : 0;
    pipeline.riderScene.environment = this.world.environment.texture;
    pipeline.riderScene.environmentIntensity = city.ambient * (night ? 1.1 : 1.05);
    pipeline.exposure = city.exposure;
  }

  /** Prepares all shaders, so the first frames do not stutter. */
  compile(): Promise<void> {
    return this.pipeline.compile(this.world.scene, this.far, this.near);
  }

  /** Back to the start of a ride. */
  reset(): void {
    this.rider.reset();
    this.pipeline.cut();
    this.world.flyers.reset();
  }

  /** `calm` leaves out blur, shake and the widening view. */
  draw(ride: Ride, angle: number, dt: number, seconds: number, calm: boolean): void {
    const { far, near, pipeline, rider, world } = this;
    const speed = Math.min(1, Math.abs(ride.speed) / TOP_SPEED);
    this.rush += (speed - this.rush) * ease(6, dt);
    this.lookUp += ((ride.phase === 'ready' ? 1 : 0) - this.lookUp) * ease(1.6, dt);

    rider.update(angle, ride.lean, speed, dt);
    this.placeCameras(ride.lean, seconds, calm);
    this.placeSun(world.city.sun);

    world.weather?.update(near.position, dt);
    world.flyers.update(near.position, dt);
    air.time.value = seconds;
    pipeline.shutter = calm ? 0 : 0.9;
    pipeline.rush = calm ? 0 : this.rush;
    this.renderer.info.reset();
    pipeline.render(world.scene, far, near, dt);
  }

  /** Lowers the resolution when a good share of recent frames ran long. */
  watchFrameRate(ms: number): void {
    this.countedFrames++;
    if (ms > 21) this.slowFrames++;
    if (this.countedFrames < 90) return;
    if (this.slowFrames > 45 && this.quality > 0.6) {
      this.quality = Math.max(0.6, this.quality * 0.85);
      this.resize();
    }
    this.slowFrames = this.countedFrames = 0;
  }

  /** Puts both cameras at the rider's eyes. */
  private placeCameras(lean: number, seconds: number, calm: boolean): void {
    const { far, near, rider, rush } = this;
    rider.pivot.updateMatrixWorld(true);
    rider.head.matrixWorld.decompose(near.position, near.quaternion, near.scale);
    const shake = calm ? 0 : 0.0075 * rush ** 2;
    this.euler.set(
      (portrait() ? -0.24 : -0.2) + 0.04 * lean + 0.3 * this.lookUp + shake * Math.sin(seconds * 47) + shake * 0.6 * Math.sin(seconds * 83),
      shake * Math.sin(seconds * 39 + 1),
      shake * 1.4 * Math.sin(seconds * 31 + 2),
    );
    near.quaternion.multiply(this.tilt.setFromEuler(this.euler));
    near.scale.setScalar(1);
    near.fov = restingFov() + (calm ? 0 : 13 * rush);
    far.fov = near.fov;
    far.position.copy(near.position);
    far.quaternion.copy(near.quaternion);
    // Further out when high up keeps distant roofs steady, but never so far that it cuts into birds or balloons.
    far.near = THREE.MathUtils.clamp(near.position.y * 0.12, 0.7, 2);
    for (const camera of [near, far]) {
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    }
  }

  /** Keeps the rider's sun aimed at their body, where its small shadow map is needed. */
  private placeSun({ azimuth, lightElevation }: City['sun']): void {
    const { near, rider, sun } = this;
    const body = new THREE.Vector3(0, -0.45, -0.55).applyQuaternion(rider.pivot.quaternion);
    sun.target.position.copy(near.position).add(body);
    sun.position.copy(sun.target.position).addScaledVector(sunDirection(azimuth, lightElevation), 4);
  }

  private resize(): void {
    this.renderer.setPixelRatio(this.quality);
    this.renderer.setSize(innerWidth, innerHeight, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.pipeline.resize(size.x, size.y);
    this.far.aspect = this.near.aspect = innerWidth / innerHeight;
  }
}
