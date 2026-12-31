import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inAir } from './atmosphere';
import type { City } from './cities';
import { seeded } from './random';
import { BALLOONS } from './rules';

const BUNCH = 7;
const BIRDS = 28;
/** Half the helicopter's widest span with its rotor, plus a little air. */
const HELICOPTER_REACH = 6.5;
const HELICOPTER_DISTANCE = 36;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const PARTY = ['#ff3b3b', '#ffc21a', '#2fa8ff', '#ff6fb1', '#38c172', '#ff8a1f', '#a36bff'];

export type Flyby = 'birds' | 'helicopter';

/** Where the rider will hang still, as a swing angle, and in how many seconds. */
export interface Turn {
  angle: number;
  time: number;
}

function colored(geometry: THREE.BufferGeometry, color: string | ((x: number, y: number, z: number) => string)): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = flat.attributes.position!;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) c.set(typeof color === 'string' ? color : color(p.getX(i), p.getY(i), p.getZ(i))).toArray(colors, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

/** Everything in the air apart from the rider. Lives in the city's scene and is cleaned up with it. */
export class Flyers {
  readonly group = new THREE.Group();
  /** How close the helicopter is, 0 to 1, and which side it is on, -1 to 1. For its sound. */
  readonly engine = { level: 0, pan: 0 };
  private readonly bunches: THREE.InstancedMesh;
  private readonly bunchMatrices: THREE.Matrix4[] = [];
  private readonly bunchCenters: THREE.Vector3[] = [];
  private readonly bunchSize: number;
  private readonly popped = new Set<number>();
  private readonly flock: THREE.InstancedMesh;
  private readonly flockOffsets: THREE.Vector3[];
  private readonly helicopter = new THREE.Group();
  private readonly rotor: THREE.Mesh;
  private readonly tailRotor: THREE.Mesh;
  private readonly clock = { value: 0 };
  private readonly random: () => number;
  private flight: { kind: Flyby; center: THREE.Vector3; heading: number; clear: number; time: number; age: number } | null = null;

  constructor(
    private readonly city: City,
    private readonly seatHeight: number,
    landmarkZ: number,
  ) {
    this.random = seeded(city.id.length * 311 + 5);
    this.bunchSize = THREE.MathUtils.clamp(city.height * 0.0032, 0.6, 1.9);
    this.bunches = this.makeBunches();
    this.flock = this.makeFlock();
    this.flockOffsets = Array.from({ length: BIRDS }, () => new THREE.Vector3((this.random() - 0.5) * 26, (this.random() - 0.5) * 9, (this.random() - 0.5) * 11));
    const parts = this.makeHelicopter();
    this.rotor = parts.rotor;
    this.tailRotor = parts.tailRotor;
    this.group.add(this.bunches, this.flock, this.helicopter, this.makeAirBalloons(landmarkZ));
    this.reset();
  }

  reset(): void {
    this.popped.clear();
    this.bunchMatrices.forEach((matrix, i) => this.bunches.setMatrixAt(i, matrix));
    this.bunches.instanceMatrix.needsUpdate = true;
    this.land();
  }

  pop(index: number): void {
    this.popped.add(index);
    for (let i = 0; i < BUNCH; i++) this.bunches.setMatrixAt(index * BUNCH + i, HIDDEN);
    this.bunches.instanceMatrix.needsUpdate = true;
  }

  /**
   * Sends something across the rider's view so that it passes just as the swing stops. Returns what flew, if anything fits.
   * `viewWidth` is half the width of the view, one metre ahead.
   */
  launch(kind: Flyby, turn: Turn, viewWidth: number): Flyby | null {
    const { height, buildings } = this.city;
    const center = this.inView(turn.angle, kind === 'birds' ? 19 : HELICOPTER_DISTANCE);
    // Never through the rooftops.
    if (center.y < (kind === 'birds' ? buildings.high + 4 : Math.max(buildings.high + 15, buildings.tallest * 0.7))) return null;
    if (center.z < -height - 60) center.z = -height - 60;
    let clear = 0;
    if (kind === 'helicopter') {
      const hidden = this.hiddenByBalloons(turn.angle, center);
      if (hidden > 0) clear = hidden + HELICOPTER_REACH;
      // No room left on a narrow screen between the balloons and the edge.
      if (clear + HELICOPTER_REACH > viewWidth * HELICOPTER_DISTANCE) return null;
    }
    this.flight = { kind, center, heading: this.random() < 0.5 ? -1 : 1, clear, time: turn.time, age: 0 };
    this.flock.visible = kind === 'birds';
    this.helicopter.visible = kind === 'helicopter';
    return kind;
  }

  update(camera: THREE.Vector3, dt: number): void {
    this.clock.value += dt;
    this.engine.level = 0;
    const { flight } = this;
    if (!flight) return;
    flight.age += dt;
    const since = flight.age - flight.time;
    if (since > 6) {
      this.land();
      return;
    }
    if (flight.kind === 'birds') this.moveFlock(flight.center, flight.heading, since);
    else this.moveHelicopter(flight, since, camera, dt);
  }

  private land(): void {
    this.flight = null;
    this.flock.visible = this.helicopter.visible = false;
    this.engine.level = 0;
  }

  private onArc(angle: number, below: number, ahead: number): THREE.Vector3 {
    const { height } = this.city;
    return new THREE.Vector3(0, below - height, -ahead).applyAxisAngle(X, angle).add(new THREE.Vector3(0, height + this.seatHeight, 0));
  }

  /** A point ahead of the rider's eyes at an angle of the swing, a little above the shoes. */
  private inView(angle: number, distance: number): THREE.Vector3 {
    return this.onArc(angle, 0.8 + distance * 0.06, distance);
  }

  /**
   * How far to each side of `target` the balloons block the view from the turn at `angle`.
   * The swing is never closer to them than at the turn, so what is clear then is clear all the way past.
   */
  private hiddenByBalloons(angle: number, target: THREE.Vector3): number {
    const eye = this.onArc(angle, 0.8, 0);
    const ahead = new THREE.Vector3(0, 0, -1).applyAxisAngle(X, angle);
    const targetDepth = target.clone().sub(eye).dot(ahead);
    // The outermost balloon of a bunch: its string leans out, and it is one balloon wide.
    const radius = this.bunchSize * 1.1 * (3.6 * Math.sin(0.62) + 1);
    let hidden = 0;
    this.bunchCenters.forEach((center, i) => {
      const depth = center.clone().sub(eye).dot(ahead) - radius;
      if (this.popped.has(i) || depth <= 0 || depth >= targetDepth) return;
      hidden = Math.max(hidden, (radius * targetDepth) / depth);
    });
    return hidden;
  }

  private moveFlock(center: THREE.Vector3, heading: number, since: number): void {
    // They hold together until the rider hangs in front of them, then burst apart.
    const scatter = 1 + 1.6 * THREE.MathUtils.smoothstep(since, -0.15, 1.6);
    const facing = new THREE.Quaternion().setFromAxisAngle(Y, -heading * Math.PI / 2);
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3().setScalar(1);
    this.flockOffsets.forEach((offset, i) => {
      at.copy(offset).multiplyScalar(scatter).add(center);
      at.x += heading * since * 15;
      at.y += Math.sin(this.clock.value * 1.7 + i) * 0.5;
      this.flock.setMatrixAt(i, matrix.compose(at, facing, size));
    });
    this.flock.instanceMatrix.needsUpdate = true;
  }

  private moveHelicopter({ center, heading, clear }: { center: THREE.Vector3; heading: number; clear: number }, since: number, camera: THREE.Vector3, dt: number): void {
    const { helicopter, engine } = this;
    helicopter.position.copy(center);
    let yaw = -heading * Math.PI / 2;
    let bank = 0.06 * Math.sin(this.clock.value * 0.9);
    if (clear > 0) {
      // Comes in from one side, rounds the balloons and leaves the way it came.
      const swing = Math.hypot(1, since);
      const vx = heading * 27 * (since / swing);
      const vz = -12 / Math.cosh(since) ** 2;
      helicopter.position.x += heading * (clear + 27 * (swing - 1));
      helicopter.position.z -= 12 * Math.tanh(since);
      yaw = Math.atan2(-vx, -vz);
      bank -= (heading * 0.5) / swing ** 2;
    } else {
      helicopter.position.x += heading * since * 27;
    }
    helicopter.position.y += Math.sin(this.clock.value * 1.1) * 0.8;
    // Nose down and leaning into its path.
    helicopter.rotation.set(-0.16, yaw, bank, 'YXZ');
    this.rotor.rotation.y += dt * 34;
    this.tailRotor.rotation.x += dt * 47;
    const distance = helicopter.position.distanceTo(camera);
    engine.level = 1 / (1 + (distance / 45) ** 2);
    engine.pan = THREE.MathUtils.clamp((helicopter.position.x - camera.x) / 60, -1, 1);
  }

  private makeBunches(): THREE.InstancedMesh {
    const size = this.bunchSize;
    // One balloon on its string. The origin is the knot where the strings of a bunch meet.
    const skin = new THREE.SphereGeometry(1, 20, 14);
    const p = skin.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const taper = y < 0 ? 1 + y * 0.22 : 1;
      p.setXYZ(i, p.getX(i) * taper, y * 1.16 + 3.6, p.getZ(i) * taper);
    }
    skin.computeVertexNormals();
    const geometry = mergeGeometries([
      colored(skin, '#ffffff'),
      colored(new THREE.CylinderGeometry(0.018, 0.018, 2.5, 4).translate(0, 1.25, 0), '#d8d2c6'),
    ]);
    const material = inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 }), 'balloon', {
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * mix(0.12, 0.5, night);',
    });
    const mesh = new THREE.InstancedMesh(geometry, material, BALLOONS.length * BUNCH);
    mesh.frustumCulled = false;
    BALLOONS.forEach((angle, n) => {
      // The rules burst a bunch at `angle`. It hangs just beyond, where the shoes meet it.
      const knot = this.onArc(angle, 0.5, 2 + size * 2).add(new THREE.Vector3(0, -size * 3.6, 0));
      this.bunchCenters.push(knot.clone().setY(knot.y + size * 3.6));
      for (let i = 0; i < BUNCH; i++) {
        const around = (i / (BUNCH - 1)) * Math.PI * 2 + n;
        const spread = i === 0 ? 0 : 0.5 + this.random() * 0.12;
        const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(around), 0, Math.sin(around)), spread);
        const scale = size * (0.9 + this.random() * 0.2);
        this.bunchMatrices.push(new THREE.Matrix4().compose(knot, tilt, new THREE.Vector3().setScalar(scale)));
        mesh.setColorAt(n * BUNCH + i, new THREE.Color(PARTY[(i + n) % PARTY.length]));
      }
    });
    return mesh;
  }

  private makeFlock(): THREE.InstancedMesh {
    const { birds } = this.city;
    const wing = (side: number) => {
      const g = new THREE.BufferGeometry();
      // Shoulder, elbow and tip, with the front edge towards -z.
      const s = side;
      g.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0, -0.16, s * 0.48, 0, -0.24, 0, 0, 0.14,
        s * 0.48, 0, -0.24, s * 0.46, 0, 0.06, 0, 0, 0.14,
        s * 0.48, 0, -0.24, s * 1.08, 0, 0.1, s * 0.46, 0, 0.06,
      ], 3));
      g.computeVertexNormals();
      return colored(g, (x) => (Math.abs(x) > 0.9 ? birds.tips : birds.color));
    };
    const body = colored(new THREE.SphereGeometry(1, 10, 8).scale(0.085, 0.08, 0.36), birds.color);
    const tail = colored(new THREE.ConeGeometry(0.12, 0.3, 4).rotateX(-Math.PI / 2).scale(1, 0.2, 1).translate(0, 0, 0.4), birds.color);
    for (const g of [body, tail]) g.deleteAttribute('uv');
    const geometry = mergeGeometries([body, tail, wing(-1), wing(1)]);
    const phase = Float32Array.from({ length: BIRDS }, () => this.random() * 6.28);
    geometry.setAttribute('phase', new THREE.InstancedBufferAttribute(phase, 1));
    const material = inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'bird', {
      uniforms: { beat: this.clock },
      vertexHead: 'attribute float phase; uniform float beat;',
      vertexBody: /* glsl */ `
        float reach = abs(position.x);
        float flap = sin(beat * 15.0 + phase);
        transformed.y += reach * flap * 0.62 + max(reach - 0.45, 0.0) * sin(beat * 15.0 + phase - 0.9) * 0.5;
        transformed.x *= 1.0 - 0.16 * abs(flap);`,
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * mix(0.1, 0.3, night);',
    });
    const mesh = new THREE.InstancedMesh(geometry, material, BIRDS);
    mesh.frustumCulled = false;
    return mesh;
  }

  private makeHelicopter(): { rotor: THREE.Mesh; tailRotor: THREE.Mesh } {
    const paint = '#e23a2e';
    const white = '#f3f0ea';
    const dark = '#22262c';
    const hull = new THREE.SphereGeometry(1, 28, 18).scale(1.15, 1.25, 2.6);
    const parts = [
      // Dark glass at the nose, a white belly and a painted roof.
      colored(hull, (_, y, z) => (z < -0.9 && y > -0.45 ? dark : y < -0.35 ? white : paint)),
      colored(new THREE.BoxGeometry(0.9, 0.6, 1.9).translate(0, 1.35, 0.2), paint),
      colored(new THREE.CylinderGeometry(0.42, 0.16, 5.4, 12).rotateX(-Math.PI / 2).translate(0, 0.42, 4.6), paint),
      colored(new THREE.BoxGeometry(0.12, 1.7, 0.9).rotateX(-0.35).translate(0, 1.15, 7.2), white),
      colored(new THREE.BoxGeometry(2, 0.08, 0.5).translate(0, 0.5, 6.3), white),
      colored(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 8).translate(0, 1.95, 0.1), dark),
    ];
    for (const x of [-1.05, 1.05]) {
      parts.push(colored(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 6).rotateX(Math.PI / 2).translate(x, -1.75, -0.1), dark));
      for (const z of [-0.9, 0.9]) parts.push(colored(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 6).translate(x * 0.9, -1.35, z), dark));
    }
    const material = inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }), 'helicopter', {
      uniforms: { beat: this.clock },
      vertexHead: 'varying vec3 vPart;',
      vertexBody: 'vPart = position;',
      fragmentHead: 'varying vec3 vPart; uniform float beat;',
      emissive: /* glsl */ `
        float lamp = smoothstep(0.35, 0.1, length(vPart - vec3(0.0, -0.75, -2.0)));
        float beacon = step(1.7, vPart.y) * step(6.5, vPart.z) * step(0.5, fract(beat * 1.6));
        totalEmissiveRadiance += vec3(1.0, 0.95, 0.8) * lamp * 5.0 + vec3(1.0, 0.05, 0.02) * beacon * 4.0 + diffuseColor.rgb * 0.18 * night;`,
    });
    const blade = inAir(new THREE.MeshStandardMaterial({ color: '#2a2d33', roughness: 0.5 }), 'plain');
    const rotor = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(11, 0.06, 0.34), new THREE.BoxGeometry(0.34, 0.06, 11)]), blade);
    rotor.position.set(0, 2.36, 0.1);
    const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.9, 0.18), blade);
    tailRotor.position.set(0.16, 1.2, 7.3);
    this.helicopter.add(new THREE.Mesh(mergeGeometries(parts), material), rotor, tailRotor);
    return { rotor, tailRotor };
  }

  /** Hot-air balloons that drift beside the ride all day. */
  private makeAirBalloons(landmarkZ: number): THREE.InstancedMesh {
    const { height, buildings } = this.city;
    const profile: [number, number][] = [[0.16, -1.25], [0.34, -1.02], [0.7, -0.52], [0.93, -0.05], [1, 0.28], [0.93, 0.62], [0.72, 0.9], [0.38, 1.1], [0, 1.16]];
    const envelope = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 32);
    const geometry = mergeGeometries([
      colored(envelope, '#ffffff'),
      colored(new THREE.BoxGeometry(0.2, 0.15, 0.2).translate(0, -1.62, 0), '#7a5230'),
      ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => colored(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 4).translate(x! * 0.09, -1.4, z! * 0.09), '#4a3a2c')),
    ]);
    const count = 7;
    const phase = Float32Array.from({ length: count }, () => this.random() * 6.28);
    geometry.setAttribute('phase', new THREE.InstancedBufferAttribute(phase, 1));
    const material = inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), 'air-balloon', {
      uniforms: { beat: this.clock },
      vertexHead: 'attribute float phase; uniform float beat; varying vec3 vSkin; varying float vPhase;',
      vertexBody: /* glsl */ `
        vSkin = position; vPhase = phase;
        transformed.y += 0.22 * sin(beat * 0.35 + phase);
        transformed.x += 0.3 * sin(beat * 0.16 + phase * 2.0);`,
      fragmentHead: 'varying vec3 vSkin; varying float vPhase; uniform float beat;',
      color: /* glsl */ `
        if (vSkin.y > -1.27) {
          float gore = step(0.5, fract(atan(vSkin.z, vSkin.x) / 6.28318 * 8.0 + 0.25));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.89, 0.8), gore);
        } else {
          diffuseColor.rgb = vec3(0.28, 0.17, 0.09);
        }`,
      emissive: /* glsl */ `
        float burner = 0.55 + 0.45 * smoothstep(0.2, 0.8, sin(beat * 0.9 + vPhase * 3.0));
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * step(-1.27, vSkin.y) * mix(0.08, 1.5 * smoothstep(1.2, -1.2, vSkin.y) * burner + 0.15, night);`,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const size = (9 + this.random() * 5) * THREE.MathUtils.clamp(height / 260, 0.9, 2.2);
      // On both sides, clear of the swing's path and above the roofs.
      const x = (i % 2 ? 1 : -1) * (75 + this.random() * 60 + height * 0.35 * this.random());
      const y = Math.max(buildings.high + 40, height * (0.35 + (i / count) * 1.25));
      const z = THREE.MathUtils.lerp(height * 0.1, landmarkZ + 60, this.random());
      mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(x, y, z));
      mesh.setColorAt(i, new THREE.Color(PARTY[i % PARTY.length]));
    }
    return mesh;
  }
}
