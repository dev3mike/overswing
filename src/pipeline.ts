import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SCREEN_VERTEX } from './glsl';

/**
 * Draws a frame in four steps: the city, motion blur on the city, the sharp rider on
 * top with a fresh depth range, then bloom and grading.
 */
export class Pipeline {
  readonly riderScene = new THREE.Scene();
  /** Share of a 60 Hz frame the shutter stays open. 0 turns blur off. */
  shutter = 1;
  exposure = 1;
  /** 0 to 1: darkens and pulls colour apart at the edges at speed. */
  rush = 0;

  private readonly world: THREE.WebGLRenderTarget;
  private readonly full: THREE.WebGLRenderTarget;
  private readonly flat: THREE.WebGLRenderTarget;
  private readonly bloom: UnrealBloomPass;
  private readonly blur: THREE.ShaderMaterial;
  private readonly copy: FullScreenQuad;
  private readonly finish: FullScreenQuad;
  private readonly lastView = new THREE.Matrix4();
  private hasLast = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    samples: number,
  ) {
    const options = { type: THREE.HalfFloatType, samples };
    this.world = new THREE.WebGLRenderTarget(1, 1, { ...options, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.full = new THREE.WebGLRenderTarget(1, 1, options);
    this.flat = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.55, 1.05);

    this.blur = new THREE.ShaderMaterial({
      vertexShader: SCREEN_VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D image, depth;
        uniform mat4 toWorld, lastView;
        uniform float strength;
        float jitter(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        void main() {
          vec4 clip = vec4(vUv * 2.0 - 1.0, texture2D(depth, vUv).r * 2.0 - 1.0, 1.0);
          vec4 point = toWorld * clip;
          vec4 before = lastView * vec4(point.xyz / point.w, 1.0);
          vec2 streak = vec2(0.0);
          // A point that was behind the camera has no place on last frame's image.
          if (before.w > 0.0) streak = (vUv - (before.xy / before.w * 0.5 + 0.5)) * strength;
          float size = length(streak);
          streak *= min(size, 0.075) / max(size, 1e-5);
          vec3 sum = vec3(0.0);
          float offset = jitter(gl_FragCoord.xy) - 0.5;
          for (int i = 0; i < 12; i++) {
            float t = (float(i) + 0.5 + offset) / 12.0 - 0.5;
            sum += min(texture2D(image, clamp(vUv + streak * t, 0.001, 0.999)).rgb, vec3(24.0));
          }
          gl_FragColor = vec4(sum / 12.0, 1.0);
        }`,
      uniforms: {
        image: { value: this.world.texture },
        depth: { value: this.world.depthTexture },
        toWorld: { value: new THREE.Matrix4() },
        lastView: { value: this.lastView },
        strength: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blur);
    backdrop.frustumCulled = false;
    backdrop.renderOrder = -1;
    this.riderScene.add(backdrop);

    this.copy = new FullScreenQuad(
      new THREE.ShaderMaterial({
        vertexShader: SCREEN_VERTEX,
        fragmentShader: 'varying vec2 vUv; uniform sampler2D image; void main() { gl_FragColor = texture2D(image, vUv); }',
        uniforms: { image: { value: this.full.texture } },
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.finish = new FullScreenQuad(
      new THREE.ShaderMaterial({
        vertexShader: SCREEN_VERTEX,
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform sampler2D image;
          uniform float exposure, rush;
          vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
          float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
          void main() {
            // Split colours, film curve, saturation, dark corners, sRGB, then grain against banding.
            vec2 c = vUv - 0.5;
            float r = dot(c, c);
            vec2 split = c * r * 0.016 * rush;
            vec3 color = vec3(texture2D(image, vUv - split).r, texture2D(image, vUv).g, texture2D(image, vUv + split).b);
            color = film(color * exposure * 0.82);
            float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = mix(vec3(grey), color, 1.12);
            color *= 1.0 - (0.42 + 0.35 * rush) * smoothstep(0.12, 0.62, r);
            color = mix(color * 12.92, 1.055 * pow(max(color, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
            gl_FragColor = vec4(color + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
          }`,
        uniforms: {
          image: { value: this.flat.texture },
          exposure: { value: 1 },
          rush: { value: 0 },
        },
        depthTest: false,
        depthWrite: false,
      }),
    );
  }

  resize(width: number, height: number): void {
    this.world.setSize(width, height);
    this.full.setSize(width, height);
    this.flat.setSize(width, height);
    this.bloom.setSize(width, height);
    this.hasLast = false;
  }

  /** Prepares every shader a frame needs, all at once and without blocking the page. */
  async compile(world: THREE.Scene, far: THREE.PerspectiveCamera, near: THREE.PerspectiveCamera): Promise<void> {
    const { renderer, bloom } = this;
    const passes = new THREE.Scene();
    // The real passes draw a shape without normals, and that too makes a different shader.
    const quad = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal');
    for (const material of [this.copy.material, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]) {
      passes.add(new THREE.Mesh(quad, material));
    }
    const last = new THREE.Mesh(quad, this.finish.material);

    // three.js builds a different shader for each kind of target, so compile with the one that will be drawn to.
    const compile = (target: THREE.WebGLRenderTarget | null, scene: THREE.Object3D, camera: THREE.Camera) => {
      renderer.setRenderTarget(target);
      return renderer.compileAsync(scene, camera);
    };
    await Promise.all([
      compile(this.world, world, far),
      compile(this.full, this.riderScene, near),
      compile(this.flat, passes, near),
      compile(null, last, near),
    ]);
  }

  /** Call after the camera jumps, so the jump is not blurred. */
  cut(): void {
    this.hasLast = false;
  }

  render(world: THREE.Scene, far: THREE.PerspectiveCamera, near: THREE.PerspectiveCamera, dt: number): void {
    const { renderer } = this;
    renderer.setRenderTarget(this.world);
    renderer.render(world, far);

    const view = new THREE.Matrix4().multiplyMatrices(far.projectionMatrix, far.matrixWorldInverse);
    if (!this.hasLast) this.lastView.copy(view);
    this.blur.uniforms.toWorld!.value.copy(view).invert();
    this.blur.uniforms.strength!.value = dt > 0 ? this.shutter / 60 / dt : 0;
    renderer.setRenderTarget(this.full);
    renderer.render(this.riderScene, near);
    this.lastView.copy(view);
    this.hasLast = true;

    renderer.setRenderTarget(this.flat);
    this.copy.render(renderer);
    this.bloom.render(renderer, this.flat, this.flat, dt, false);

    const finish = (this.finish.material as THREE.ShaderMaterial).uniforms;
    finish.exposure!.value = this.exposure;
    finish.rush!.value = this.rush;
    renderer.setRenderTarget(null);
    this.finish.render(renderer);
  }
}
