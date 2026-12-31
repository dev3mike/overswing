import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeSky, inAir, setAir, sunDirection } from './atmosphere';
import { SEAT_HEIGHT, type City } from './cities';
import { facadeMaterial } from './facade';
import { Flyers } from './flyers';
import { beam } from './geometry';
import { groundMaterial, PARK, PLAZA } from './ground';
import { empireBlocks, LANDMARKS, type Block } from './landmarks';
import { treeGeometry, treeMaterial } from './plants';
import { seeded } from './random';
import { Weather } from './weather';

/** Distance from the path to each side of the frame the chains hang from. */
const GANTRY_X = 27;

/** How much to draw, set lower on phones. */
export interface Detail {
  skyWidth: number;
  shadowSize: number;
  cityRadius: number;
  /** Share of trees and cars to draw. */
  crowd: number;
}

/** A whole city: sky, light, ground, buildings, tower, trees, traffic and what flies. The path runs along z, with the tower ahead at -z. */
export class World {
  readonly scene = new THREE.Scene();
  readonly sky: THREE.WebGLRenderTarget;
  readonly environment: THREE.WebGLRenderTarget;
  /** Falls around the rider, so it is drawn with the rider and not with the city. */
  readonly weather: Weather | null = null;
  readonly flyers: Flyers;
  /** The same for a city on every visit, as long as everything asks for its numbers in the same order. */
  private readonly random: () => number;

  constructor(
    renderer: THREE.WebGLRenderer,
    readonly city: City,
    private readonly detail: Detail,
  ) {
    if (city.weather) this.weather = new Weather(city.weather, Math.round(2600 * detail.crowd), city.sky.night);
    this.random = seeded(city.id.length * 7919 + city.height);
    setAir(city);
    this.sky = bakeSky(renderer, city, detail.skyWidth);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.environment = pmrem.fromEquirectangular(this.sky.texture);
    pmrem.dispose();

    this.scene.background = this.sky.texture;
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = city.ambient;

    this.addSun();
    this.addGround();
    this.addBuildings();
    this.scene.add(LANDMARKS[city.landmark].build(this.landmarkZ, city));
    this.addTrees();
    this.addCars();
    this.addLamps();
    this.addGantry();
    this.flyers = new Flyers(city, this.landmarkZ);
    this.scene.add(this.flyers.group);
  }

  get landmarkZ(): number {
    return -(this.city.height + 170 + LANDMARKS[this.city.landmark].footprint[1]);
  }

  dispose(): void {
    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight) object.dispose();
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    this.weather?.dispose();
    this.sky.dispose();
    this.environment.dispose();
  }

  /** Whether something this far from the middle would stand in the river. */
  private inWater(x: number, margin = 0): boolean {
    const { water } = this.city;
    return !!water && x * water.side > water.from - margin && x * water.side < water.to + margin;
  }

  private addSun(): void {
    const { sun, height } = this.city;
    const light = new THREE.DirectionalLight(sun.color, sun.intensity);
    const reach = height * 1.25 + 420;
    light.position.copy(sunDirection(sun.azimuth, sun.lightElevation)).multiplyScalar(reach * 2);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(this.detail.shadowSize);
    Object.assign(light.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 });
    light.shadow.normalBias = (reach / this.detail.shadowSize) * 3;
    // The city does not move, so its shadows are drawn once.
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    this.scene.add(light);
  }

  private addGround(): void {
    const material = groundMaterial(this.city, this.landmarkZ, this.detail.cityRadius);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(44000, 44000).rotateX(-Math.PI / 2), material);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private addBuildings(): void {
    const { city, random } = this;
    const { blocks, buildings: style, height } = city;
    const radius = this.detail.cityRadius;
    const street = blocks.road * 0.72;
    const { footprint } = LANDMARKS[city.landmark];
    const boxes: (Block & { color: THREE.Color; seed: number })[] = [];
    const clutter: Block[] = [];
    const tanks: Block[] = [];
    const palette = style.colors.map((c) => new THREE.Color(c));

    /** Puts up one building, with things on its roof when it is near enough to see them. */
    const place = (x: number, z: number, w: number, d: number, distance: number) => {
      // Tall buildings stand in clusters, and never close enough to hide the tower.
      const nearTower = Math.abs(x) < 420 && Math.abs(z - this.landmarkZ) < 320;
      const cluster = 0.35 + 1.3 * Math.sin(x * 0.0031 + 1.7) ** 2 * Math.sin(z * 0.0027 + 0.6) ** 2;
      let h = style.low + (style.high - style.low) * random() ** 2.1;
      if (random() < style.tallShare * cluster) h = style.high + (style.tallest - style.high) * random() ** 1.4;
      if (nearTower) h = Math.min(h, height * 0.32);
      const color = palette[Math.floor(random() * palette.length)]!.clone().multiplyScalar(0.8 + 0.35 * random());
      const seed = random();
      const add = (y: number, bh: number, scale: number) =>
        boxes.push({ x, y, z, w: w * scale, h: bh, d: d * scale, color, seed });
      let roof = h;
      let top = 1;
      if (style.setbacks && h > 60) {
        add(0, h * 0.5, 1);
        add(h * 0.5, h * 0.3, 0.78);
        add(h * 0.8, h * 0.2, 0.52);
        top = 0.52;
      } else {
        add(0, h, 1);
      }
      if (distance > height * 1.5 + 300) return;
      const pieces = 1 + Math.floor(random() * 3);
      for (let i = 0; i < pieces; i++) {
        const cw = (2 + random() * 5) * Math.min(1, (w * top) / 18);
        const cd = (2 + random() * 5) * Math.min(1, (d * top) / 18);
        const cx = x + (random() - 0.5) * (w * top - cw - 2);
        const cz = z + (random() - 0.5) * (d * top - cd - 2);
        clutter.push({ x: cx, y: roof, z: cz, w: cw, h: 1.2 + random() * 3, d: cd });
      }
      if (style.waterTanks && random() < 0.4) {
        const cx = x + (random() - 0.5) * w * top * 0.5;
        tanks.push({ x: cx, y: roof, z: z + (random() - 0.5) * d * top * 0.5, w: 3.6, h: 6.5, d: 3.6 });
      }
    };

    const columns = Math.ceil(radius / blocks.x);
    const rows = Math.ceil(radius / blocks.z);
    for (const side of [-1, 1]) {
      for (let i = 0; i < columns; i++) {
        for (let j = -rows; j < rows; j++) {
          const w = blocks.x - blocks.road;
          const d = blocks.z - street;
          const left = PARK + blocks.road + i * blocks.x;
          const near = j * blocks.z + street;
          const centre = [side * (left + w / 2), near + d / 2] as const;
          const distance = Math.hypot(...centre);
          if (distance > radius) continue;
          // Far away, fewer and larger buildings look the same.
          const far = distance > height * 2 + 700;
          const nx = far ? Math.ceil(blocks.lots[0] / 2) : blocks.lots[0];
          const nz = far ? Math.ceil(blocks.lots[1] / 2) : blocks.lots[1];
          for (let a = 0; a < nx; a++) {
            for (let b = 0; b < nz; b++) {
              if (style.courtyard && a === 1 && b === 1 && !far) continue;
              const lotW = (w - 5) / nx;
              const lotD = (d - 5) / nz;
              const x = side * (left + 2.5 + lotW * (a + 0.5));
              const z = near + 2.5 + lotD * (b + 0.5);
              const inPlaza = Math.abs(x) - lotW / 2 < footprint[0] + PLAZA && Math.abs(z - this.landmarkZ) - lotD / 2 < footprint[1] + PLAZA;
              if (inPlaza) continue;
              if (this.inWater(x, lotW / 2 + 9)) continue;
              const gap = style.courtyard ? 0.2 : 1 + random() * 3;
              place(x, z, lotW - gap, lotD - gap, distance);
            }
          }
        }
      }
    }
    if (city.landmark === 'empire') {
      const stone = new THREE.Color('#bda98e');
      for (const block of empireBlocks(this.landmarkZ)) boxes.push({ ...block, color: stone, seed: 0.31 });
    }

    const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from(boxes, (b) => b.seed), 1));
    const mesh = this.instances(geometry, facadeMaterial(style), boxes);
    boxes.forEach((b, i) => mesh.setColorAt(i, b.color));

    const plain = inAir(new THREE.MeshStandardMaterial({ color: style.roofs[3], roughness: 0.9 }), 'plain');
    this.instances(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), plain, clutter);
    if (tanks.length) {
      const tank = mergeGeometries([
        new THREE.CylinderGeometry(0.5, 0.5, 0.55, 10).translate(0, 0.5, 0),
        new THREE.ConeGeometry(0.54, 0.22, 10).translate(0, 0.88, 0),
        new THREE.CylinderGeometry(0.4, 0.4, 0.24, 4).translate(0, 0.12, 0),
      ]);
      this.instances(tank, inAir(new THREE.MeshStandardMaterial({ color: '#6b4a33', roughness: 0.95 }), 'plain'), tanks);
    }
  }

  /** Draws one shape many times, stretched to each block. */
  private instances(geometry: THREE.BufferGeometry, material: THREE.Material, blocks: Block[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, blocks.length);
    const matrix = new THREE.Matrix4();
    blocks.forEach((b, i) => mesh.setMatrixAt(i, matrix.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z)));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  private addTrees(): void {
    const { city, random } = this;
    const count = Math.round(city.trees.count * this.detail.crowd);
    const mesh = new THREE.InstancedMesh(treeGeometry(city.trees.kind, random), treeMaterial(city.trees.kind), count);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const leaf = new THREE.Color(city.trees.color);
    const reach = -this.landmarkZ - 30;
    for (let i = 0; i < count; i++) {
      const size = 0.75 + random() * 0.65;
      const side = random() < 0.5 ? -1 : 1;
      // Some trees line the path, the rest are scattered.
      const lined = i % 3 === 0;
      const x = side * (lined ? 9.5 + random() * 1.5 : 13 + random() * (PARK - 18));
      const z = lined ? Math.round(((random() * 2 - 1) * reach) / 9) * 9 : (random() * 2 - 1) * reach;
      turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, random() * 6.28);
      matrix.compose(new THREE.Vector3(x, 0, z), turn, new THREE.Vector3(size, size * (0.85 + random() * 0.35), size));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, leaf.clone().multiplyScalar(0.7 + random() * 0.65).offsetHSL((random() - 0.5) * 0.05, 0, 0));
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  private addCars(): void {
    const { city, random } = this;
    const count = Math.round(1500 * this.detail.crowd);
    const range = Math.min(this.detail.cityRadius * 1.6, Math.max(city.height * 4, 2200));
    const geometry = mergeGeometries([
      new THREE.BoxGeometry(1.9, 0.8, 4.6).translate(0, 0.75, 0),
      new THREE.BoxGeometry(1.6, 0.65, 2.4).translate(0, 1.45, 0.2),
    ]);
    const offsets = new Float32Array(count);
    const speeds = new Float32Array(count);
    const material = inAir(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }), 'car', {
      uniforms: { range: { value: range } },
      vertexHead: 'attribute float offset; attribute float pace; uniform float range; varying vec3 vCar;',
      vertexBody: 'vCar = position; transformed.z -= mod(offset + time * pace, range) - range * 0.5;',
      fragmentHead: 'varying vec3 vCar;',
      color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), step(1.16, vCar.y) * step(vCar.y, 1.7));',
      emissive: /* glsl */ `
        float lampRow = step(0.55, vCar.y) * step(vCar.y, 1.0) * step(0.45, abs(vCar.x));
        vec3 lamps = step(2.28, vCar.z) * vec3(1.0, 0.03, 0.02) + step(vCar.z, -2.28) * vec3(1.0, 0.86, 0.62);
        totalEmissiveRadiance += lamps * lampRow * mix(0.8, 5.0, night);`,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const matrix = new THREE.Matrix4();
    // Two in seven are taxis.
    const paints = ['#e8b21c', '#e8b21c', '#d9d9d6', '#1c1d20', '#7d8288', '#8c1f1a', '#29435f'].map((c) => new THREE.Color(c));
    const { x: pitch, road } = city.blocks;
    for (let i = 0; i < count; i++) {
      const lane = Math.floor(random() * 4);
      let side = random() < 0.5 ? -1 : 1;
      let avenue = Math.floor(random() ** 1.7 * 7);
      // Avenues that would be under water send their traffic to the other bank.
      if (this.inWater(side * (PARK + avenue * pitch + road / 2), road)) side = -side;
      const away = lane < 2;
      matrix.makeRotationY(away ? 0 : Math.PI);
      matrix.setPosition(side * (PARK + avenue * pitch + (road * (lane + 0.5)) / 4), 0, 0);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, paints[Math.floor(random() * paints.length)]!);
      offsets[i] = random() * range;
      speeds[i] = 9 + lane * 1.5 + random() * 0.8;
    }
    geometry.setAttribute('offset', new THREE.InstancedBufferAttribute(offsets, 1));
    geometry.setAttribute('pace', new THREE.InstancedBufferAttribute(speeds, 1));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  private addLamps(): void {
    const geometry = mergeGeometries([
      new THREE.CylinderGeometry(0.06, 0.1, 4, 6).translate(0, 2, 0),
      new THREE.SphereGeometry(0.3, 10, 8).translate(0, 4.2, 0),
    ]);
    const material = inAir(new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.6 }), 'lamp', {
      vertexHead: 'varying float vUp;',
      vertexBody: 'vUp = position.y;',
      fragmentHead: 'varying float vUp;',
      emissive: 'totalEmissiveRadiance += step(3.92, vUp) * vec3(1.0, 0.7, 0.4) * mix(0.5, 6.0, night);',
    });
    const spots: Block[] = [];
    for (let z = -13 - 26 * 14; z < 26 * 14; z += 26) {
      for (const x of [-6, 6]) spots.push({ x, y: 0, z, w: 1, h: 1, d: 1 });
    }
    this.instances(geometry, material, spots);
  }

  /** The frame the chains hang from. */
  private addGantry(): void {
    const top = this.city.height + SEAT_HEIGHT;
    const spread = this.city.height * 0.2;
    const width = THREE.MathUtils.clamp(this.city.height * 0.011, 3.6, 7);
    const parts: THREE.BufferGeometry[] = [];
    const bar = (...ends: Parameters<typeof beam>) => parts.push(beam(...ends));
    for (const x of [-GANTRY_X, GANTRY_X]) {
      for (const dir of [-1, 1]) bar(new THREE.Vector3(x, -2, dir * spread), new THREE.Vector3(x, top + 1, 0), width);
      for (const level of [0.3, 0.6, 0.82]) {
        const half = spread * (1 - level);
        bar(new THREE.Vector3(x, top * level, -half), new THREE.Vector3(x, top * level, half), width * 0.6);
      }
    }
    bar(new THREE.Vector3(-GANTRY_X - 5, top, 0), new THREE.Vector3(GANTRY_X + 5, top, 0), width * 0.9);
    const paint = inAir(new THREE.MeshStandardMaterial({ color: '#f2a413', roughness: 0.45, metalness: 0.1 }), 'plain');
    const mesh = new THREE.Mesh(mergeGeometries(parts), paint);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }
}
