import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Confetti } from './confetti';
import { unindexed } from './geometry';
import { seeded } from './random';

/**
 * Everything within arm's reach: seat, chains, legs, shirt, arms and shoes.
 * Metres, with the seat at the origin, -z forward and +y along the chains.
 */

const CHAIN_X = 0.3;
const LINK_PITCH = 0.062;
/** Links drawn on each chain before it becomes a plain line. */
const LINKS = 190;

/** A bendable tube through a few points. Bodies are made of these. */
class Limb {
  readonly mesh: THREE.Mesh;
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly curve = new THREE.CatmullRomCurve3([], false, 'centripetal');

  constructor(
    material: THREE.Material,
    private readonly rings: number,
    private readonly sides: number,
    /** Radius at t from 0 to 1. */
    private readonly radius: (t: number) => number,
    /** Direction that stays sideways as the limb bends, and how much wider it is that way. */
    private readonly sideways: THREE.Vector3,
    private readonly widen = 1,
    repeat: [number, number] = [1, 1],
  ) {
    const count = (rings + 1) * (sides + 1);
    this.position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(count * 2);
    const index: number[] = [];
    for (let i = 0; i <= rings; i++) {
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        uv.set([(j / sides) * repeat[0], (i / rings) * repeat[1]], k * 2);
        if (i < rings && j < sides) index.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('normal', this.normal);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  private static readonly p = new THREE.Vector3();
  private static readonly along = new THREE.Vector3();
  private static readonly side = new THREE.Vector3();
  private static readonly up = new THREE.Vector3();

  /** Lays the tube along a curve through these points. */
  bend(points: THREE.Vector3[]): void {
    const { p, along, side, up } = Limb;
    this.curve.points = points;
    for (let i = 0; i <= this.rings; i++) {
      const t = i / this.rings;
      this.curve.getPoint(t, p);
      this.curve.getTangent(t, along);
      up.crossVectors(this.sideways, along).normalize();
      side.crossVectors(along, up);
      const r = this.radius(t);
      for (let j = 0; j <= this.sides; j++) {
        const a = (j / this.sides) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const k = i * (this.sides + 1) + j;
        const w = r * this.widen;
        this.position.setXYZ(k, p.x + side.x * c * w + up.x * s * r, p.y + side.y * c * w + up.y * s * r, p.z + side.z * c * w + up.z * s * r);
        this.normal.setXYZ(k, (side.x * c) / this.widen + up.x * s, (side.y * c) / this.widen + up.y * s, (side.z * c) / this.widen + up.z * s);
      }
    }
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }
}

function canvasTexture(size: [number, number], draw: (c: CanvasRenderingContext2D) => void, color = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = size;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Jeans, painted: worn patches, threads, seams and creases. */
function denim(): THREE.MeshStandardMaterial {
  const random = seeded(11);
  const map = canvasTexture([512, 1024], (c) => {
    c.fillStyle = '#4c6f97';
    c.fillRect(0, 0, 512, 1024);
    // Worn lighter along the top of the thigh and at the knee.
    for (const [x, y, rx, ry, a] of [[384, 260, 120, 300, 0.4], [384, 520, 100, 120, 0.42], [384, 820, 80, 200, 0.22]] as const) {
      c.save();
      c.translate(x, y);
      c.scale(rx, ry);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(178,204,226,${a})`);
      g.addColorStop(1, 'rgba(178,204,226,0)');
      c.fillStyle = g;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = random() < 0.5 ? 'rgba(225,236,246,.10)' : 'rgba(16,32,60,.13)';
      c.fillRect(random() * 512, random() * 1024, 1.4, 3 + random() * 7);
    }
    // Side seam.
    for (const x of [4, 256]) {
      c.fillStyle = 'rgba(18,34,62,.55)';
      c.fillRect(x, 0, 4, 1024);
      c.fillStyle = 'rgba(214,160,90,.75)';
      for (let y = 0; y < 1024; y += 14) c.fillRect(x + 9, y, 2, 8);
    }
  });
  const bumpMap = canvasTexture([256, 512], (c) => {
    c.fillStyle = '#808080';
    c.fillRect(0, 0, 256, 512);
    c.filter = 'blur(5px)';
    // Creases bunch up at the hip, behind the knee and at the ankle.
    for (let i = 0; i < 70; i++) {
      const spot = [30, 255, 480][i % 3]!;
      const y = spot + (random() - 0.5) * 120;
      const x = random() * 256;
      c.strokeStyle = random() < 0.5 ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.6)';
      c.lineWidth = 4 + random() * 8;
      c.beginPath();
      c.moveTo(x - 60, y + (random() - 0.5) * 34);
      c.quadraticCurveTo(x, y + (random() - 0.5) * 24, x + 60, y + (random() - 0.5) * 34);
      c.stroke();
    }
  }, false);
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 5, roughness: 0.95 });
}

function stripes(): THREE.MeshStandardMaterial {
  const map = canvasTexture([64, 256], (c) => {
    c.fillStyle = '#f0e6d4';
    c.fillRect(0, 0, 64, 256);
    c.fillStyle = '#2b3350';
    c.fillRect(0, 0, 64, 104);
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function shoeGeometry(): { upper: THREE.BufferGeometry; rubber: THREE.BufferGeometry } {
  // Seen from above: toe towards -z, ankle near z = 0.
  const outline = new THREE.Shape();
  outline.moveTo(0, 0.2);
  outline.bezierCurveTo(0.062, 0.2, 0.058, 0.09, 0.05, 0.03);
  outline.bezierCurveTo(0.046, -0.02, 0.046, -0.07, 0, -0.07);
  outline.bezierCurveTo(-0.046, -0.07, -0.046, -0.02, -0.05, 0.03);
  outline.bezierCurveTo(-0.058, 0.09, -0.062, 0.2, 0, 0.2);
  const sole = new THREE.ExtrudeGeometry(outline, { depth: 0.022, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 16 });
  sole.rotateX(-Math.PI / 2).translate(0, -0.1, 0);

  const shell = (front: boolean) => {
    const g = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2 + 0.05);
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      if (front) {
        p.setXYZ(i, x * 0.05, -0.078 + y * 0.047, -0.155 + z * 0.044);
      } else {
        // Low over the toes, rising to the ankle.
        const back = THREE.MathUtils.smoothstep(z, -0.75, 0.55);
        p.setXYZ(i, x * (0.051 - 0.006 * back), -0.078 + y * (0.048 + 0.062 * back), -0.062 + z * 0.13);
      }
    }
    g.computeVertexNormals();
    return g;
  };
  const upper = mergeGeometries([unindexed(shell(false)), unindexed(new THREE.CylinderGeometry(0.043, 0.046, 0.075, 20, 1, true).translate(0, 0.012, 0.012))]);
  const laces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const lace = new THREE.CapsuleGeometry(0.0042, 0.042, 3, 8).rotateZ(Math.PI / 2 + (i % 2 ? 0.16 : -0.16));
    laces.push(unindexed(lace.translate(0, -0.022 + t * 0.046, -0.108 + t * 0.062)));
  }
  for (const side of [-1, 1]) {
    laces.push(unindexed(new THREE.TorusGeometry(0.018, 0.0036, 6, 16).rotateX(-0.7).translate(side * 0.02, 0.03, -0.05)));
  }
  const rim = new THREE.TorusGeometry(0.044, 0.005, 8, 24).rotateX(Math.PI / 2).translate(0, 0.05, 0.012);
  const rubber = mergeGeometries([unindexed(sole), unindexed(shell(true)), unindexed(rim), ...laces]);
  return { upper, rubber };
}

/** One link of the chain. */
function linkGeometry(): THREE.BufferGeometry {
  const half = LINK_PITCH * 0.5;
  class Stadium extends THREE.Curve<THREE.Vector3> {
    override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
      const a = t * Math.PI * 2;
      return target.set(Math.cos(a) * 0.0165, Math.sin(a) * 0.0165 + Math.sign(Math.sin(a)) * (half - 0.006) * Math.min(1, Math.abs(Math.sin(a)) * 3), 0);
    }
  }
  return new THREE.TubeGeometry(new Stadium(), 24, 0.0062, 7, true);
}

/** The flight of a shoe that has come off. */
interface Loose {
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
}

interface Foot {
  side: number;
  leg: Limb;
  shoe: THREE.Group;
  sock: THREE.Mesh;
  /** Where the shoe belongs this frame. */
  anchor: THREE.Object3D;
  /** Lost shoes fly off for a while and are then gone. */
  state: 'on' | 'lost' | 'gone' | 'returning';
  loose: Loose;
}

/** The player's own body on the seat, seen through their eyes. */
export class Rider {
  /** Placed at the pivot and turned with the swing. */
  readonly pivot = new THREE.Group();
  readonly head = new THREE.Object3D();
  private readonly body = new THREE.Group();
  private readonly feet: Foot[];
  private readonly torso: Limb;
  private readonly farChains: THREE.Mesh[] = [];
  private readonly confetti = new Confetti();
  private clock = 0;

  constructor() {
    this.pivot.add(this.body);
    this.body.add(this.head, this.confetti.mesh);

    const jeans = denim();
    const shirt = stripes();
    const skin = new THREE.MeshStandardMaterial({ color: '#d99a78', roughness: 0.62 });
    const white = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: '#c8232b', roughness: 0.85 });
    const steel = new THREE.MeshStandardMaterial({ color: '#a9adb3', roughness: 0.34, metalness: 0.9 });

    this.addSeat(steel);
    this.addChains(steel);
    this.torso = this.addTorso(shirt, jeans);
    const shoe = shoeGeometry();
    this.feet = [-1, 1].map((side) => this.addFoot(side, shoe, { jeans, red, white }));
    for (const side of [-1, 1]) this.addArm(side, shirt, skin);
    this.reset();
  }

  setChain(length: number, seatHeight: number): void {
    this.pivot.position.set(0, length + seatHeight, 0);
    this.body.position.set(0, -length, 0);
    for (const line of this.farChains) line.scale.y = length - line.position.y;
  }

  reset(): void {
    for (const foot of this.feet) foot.state = 'on';
    this.confetti.clear();
  }

  burstBalloons(): void {
    this.confetti.burst();
  }

  loseShoe(): void {
    const foot = this.feet.find((f) => f.state === 'on' || f.state === 'returning');
    if (!foot) return;
    foot.state = 'lost';
    foot.loose = { velocity: v(foot.side * 0.35, 0.75, -0.7), spin: v(5, foot.side * 3, 2), age: 0 };
  }

  returnShoe(): void {
    const foot = this.feet.find((f) => f.state === 'lost' || f.state === 'gone');
    if (!foot) return;
    foot.state = 'returning';
    foot.loose.age = 0;
  }

  /** `lean` runs from -1 tucked to 1 stretched out. `rush` is how fast the air is, 0 to 1. */
  update(angle: number, lean: number, rush: number, dt: number): void {
    this.clock += dt;
    this.pivot.rotation.x = angle;
    this.confetti.update(dt, rush);
    const out = (lean + 1) / 2;
    const flutter = rush * 0.006;
    const wobble = (n: number) => Math.sin(this.clock * (31 + n * 7) + n * 2) * flutter;

    this.torso.bend([v(0, 0.6, 0.95), v(0, 0.5, 0.58 + out * 0.03), v(0, 0.37, 0.34 + out * 0.04), v(0, 0.19 + wobble(1), 0.12), v(0, 0.1, -0.02)]);
    this.head.position.set(0, 0.83 - out * 0.05, 0.56 + out * 0.08);

    for (const foot of this.feet) {
      const s = foot.side;
      const settle = foot.side > 0 ? 0.02 : 0;
      const knee = v(s * (0.135 - out * 0.02), 0.15 + out * 0.04 + settle, -0.45);
      // Shin angle above hanging straight down.
      const raise = THREE.MathUtils.lerp(1.08, 1.6, out) + settle + wobble(s + 3) * 3;
      const ankle = v(s * (0.125 - out * 0.015), knee.y - Math.cos(raise) * 0.43, knee.z - Math.sin(raise) * 0.43);
      const shinTop = knee.clone().lerp(ankle, 0.22).add(v(0, 0.012, -0.008));
      foot.leg.bend([v(s * 0.085, 0.1, 0.03), v(s * 0.115, 0.125 + wobble(s + 5), -0.2), knee, shinTop, ankle]);

      foot.anchor.position.copy(ankle).add(v(0, -Math.cos(raise) * 0.045, -Math.sin(raise) * 0.045));
      foot.anchor.rotation.set(raise - 0.42 - out * 0.12, s * 0.12, 0);
      foot.sock.position.copy(foot.anchor.position);
      foot.sock.quaternion.copy(foot.anchor.quaternion);
      this.moveShoe(foot, dt);
    }
  }

  private add(mesh: THREE.Mesh): void {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.body.add(mesh);
  }

  private addSeat(steel: THREE.Material): void {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.035, 0.27, 1, 1, 1), new THREE.MeshStandardMaterial({ color: '#2d2b2c', roughness: 0.75 }));
    plank.position.y = -0.018;
    this.add(plank);
    for (const x of [-1, 1]) {
      for (const z of [-0.085, 0.085]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 6), steel);
        bolt.position.set(x * 0.335, 0.004, z);
        this.add(bolt);
      }
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.1), steel);
      plate.position.set(x * CHAIN_X, 0.004, 0);
      this.add(plate);
    }
  }

  /** Real links near the rider, and a thin line for the rest of the way up. */
  private addChains(steel: THREE.Material): void {
    const links = new THREE.InstancedMesh(linkGeometry(), steel, LINKS * 2);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < LINKS * 2; i++) {
      const n = i % LINKS;
      matrix.makeRotationY((n % 2 ? Math.PI / 2 : 0) + 0.5);
      matrix.setPosition(i < LINKS ? -CHAIN_X : CHAIN_X, 0.03 + n * LINK_PITCH * 0.78, 0);
      links.setMatrixAt(i, matrix);
    }
    links.castShadow = true;
    links.receiveShadow = true;
    links.frustumCulled = false;
    this.body.add(links);
    for (const x of [-1, 1]) {
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6).translate(0, 0.5, 0), steel);
      line.position.set(x * CHAIN_X, 0.03 + LINKS * LINK_PITCH * 0.78, 0);
      line.frustumCulled = false;
      this.farChains.push(line);
      this.body.add(line);
    }
  }

  private addTorso(shirt: THREE.Material, jeans: THREE.Material): Limb {
    const torso = new Limb(shirt, 56, 64, (t) => 0.112 + 0.014 * Math.sin(t * 3) - 0.003 * Math.sin(t * 34), v(1, 0, 0), 1.36, [1, 19]);
    this.body.add(torso.mesh);
    const hips = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), jeans);
    hips.scale.set(0.185, 0.095, 0.15);
    hips.position.set(0, 0.085, 0.01);
    this.add(hips);
    return torso;
  }

  private addFoot(side: number, shoe: ReturnType<typeof shoeGeometry>, cloth: Record<'jeans' | 'red' | 'white', THREE.Material>): Foot {
    const { jeans, red, white } = cloth;
    // Creases at the knee and the ankle.
    const wrinkle = (t: number) => 0.0035 * Math.sin(t * 70 + side) * (Math.exp(-(((t - 0.52) / 0.09) ** 2)) + Math.exp(-(((t - 0.96) / 0.08) ** 2)));
    const leg = new Limb(jeans, 60, 28, (t) => 0.094 - 0.032 * t + 0.006 * Math.exp(-(((t - 0.5) / 0.09) ** 2)) + wrinkle(t), v(1, 0, 0), 1.04);
    this.body.add(leg.mesh);
    const group = new THREE.Group();
    for (const [geometry, material] of [[shoe.upper, red], [shoe.rubber, white]] as const) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const sockShape = mergeGeometries([
      new THREE.CapsuleGeometry(0.036, 0.09, 8, 18).rotateX(Math.PI / 2).translate(0, -0.05, -0.055),
      new THREE.CapsuleGeometry(0.036, 0.09, 8, 18).translate(0, 0.005, 0.012),
    ]);
    const sock = new THREE.Mesh(sockShape, white);
    sock.castShadow = true;
    const anchor = new THREE.Object3D();
    this.body.add(anchor, group, sock);
    return { side, leg, shoe: group, sock, anchor, state: 'on', loose: { velocity: v(0, 0, 0), spin: v(0, 0, 0), age: 0 } };
  }

  /** Arms never move relative to the chains, so they are bent once. */
  private addArm(side: number, shirt: THREE.Material, skin: THREE.Material): void {
    const sleeve = new Limb(shirt, 14, 22, (t) => 0.062 - 0.006 * t, v(0, 1, 0.3), 1, [1, 5]);
    sleeve.bend([v(side * 0.2, 0.5, 0.52), v(side * 0.32, 0.46, 0.42), v(side * 0.4, 0.44, 0.32)]);
    const arm = new Limb(skin, 26, 20, (t) => 0.047 - 0.018 * t + 0.004 * Math.sin(t * 5), v(0, 1, 0.3));
    arm.bend([v(side * 0.36, 0.45, 0.38), v(side * 0.42, 0.47, 0.25), v(side * 0.385, 0.57, 0.1), v(side * 0.335, 0.635, 0.02)]);
    this.body.add(sleeve.mesh, arm.mesh);

    const hand = new THREE.Group();
    const part = (geometry: THREE.BufferGeometry, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, skin);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      hand.add(mesh);
      return mesh;
    };
    part(new THREE.SphereGeometry(1, 18, 14), side * 0.03, 0, 0.008).scale.set(0.026, 0.047, 0.036);
    // Each finger is an arc from the palm, around the front of the chain, to a tip on the inner side.
    const reach = Math.PI * 1.3;
    const from = side > 0 ? -reach : Math.PI;
    for (let i = 0; i < 4; i++) {
      const y = 0.034 - i * 0.0218;
      const arc = new THREE.TorusGeometry(0.0265, 0.0108, 10, 18, reach).rotateZ(from).rotateX(Math.PI / 2);
      part(arc, 0, y, -0.002);
      const end = side > 0 ? from : from + reach;
      part(new THREE.SphereGeometry(0.0108, 10, 8), Math.cos(end) * 0.0265, y, -0.002 + Math.sin(end) * 0.0265);
    }
    const thumb = part(new THREE.CapsuleGeometry(0.0118, 0.036, 6, 12), side * 0.012, 0.05, 0.022);
    thumb.rotation.set(0.5, 0, side * 0.9);
    hand.position.set(side * CHAIN_X, 0.665, 0);
    hand.rotation.z = side * 0.06;
    this.body.add(hand);
  }

  private moveShoe(foot: Foot, dt: number): void {
    const { shoe, loose, anchor } = foot;
    foot.sock.visible = foot.state !== 'on';
    shoe.visible = foot.state !== 'gone';
    if (foot.state === 'on') {
      shoe.position.copy(anchor.position);
      shoe.quaternion.copy(anchor.quaternion);
      return;
    }
    loose.age += dt;
    if (foot.state === 'lost') {
      // Drifts up off the foot, then the wind takes it.
      loose.velocity.addScaledVector(v(foot.side * 0.6, 1.6, -4.5), dt * Math.min(1, loose.age));
      shoe.position.addScaledVector(loose.velocity, dt);
      shoe.rotateX(loose.spin.x * dt).rotateY(loose.spin.y * dt).rotateZ(loose.spin.z * dt);
      if (loose.age > 4) foot.state = 'gone';
    } else if (foot.state === 'returning') {
      const t = Math.min(1, loose.age / 1.1);
      const away = (1 - t) ** 2;
      shoe.position.copy(anchor.position).add(v(foot.side * 0.7 * away, 1.5 * away + 0.12 * Math.sin(t * Math.PI), -5 * away));
      shoe.quaternion.copy(anchor.quaternion);
      shoe.rotateX(-away * 9);
      if (t === 1) foot.state = 'on';
    }
  }
}
