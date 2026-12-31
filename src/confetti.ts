import * as THREE from 'three';

const PIECES = 90;
const LIFE = 1.3;

/** Scraps of a burst balloon, blown past the rider. Lives in the rider's space so it stays in view at any speed. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private readonly at = Array.from({ length: PIECES }, () => new THREE.Vector3());
  private readonly velocity = Array.from({ length: PIECES }, () => new THREE.Vector3());
  private age = LIFE;

  constructor() {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.045, 0.07), material, PIECES);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const colors = ['#ff3b3b', '#ffc21a', '#2fa8ff', '#ff6fb1', '#38c172'];
    for (let i = 0; i < PIECES; i++) this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  }

  burst(): void {
    this.age = 0;
    const spread = () => Math.random() - 0.5;
    for (let i = 0; i < PIECES; i++) {
      this.at[i]!.set(spread() * 0.7, 0.35 + spread() * 0.6, -1.5 + spread() * 0.5);
      this.velocity[i]!.set(spread() * 5, 0.8 + spread() * 4.5, -1 + spread() * 3);
    }
  }

  clear(): void {
    this.age = LIFE;
    this.mesh.visible = false;
  }

  update(dt: number, rush: number): void {
    this.age += dt;
    this.mesh.visible = this.age < LIFE;
    if (!this.mesh.visible) return;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const size = new THREE.Vector3().setScalar(Math.min(1, (LIFE - this.age) * 3));
    for (let i = 0; i < PIECES; i++) {
      const v = this.velocity[i]!;
      v.multiplyScalar(Math.exp(-1.8 * dt));
      v.z += (1.5 + 9 * rush) * dt;
      this.at[i]!.addScaledVector(v, dt);
      turn.setFromEuler(euler.set(this.age * 9 + i, this.age * 7 + i * 2, i));
      this.mesh.setMatrixAt(i, matrix.compose(this.at[i]!, turn, size));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
