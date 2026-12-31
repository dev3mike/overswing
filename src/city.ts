import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeSky, inAir, setAir, sunDirection } from './atmosphere';
import type { City } from './cities';
import { buildLandmark, empireBlocks, FOOTPRINT, type Block } from './landmarks';
import { Flyers } from './flyers';
import { seeded } from './random';
import { Weather } from './weather';

/** Half the width of the park strip the swing flies along. Nothing tall may stand inside it. */
const PARK = 48;
const GANTRY_X = 27;
/** Height of the seat above the path at the bottom of the swing. */
export const SEAT_HEIGHT = 0.95;

export interface Detail {
  skyWidth: number;
  shadowSize: number;
  cityRadius: number;
  /** Share of trees and cars to draw. */
  crowd: number;
}

const NOISE = /* glsl */ `
float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}`;

export class World {
  readonly scene = new THREE.Scene();
  readonly sky: THREE.WebGLRenderTarget;
  readonly environment: THREE.WebGLRenderTarget;
  /** Falls around the rider, so it is drawn with the rider and not with the city. */
  readonly weather: Weather | null = null;
  readonly flyers: Flyers;
  private random: () => number;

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
    this.scene.add(buildLandmark(city, this.landmarkZ));
    this.addTrees();
    this.addCars();
    this.addLamps();
    this.addGantry();
    this.flyers = new Flyers(city, SEAT_HEIGHT, this.landmarkZ);
    this.scene.add(this.flyers.group);
  }

  get landmarkZ(): number {
    return -(this.city.height + 170 + FOOTPRINT[this.city.landmark][1]);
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
    const { ground, blocks, buildings, landmark, water, weather } = this.city;
    const foot = FOOTPRINT[landmark];
    const material = inAir(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'ground', {
      uniforms: {
        roadColor: { value: new THREE.Color(ground.road) },
        pavement: { value: new THREE.Color(ground.pavement) },
        grass: { value: new THREE.Color(ground.park) },
        pathColor: { value: new THREE.Color(ground.path) },
        roofA: { value: new THREE.Color(buildings.roofs[0]) },
        roofB: { value: new THREE.Color(buildings.roofs[1]) },
        block: { value: new THREE.Vector3(blocks.x, blocks.z, blocks.road) },
        plaza: { value: new THREE.Vector3(foot[0] + 14, foot[1] + 14, this.landmarkZ) },
        cityRadius: { value: this.detail.cityRadius },
        shores: { value: new THREE.Vector3(water?.side ?? 1, water?.from ?? 1e6, water?.to ?? 1e6) },
        waterColor: { value: new THREE.Color(water?.color ?? '#000000') },
        wet: { value: weather === 'rain' ? 1 : 0 },
      },
      fragmentHead: `${NOISE}
        uniform vec3 roadColor, pavement, grass, pathColor, roofA, roofB, block, plaza, shores, waterColor;
        uniform float cityRadius, wet;
        float river;`,
      color: /* glsl */ `
        vec2 g = vWorld.xz;
        float soft = max(fwidth(g.x) + fwidth(g.y), 0.02);
        float grain = valueNoise(g * 7.0) * 0.5 + valueNoise(g * 1.9) * 0.5;
        float broad = valueNoise(g * 0.06) * 0.6 + valueNoise(g * 0.21) * 0.4;
        float out_ = abs(g.x) - ${PARK.toFixed(1)};
        vec3 base;
        if (out_ < 0.0) {
          base = grass * (0.62 + 0.5 * broad + 0.35 * (grain - 0.5));
          float wobble = 0.5 * (valueNoise(vec2(g.y * 0.35, sign(g.x) * 9.0)) - 0.5);
          float path = smoothstep(soft, -soft, abs(g.x) - 4.6 - wobble);
          vec3 dirt = pathColor * (0.74 + 0.22 * broad + 0.3 * (grain - 0.5));
          dirt *= 1.0 - 0.14 * smoothstep(1.6, 0.0, abs(abs(g.x) - 1.5));
          base = mix(base, dirt, path);
          base = mix(base, pavement * 0.8, smoothstep(-2.6 - soft, -2.6 + soft, out_));
        } else {
          float ax = mod(out_, block.x);
          float az = mod(g.y, block.y);
          float street = block.z * 0.72;
          float avenue = smoothstep(soft, -soft, ax - block.z);
          float cross_ = smoothstep(soft, -soft, az - street);
          float road = max(avenue, cross_);
          float lane = step(0.5, fract(g.y / 9.0)) * smoothstep(0.16 + soft, 0.16, abs(mod(ax, block.z / 4.0) - block.z / 8.0)) * avenue * (1.0 - cross_);
          float zebra = step(0.5, fract(ax / 1.3)) * avenue * step(abs(az - street - 2.6), 1.6);
          vec3 asphalt = roadColor * (0.82 + 0.25 * broad + 0.18 * (grain - 0.5));
          asphalt = mix(asphalt, vec3(0.72), clamp((lane * 0.7 + zebra * 0.55) * smoothstep(1.2, 0.2, soft), 0.0, 1.0));
          vec3 walk = pavement * (0.72 + 0.2 * broad + 0.14 * (grain - 0.5));
          float away = length(g);
          vec2 lot = floor(vec2(out_ / (block.x / 5.0), g.y / (block.y / 3.0)));
          vec3 farRoof = mix(roofA, roofB, hash21(lot + sign(g.x) * 31.0)) * (0.55 + 0.7 * hash21(lot + 5.0));
          walk = mix(walk, farRoof, smoothstep(cityRadius * 0.9, cityRadius, away));
          base = mix(walk, asphalt, road);
        }
        vec2 fromTower = abs(vec2(g.x, g.y - plaza.z)) - plaza.xy;
        base = mix(base, pavement * (0.7 + 0.3 * step(0.06, min(fract(g.x / 4.0), fract(g.y / 4.0)))), step(max(fromTower.x, fromTower.y), 0.0));
        float fromBank = min(g.x * shores.x - shores.y, shores.z - g.x * shores.x);
        river = smoothstep(-soft, soft, fromBank);
        float ripple = valueNoise(g * vec2(0.09, 0.05) + time * 0.15) * 0.6 + valueNoise(g * vec2(0.5, 0.3) - time * 0.4) * 0.4;
        base = mix(base, vec3(0.42, 0.41, 0.4), smoothstep(-7.0 - soft, -7.0 + soft, fromBank));
        base = mix(base * mix(1.0, 0.68, wet), waterColor * (0.7 + 0.6 * ripple), river);
        diffuseColor.rgb = base;`,
      roughness: /* glsl */ `
        roughnessFactor = mix(roughnessFactor, 0.42 + 0.3 * valueNoise(vWorld.xz * 0.12), wet);
        roughnessFactor = mix(roughnessFactor, 0.16, river);`,
      emissive: /* glsl */ `
        if (night > 0.5) {
          float street = block.z * 0.72;
          float edge = abs(g.x) - ${PARK.toFixed(1)};
          float isRoad = edge < 0.0 ? 0.0 : max(step(mod(edge, block.x), block.z), step(mod(g.y, block.y), street));
          vec2 lamp = vec2(mod(edge, block.x) - block.z * 0.5, mod(g.y, 34.0) - 17.0);
          isRoad *= 1.0 - river;
          float pool = isRoad * (0.18 + 0.5 * exp(-dot(lamp, lamp) * 0.012));
          float walkLight = exp(-pow(length(vec2(abs(g.x) - 6.0, mod(g.y, 26.0) - 13.0)) * 0.2, 2.0)) * step(edge, 0.0);
          totalEmissiveRadiance += vec3(1.0, 0.56, 0.26) * (pool * 0.34 + walkLight * 0.42);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(44000, 44000).rotateX(-Math.PI / 2), material);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private addBuildings(): void {
    const { city, random } = this;
    const { blocks, buildings: style, height } = city;
    const radius = this.detail.cityRadius;
    const street = blocks.road * 0.72;
    const foot = FOOTPRINT[city.landmark];
    const boxes: (Block & { color: THREE.Color; seed: number })[] = [];
    const clutter: Block[] = [];
    const tanks: Block[] = [];
    const palette = style.colors.map((c) => new THREE.Color(c));

    const place = (x: number, z: number, w: number, d: number, distance: number) => {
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
              if (Math.abs(x) - lotW / 2 < foot[0] + 14 && Math.abs(z - this.landmarkZ) - lotD / 2 < foot[1] + 14) continue;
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
    const material = inAir(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'facade', {
      uniforms: {
        bayFloor: { value: new THREE.Vector2(style.bay, style.floor) },
        windowSize: { value: new THREE.Vector2(...style.window) },
        glassColor: { value: new THREE.Color(style.glass) },
        litShare: { value: style.lit },
        roofA: { value: new THREE.Color(style.roofs[0]) },
        roofB: { value: new THREE.Color(style.roofs[1]) },
        roofC: { value: new THREE.Color(style.roofs[2]) },
        mansard: { value: style.mansard ?? 0 },
      },
      vertexHead: 'attribute float seed; varying float vSeed; varying vec3 vMetres; varying vec3 vSize; varying vec3 vFace;',
      vertexBody: /* glsl */ `
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vMetres = position * vSize;
        vFace = normal;
        vSeed = seed;`,
      fragmentHead: `${NOISE}
        varying float vSeed; varying vec3 vMetres; varying vec3 vSize; varying vec3 vFace;
        uniform vec2 bayFloor, windowSize;
        uniform vec3 glassColor, roofA, roofB, roofC;
        uniform float litShare, mansard;
        float glass; vec3 glow;`,
      color: /* glsl */ `
        glass = 0.0;
        glow = vec3(0.0);
        if (vFace.y > 0.5) {
          vec2 toEdge = vSize.xz * 0.5 - abs(vMetres.xz);
          float edge = min(toEdge.x, toEdge.y);
          float soft = fwidth(edge) + 0.05;
          vec3 roof = vSeed < 0.4 ? roofA : vSeed < 0.75 ? roofB : roofC;
          vec2 panel = floor(vMetres.xz / 5.0 + vSeed * 40.0);
          roof *= 0.72 + 0.36 * hash21(panel) + 0.2 * (valueNoise(vMetres.xz * 0.7) - 0.5);
          roof *= 1.0 - 0.35 * smoothstep(2.2, 0.7, edge);
          diffuseColor.rgb = mix(roof, diffuseColor.rgb * 1.08, smoothstep(0.7 + soft, 0.7 - soft, edge));
        } else {
          bool alongZ = abs(vFace.x) > 0.5;
          float across = alongZ ? vMetres.z : vMetres.x;
          float wide = alongZ ? vSize.z : vSize.x;
          vec2 count = max(floor(vec2(wide, vSize.y) / bayFloor), vec2(1.0));
          vec2 cell = vec2(across / wide + 0.5, vMetres.y / vSize.y) * count;
          vec2 blur = fwidth(cell);
          vec2 f = abs(fract(cell) - 0.5);
          vec2 inside = smoothstep(windowSize * 0.5 + blur * 0.7, windowSize * 0.5 - blur * 0.7, f);
          float sharp = 1.0 - smoothstep(0.35, 0.9, max(blur.x, blur.y));
          glass = mix(windowSize.x * windowSize.y, inside.x * inside.y, sharp);
          vec2 id = floor(cell) + vec2(vSeed * 91.0, vFace.x * 13.0 + vFace.z * 29.0);
          float on = mix(litShare, step(1.0 - litShare, hash21(id)), sharp);
          vec3 warm = mix(vec3(1.0, 0.62, 0.3), vec3(0.72, 0.84, 1.0), step(0.72, hash21(id + 3.0)));
          glow = warm * glass * on * mix(0.45, 1.5, night) * (0.4 + 0.9 * hash21(id + 8.0));
          vec3 wall = diffuseColor.rgb * (0.9 + 0.16 * valueNoise(vec2(across, vMetres.y) * 0.25 + vSeed * 30.0));
          wall *= mix(0.72, 1.0, smoothstep(0.0, 9.0, vWorld.y));
          float ledge = smoothstep(1.0 + blur.y * vSize.y, 0.8, vSize.y - vMetres.y);
          wall *= 1.0 + 0.14 * ledge;
          float slate = mansard > 0.0 ? smoothstep(mansard + 0.15, mansard, vSize.y - vMetres.y) : 0.0;
          wall = mix(wall, roofA * 0.8, slate);
          diffuseColor.rgb = mix(wall, glassColor * (0.7 + 0.6 * hash21(id + 1.0)), glass);
          if (night > 0.5 && vSeed > 0.8 && vSize.y > 26.0) {
            float strip = step(abs(across - wide * 0.32), 1.5) * step(vSize.y * 0.35, vMetres.y) * step(vMetres.y, vSize.y * 0.9);
            vec3 neon = vSeed > 0.95 ? vec3(1.0, 0.12, 0.4) : vSeed > 0.9 ? vec3(0.1, 0.8, 1.0) : vSeed > 0.85 ? vec3(1.0, 0.42, 0.08) : vec3(0.35, 0.3, 1.0);
            glow = mix(glow, neon * 2.4, strip);
          }
        }`,
      roughness: 'roughnessFactor = mix(roughnessFactor, 0.18, glass);',
      emissive: 'totalEmissiveRadiance += glow;',
    });
    const mesh = this.instances(geometry, material, boxes);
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
    const geometry = { leafy: () => treeGeometry(random), palm: palmGeometry, spruce: spruceGeometry }[city.trees.kind]();
    const material = inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), `tree-${city.trees.kind}`, {
      fragmentHead: NOISE,
      color: /* glsl */ `
        vec3 leafAt = vWorld * 5.0;
        float leaves = (valueNoise(leafAt.xy + leafAt.z) + valueNoise(leafAt.zy * 1.1 - leafAt.x)) * 0.5;
        ${city.trees.kind !== 'leafy' ? '' : `
        // Thin out the crown where it is seen edge-on, so its outline is leafy instead of round.
        float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        if (vWorld.y > 3.4 && leaves > 0.3 + facing * 0.95) discard;`}
        diffuseColor.rgb *= 0.45 + 1.1 * leaves;`,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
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
    const bar = (a: THREE.Vector3, b: THREE.Vector3, size: number) => {
      const along = b.clone().sub(a);
      const part = new THREE.BoxGeometry(size, along.length(), size);
      part.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
      parts.push(part.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
    };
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

function paint(geometry: THREE.BufferGeometry, shade: (y: number) => [number, number, number]): THREE.BufferGeometry {
  const position = geometry.attributes.position!;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colors.set(shade(position.getY(i)), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

function treeGeometry(random: () => number): THREE.BufferGeometry {
  const crown = (x: number, y: number, z: number, r: number) => {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const position = blob.attributes.position!;
    const normal = blob.attributes.normal!;
    const v = new THREE.Vector3();
    // Corners are shared by position, so the bumps use the position to stay closed.
    const phase = random() * 9;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
      const bump = 1 + 0.16 * Math.sin(v.x * 7 + phase) * Math.sin(v.y * 6 + phase) + 0.1 * Math.sin(v.z * 9 + phase);
      v.multiplyScalar(r * bump);
      position.setXYZ(i, v.x + x, v.y * 0.86 + y, v.z + z);
    }
    return paint(blob, (py) => {
      const s = 0.55 + 0.5 * THREE.MathUtils.smoothstep(py, y - r, y + r);
      return [s, s, s];
    });
  };
  const trunk = paint(new THREE.CylinderGeometry(0.16, 0.28, 4, 5).toNonIndexed().translate(0, 2, 0), () => [0.5, 0.36, 0.3]);
  const crowns = [crown(0, 7, 0, 1.9)];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + random();
    crowns.push(crown(Math.cos(a) * 1.5, 5 + random() * 1.1, Math.sin(a) * 1.5, 1.65 + random() * 0.4));
  }
  return mergeGeometries([trunk, ...crowns]);
}

function spruceGeometry(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.14, 0.24, 1.8, 6).translate(0, 0.9, 0), () => [0.7, 0.45, 0.35])];
  for (let i = 0; i < 5; i++) {
    const r = 2.3 - i * 0.42;
    const y = 1.3 + i * 1.35;
    // Snow lies on the outer edge of each layer of branches.
    const cone = new THREE.ConeGeometry(r, 2.3, 11, 3).translate(0, y + 1.15, 0);
    parts.push(paint(cone, (py) => (py < y + 0.9 ? [3.2, 2.7, 3.2] : [0.75, 0.85, 0.8])));
  }
  return mergeGeometries(parts);
}

function palmGeometry(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.16, 0.26, 7, 6).translate(0, 3.5, 0), () => [1.5, 1, 0.9])];
  for (let i = 0; i < 9; i++) {
    const frond = new THREE.PlaneGeometry(0.75, 3.4, 1, 4).rotateX(-Math.PI / 2).translate(0, 0, 1.7);
    const position = frond.attributes.position!;
    for (let j = 0; j < position.count; j++) {
      const out = position.getZ(j);
      position.setXYZ(j, position.getX(j) * (1 - out * 0.22), 7 + 0.55 * out - 0.3 * out * out, out);
    }
    frond.computeVertexNormals();
    parts.push(paint(frond.rotateY((i / 9) * Math.PI * 2), () => [1, 1, 1]));
  }
  return mergeGeometries(parts);
}
