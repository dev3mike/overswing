import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { City } from './cities';
import { HASH, SCREEN_VERTEX } from './glsl';

/** Values every world material shares. One object, so changing the city updates all of them. */
export const air = {
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  hazeColor: { value: new THREE.Vector3() },
  hazeGlow: { value: new THREE.Vector3() },
  hazeDensity: { value: 0 },
  hazeFalloff: { value: 1 },
  night: { value: 0 },
  time: { value: 0 },
};

/** The colour of far-away air in a direction. The sky's horizon uses the same function, so they always meet. */
const HAZE_GLSL = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 hazeColor;
uniform vec3 hazeGlow;
vec3 hazeIn(vec3 dir) {
  float s = max(dot(dir, sunDir), 0.0);
  return hazeColor + hazeGlow * (0.55 * pow(s, 10.0) + 0.22 * pow(s, 2.5));
}`;

/** Straight ahead is -z, and angles are in degrees. */
export function sunDirection(azimuth: number, elevation: number): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(azimuth);
  const e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Points the shared values at a city. */
export function setAir(city: City): void {
  air.sunDir.value.copy(sunDirection(city.sun.azimuth, city.sun.elevation));
  air.hazeColor.value.fromArray(city.sky.haze);
  air.hazeGlow.value.fromArray(city.sky.glow);
  air.hazeDensity.value = city.haze.density;
  air.hazeFalloff.value = city.haze.falloff;
  air.night.value = city.sky.night ? 1 : 0;
}

export interface ShaderEdit {
  uniforms?: Record<string, THREE.IUniform>;
  vertexHead?: string;
  /** Runs before the vertex is projected. May move `transformed`. */
  vertexBody?: string;
  fragmentHead?: string;
  /** Runs once the base colour is known. May change `diffuseColor`. */
  color?: string;
  /** May change `roughnessFactor`. */
  roughness?: string;
  /** May add to `totalEmissiveRadiance`. */
  emissive?: string;
}

/**
 * Adds distance haze, and any custom surface code, to a built-in material. `vWorld` is the world position.
 * Materials with the same `key` share one shader, so they must have the same code.
 */
export function inAir<T extends THREE.Material>(material: T, key: string, edit: ShaderEdit = {}): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air, edit.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\nuniform float time;\n${edit.vertexHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${edit.vertexBody ?? ''}`)
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vec4 worldPoint = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          worldPoint = instanceMatrix * worldPoint;
        #endif
        vWorld = (modelMatrix * worldPoint).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vWorld;
        uniform float hazeDensity;
        uniform float hazeFalloff;
        uniform float night;
        uniform float time;
        ${HAZE_GLSL}
        ${edit.fragmentHead ?? ''}`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${edit.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${edit.roughness ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${edit.emissive ?? ''}`)
      .replace(
        '#include <fog_fragment>',
        /* glsl */ `
        vec3 ray = vWorld - cameraPosition;
        float rayLength = length(ray);
        float rise = ray.y / hazeFalloff;
        float thinning = abs(rise) < 0.001 ? 1.0 : (1.0 - exp(-rise)) / rise;
        float depthOfAir = hazeDensity * exp(-max(cameraPosition.y, 0.0) / hazeFalloff) * thinning * rayLength;
        gl_FragColor.rgb = mix(hazeIn(ray / rayLength), gl_FragColor.rgb, exp(-depthOfAir));`,
      );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

const SKY_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform vec3 zenith, middle, cloudLit, cloudShade, sunColor;
uniform float cover, night, mountain;
${HAZE_GLSL}
${HASH}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < 7; i++) {
    sum += size * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.0;
    size *= 0.5;
  }
  return sum;
}
float cloud(vec2 p) {
  vec2 warp = vec2(fbm(p * 0.7 + 3.0), fbm(p * 0.7 + 41.0));
  float broad = fbm(p * 0.45 + 9.0);
  float shape = fbm(p + 1.5 * warp) * 0.72 + broad * 0.34;
  return smoothstep(1.0 - cover, 1.32 - cover, shape + 0.02);
}

void main() {
  float around = (vUv.x - 0.5) * 6.28318530718;
  float up = (vUv.y - 0.5) * 3.14159265359;
  vec3 dir = vec3(cos(around) * cos(up), sin(up), sin(around) * cos(up));
  float h = max(dir.y, 0.0);
  float toSun = max(dot(dir, sunDir), 0.0);

  vec3 color = mix(middle, zenith, smoothstep(0.08, 0.75, h));
  color += hazeGlow * (0.1 * pow(toSun, 4.0) + 0.3 * pow(toSun, 32.0));

  if (night > 0.5) {
    vec2 cell = vec2(around, up) * vec2(150.0 * max(cos(up), 0.2), 150.0);
    vec2 id = floor(cell);
    float star = step(0.985, hash21(id)) * smoothstep(0.22, 0.0, length(fract(cell) - 0.5));
    color += star * (0.3 + 1.2 * hash21(id + 7.0)) * smoothstep(0.05, 0.4, h);
  }

  float disc = night > 0.5 ? smoothstep(0.99945, 0.99965, toSun) : smoothstep(0.9993, 0.9997, toSun);
  color += sunColor * disc * (night > 0.5 ? 2.2 : 30.0);

  // Clouds, brighter on the side that faces the sun.
  if (dir.y > 0.01) {
    vec2 p = dir.xz / (dir.y + 0.16) * 1.5;
    float d = cloud(p);
    float towardSun = cloud(p + normalize(sunDir.xz) * 0.16);
    float light = clamp(0.62 + 0.9 * (d - towardSun) + 0.35 * pow(toSun, 3.0), 0.0, 1.0);
    light *= 1.0 - 0.35 * d;
    vec3 puff = mix(cloudShade, cloudLit, light) + hazeGlow * pow(toSun, 9.0) * (1.0 - d) * 0.9;
    color = mix(color, puff, d * mix(0.93, 1.0, smoothstep(0.6, 0.72, cover)) * smoothstep(0.01, 0.16, dir.y));
  }

  color = mix(hazeIn(dir), color, 1.0 - exp(-h * 9.0));

  if (mountain > 0.5) {
    float x = around + 1.5707963 + 0.42;
    float ridge = 0.105 * pow(max(1.0 - abs(x) / 0.36, 0.0), 1.55);
    ridge = min(ridge, 0.088 + 0.002 * sin(x * 160.0));
    float peak = smoothstep(ridge + 0.0015, ridge - 0.0015, up) * step(0.001, ridge) * step(0.0, up);
    vec3 rock = mix(hazeIn(dir) * 0.55, vec3(0.03, 0.035, 0.08), smoothstep(0.0, 0.06, up));
    float snow = smoothstep(0.062, 0.076, up + 0.012 * noise(vec2(x * 60.0, 2.0)));
    color = mix(color, mix(rock, vec3(0.2, 0.22, 0.36), snow), peak);
  }
  gl_FragColor = vec4(color, 1.0);
}`;

/** Draws the whole sky once into a texture. Call `setAir` first. */
export function bakeSky(renderer: THREE.WebGLRenderer, city: City, width: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, width / 2, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
  });
  target.texture.mapping = THREE.EquirectangularReflectionMapping;
  const material = new THREE.ShaderMaterial({
    vertexShader: SCREEN_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    uniforms: {
      sunDir: air.sunDir,
      hazeColor: air.hazeColor,
      hazeGlow: air.hazeGlow,
      zenith: { value: city.sky.zenith },
      middle: { value: city.sky.middle },
      cloudLit: { value: city.sky.cloudLit },
      cloudShade: { value: city.sky.cloudShade },
      sunColor: { value: new THREE.Color(city.sun.color) },
      cover: { value: city.sky.cloudCover },
      night: { value: city.sky.night ? 1 : 0 },
      mountain: { value: city.sky.mountain ? 1 : 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(null);
  quad.dispose();
  material.dispose();
  return target;
}
