import * as THREE from 'three';

/** Size of the box in metres. What leaves on one side comes back on the other. */
const BOX = 14;

/** Rain or snow in a box that travels with the camera. Speed stretches every drop along the way it is passed. */
export class Weather {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly last = new THREE.Vector3();
  private readonly fallen = new THREE.Vector3();
  private hasLast = false;
  /** Metres per second. */
  private readonly fall: number;

  constructor(kind: 'rain' | 'snow', count: number, night: boolean) {
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.attributes.position!);
    const seeds = new Float32Array(count * 3).map(() => Math.random());
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3));
    geometry.instanceCount = count;
    const rain = kind === 'rain';
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        shift: { value: new THREE.Vector3() },
        streak: { value: new THREE.Vector3(0, -1, 0) },
        width: { value: rain ? 0.007 : 0.026 },
        shortest: { value: rain ? 0.3 : 0.026 },
        color: { value: new THREE.Color(rain ? '#c9d6e2' : '#ffffff').multiplyScalar(night ? 0.4 : 1) },
        opacity: { value: rain ? 0.34 : 0.85 },
        round: { value: rain ? 0 : 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 seed;
        uniform vec3 shift, streak;
        uniform float width, shortest;
        varying vec2 vAt;
        varying float vFade;
        void main() {
          vec3 center = (fract(seed + shift) - 0.5) * ${BOX.toFixed(1)};
          float speed = length(streak);
          vec3 along = streak / max(speed, 1e-4);
          vec3 side = normalize(cross(along, center) + vec3(1e-5));
          float size = clamp(speed, shortest, 1.6);
          vec3 at = center + along * position.y * size + side * position.x * width;
          float away = length(center);
          vAt = position.xy * 2.0;
          vFade = smoothstep(0.7, 1.8, away) * smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 3).toFixed(1)}, away) * mix(1.0, 0.45, smoothstep(0.3, 1.6, speed));
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + at, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform float opacity, round;
        varying vec2 vAt;
        varying float vFade;
        void main() {
          float edge = mix(1.0 - abs(vAt.x), 1.0 - length(vAt), round);
          gl_FragColor = vec4(color, opacity * vFade * smoothstep(0.0, 0.5, edge));
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.fall = rain ? 9 : 1.3;
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  update(camera: THREE.Vector3, dt: number): void {
    if (dt <= 0) return;
    this.fallen.y -= this.fall * dt;
    this.fallen.x += this.fall * 0.12 * dt;
    const { shift, streak } = this.material.uniforms as Record<'shift' | 'streak', { value: THREE.Vector3 }>;
    // Kept between 0 and 1 so the shader never loses precision far from the origin.
    shift.value.copy(this.fallen).sub(camera).divideScalar(BOX);
    for (const axis of ['x', 'y', 'z'] as const) shift.value[axis] -= Math.floor(shift.value[axis]);
    const moved = this.hasLast ? camera.clone().sub(this.last) : new THREE.Vector3();
    streak.value.set(this.fall * 0.12, -this.fall, 0).addScaledVector(moved, -1 / dt).multiplyScalar(1 / 90);
    this.last.copy(camera);
    this.hasLast = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
