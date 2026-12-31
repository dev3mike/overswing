import * as THREE from 'three';
import { inAir } from './atmosphere';
import type { City } from './cities';
import { NOISE } from './glsl';

/**
 * Walls, windows and roofs for boxes one unit in size, stretched to the size of each building.
 * Each instance needs a `seed` from 0 to 1, which decides its windows, roof and signs.
 */
export function facadeMaterial(style: City['buildings']): THREE.MeshStandardMaterial {
  return inAir(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'facade', {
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
        // Roof: patches of colour inside a pale rim.
        vec2 toEdge = vSize.xz * 0.5 - abs(vMetres.xz);
        float edge = min(toEdge.x, toEdge.y);
        float soft = fwidth(edge) + 0.05;
        vec3 roof = vSeed < 0.4 ? roofA : vSeed < 0.75 ? roofB : roofC;
        vec2 panel = floor(vMetres.xz / 5.0 + vSeed * 40.0);
        roof *= 0.72 + 0.36 * hash21(panel) + 0.2 * (valueNoise(vMetres.xz * 0.7) - 0.5);
        roof *= 1.0 - 0.35 * smoothstep(2.2, 0.7, edge);
        diffuseColor.rgb = mix(roof, diffuseColor.rgb * 1.08, smoothstep(0.7 + soft, 0.7 - soft, edge));
      } else {
        // Wall: a grid of windows that fades to an even grey before it gets too fine to draw.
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
        // Neon signs down the side of some buildings.
        if (night > 0.5 && vSeed > 0.8 && vSize.y > 26.0) {
          float strip = step(abs(across - wide * 0.32), 1.5) * step(vSize.y * 0.35, vMetres.y) * step(vMetres.y, vSize.y * 0.9);
          vec3 neon = vSeed > 0.95 ? vec3(1.0, 0.12, 0.4) : vSeed > 0.9 ? vec3(0.1, 0.8, 1.0) : vSeed > 0.85 ? vec3(1.0, 0.42, 0.08) : vec3(0.35, 0.3, 1.0);
          glow = mix(glow, neon * 2.4, strip);
        }
      }`,
    roughness: 'roughnessFactor = mix(roughnessFactor, 0.18, glass);',
    emissive: 'totalEmissiveRadiance += glow;',
  });
}
