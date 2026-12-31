import * as THREE from 'three';
import { inAir } from './atmosphere';
import type { City } from './cities';
import { NOISE } from './glsl';
import { LANDMARKS } from './landmarks';

/** Half the width of the park strip the swing flies along. Nothing tall may stand inside it. */
export const PARK = 48;
/** How far the open square reaches beyond the tower on every side. */
export const PLAZA = 14;

/** Park, path, streets, square and water, all painted on one flat plane. */
export function groundMaterial(city: City, landmarkZ: number, cityRadius: number): THREE.MeshStandardMaterial {
  const { ground, blocks, buildings, landmark, water, weather } = city;
  const { footprint } = LANDMARKS[landmark];
  return inAir(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'ground', {
    uniforms: {
      roadColor: { value: new THREE.Color(ground.road) },
      pavement: { value: new THREE.Color(ground.pavement) },
      grass: { value: new THREE.Color(ground.park) },
      pathColor: { value: new THREE.Color(ground.path) },
      roofA: { value: new THREE.Color(buildings.roofs[0]) },
      roofB: { value: new THREE.Color(buildings.roofs[1]) },
      block: { value: new THREE.Vector3(blocks.x, blocks.z, blocks.road) },
      plaza: { value: new THREE.Vector3(footprint[0] + PLAZA, footprint[1] + PLAZA, landmarkZ) },
      cityRadius: { value: cityRadius },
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
      float outside = abs(g.x) - ${PARK.toFixed(1)};
      vec3 base;
      if (outside < 0.0) {
        // The park, with the path down the middle and paving along its edges.
        base = grass * (0.62 + 0.5 * broad + 0.35 * (grain - 0.5));
        float wobble = 0.5 * (valueNoise(vec2(g.y * 0.35, sign(g.x) * 9.0)) - 0.5);
        float path = smoothstep(soft, -soft, abs(g.x) - 4.6 - wobble);
        vec3 dirt = pathColor * (0.74 + 0.22 * broad + 0.3 * (grain - 0.5));
        dirt *= 1.0 - 0.14 * smoothstep(1.6, 0.0, abs(abs(g.x) - 1.5));
        base = mix(base, dirt, path);
        base = mix(base, pavement * 0.8, smoothstep(-2.6 - soft, -2.6 + soft, outside));
      } else {
        // Streets and blocks. Beyond the last buildings the blocks are painted as roofs.
        float ax = mod(outside, block.x);
        float az = mod(g.y, block.y);
        float street = block.z * 0.72;
        float avenue = smoothstep(soft, -soft, ax - block.z);
        float crossing = smoothstep(soft, -soft, az - street);
        float road = max(avenue, crossing);
        float lane = step(0.5, fract(g.y / 9.0)) * smoothstep(0.16 + soft, 0.16, abs(mod(ax, block.z / 4.0) - block.z / 8.0)) * avenue * (1.0 - crossing);
        float zebra = step(0.5, fract(ax / 1.3)) * avenue * step(abs(az - street - 2.6), 1.6);
        vec3 asphalt = roadColor * (0.82 + 0.25 * broad + 0.18 * (grain - 0.5));
        asphalt = mix(asphalt, vec3(0.72), clamp((lane * 0.7 + zebra * 0.55) * smoothstep(1.2, 0.2, soft), 0.0, 1.0));
        vec3 walk = pavement * (0.72 + 0.2 * broad + 0.14 * (grain - 0.5));
        float away = length(g);
        vec2 lot = floor(vec2(outside / (block.x / 5.0), g.y / (block.y / 3.0)));
        vec3 farRoof = mix(roofA, roofB, hash21(lot + sign(g.x) * 31.0)) * (0.55 + 0.7 * hash21(lot + 5.0));
        walk = mix(walk, farRoof, smoothstep(cityRadius * 0.9, cityRadius, away));
        base = mix(walk, asphalt, road);
      }
      // The square around the tower.
      vec2 fromTower = abs(vec2(g.x, g.y - plaza.z)) - plaza.xy;
      base = mix(base, pavement * (0.7 + 0.3 * step(0.06, min(fract(g.x / 4.0), fract(g.y / 4.0)))), step(max(fromTower.x, fromTower.y), 0.0));
      // The river, with a stone quay on both sides.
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
        // Pools of light under street lamps, and along the path.
        vec2 lamp = vec2(mod(edge, block.x) - block.z * 0.5, mod(g.y, 34.0) - 17.0);
        isRoad *= 1.0 - river;
        float pool = isRoad * (0.18 + 0.5 * exp(-dot(lamp, lamp) * 0.012));
        float walkLight = exp(-pow(length(vec2(abs(g.x) - 6.0, mod(g.y, 26.0) - 13.0)) * 0.2, 2.0)) * step(edge, 0.0);
        totalEmissiveRadiance += vec3(1.0, 0.56, 0.26) * (pool * 0.34 + walkLight * 0.42);
      }`,
  });
}
