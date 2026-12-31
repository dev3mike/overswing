import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inAir } from './atmosphere';
import type { City } from './cities';

/** An upright box: centre x and z, bottom y, and size. */
export type Block = { x: number; y: number; z: number; w: number; h: number; d: number };

const UP = new THREE.Vector3(0, 1, 0);

function beam(a: THREE.Vector3, b: THREE.Vector3, thickness: number, color: THREE.Color): THREE.BufferGeometry {
  const along = b.clone().sub(a);
  const geometry = new THREE.BoxGeometry(thickness, along.length(), thickness);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()));
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return tint(geometry, color);
}

function tint(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const count = geometry.attributes.position!.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function box(x: number, y: number, z: number, w: number, h: number, d: number, color: THREE.Color) {
  return tint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
}

function merged(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  for (const part of parts) part.dispose();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The Empire State Building's stepped body. It is drawn with the city's own buildings, so it gets windows. */
export function empireBlocks(z: number): Block[] {
  const step = (y: number, h: number, w: number, d: number): Block => ({ x: 0, y, z, w, h, d });
  return [
    step(0, 24, 129, 60),
    step(24, 62, 100, 50),
    step(86, 26, 84, 46),
    step(112, 158, 62, 41),
    step(112, 176, 44, 47),
    step(270, 34, 54, 38),
    step(304, 16, 44, 32),
  ];
}

function empireSpire(z: number): THREE.Mesh {
  const stone = new THREE.Color('#b9a68c');
  const metal = new THREE.Color('#c9c6bf');
  const parts = [
    box(0, 320, z, 26, 8, 22, stone),
    tint(new THREE.CylinderGeometry(5.5, 7.5, 40, 16).translate(0, 348, z), metal),
    tint(new THREE.CylinderGeometry(2.4, 5.5, 13, 16).translate(0, 374.5, z), metal),
    tint(new THREE.CylinderGeometry(0.4, 1.9, 62, 8).translate(0, 412, z), metal),
  ];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    parts.push(box(dx * 6.5, 328, z + dz * 6.5, dx ? 4 : 3, 34, dz ? 4 : 3, stone));
  }
  return merged(parts, inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), 'metal'));
}

interface LatticeShape {
  /** Height, distance of a leg's centre from the axis, and leg width. */
  profile: [number, number, number][];
  decks: { y: number; h: number; size: number; color: string }[];
  mast: { from: number; to: number };
  colorAt: (y: number) => string;
  panel: number;
  thickness: number;
}

/** A four-legged lattice tower: legs follow the profile and join where they meet. */
function lattice(shape: LatticeShape, z: number, material: THREE.Material): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const at = (y: number): [number, number] => {
    const p = shape.profile;
    const i = Math.max(1, p.findIndex((point) => point[0] >= y));
    const [a, b] = [p[i - 1]!, p[i]!];
    const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
    return [THREE.MathUtils.lerp(a[1], b[1], t), THREE.MathUtils.lerp(a[2], b[2], t)];
  };
  const top = shape.profile.at(-1)![0];

  let y = 0;
  while (y < top - 1) {
    const [, width] = at(y);
    const next = Math.min(top, y + Math.max(shape.panel * 0.55, width * 1.05));
    const color = new THREE.Color(shape.colorAt((y + next) / 2));
    const [c0, w0] = at(y);
    const [c1, w1] = at(next);
    // Once the legs meet, the tower is one shaft with its corners at the legs' outer edges.
    const joined = c0 <= w0 / 2 + 0.6;
    const legs: [number, number][] = joined ? [[0, 0]] : [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const half0 = joined ? c0 + w0 / 2 : w0 / 2;
    const half1 = joined ? c1 + w1 / 2 : w1 / 2;
    const thick = shape.thickness * (0.45 + 0.55 * Math.min(1, w0 / shape.profile[0]![2]));
    for (const [sx, sz] of legs) {
      const corner = (level: 0 | 1, i: number) => {
        const [cx, cz] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][i % 4] as [number, number];
        const c = level ? c1 : c0;
        const h = level ? half1 : half0;
        return new THREE.Vector3(sx * c + cx * h, level ? next : y, z + sz * c + cz * h);
      };
      for (let i = 0; i < 4; i++) {
        parts.push(beam(corner(0, i), corner(1, i), thick * 1.5, color));
        parts.push(beam(corner(0, i), corner(1, i + 1), thick * 0.75, color));
        parts.push(beam(corner(0, i + 1), corner(1, i), thick * 0.75, color));
        parts.push(beam(corner(1, i), corner(1, i + 1), thick * 0.85, color));
      }
    }
    y = next;
  }
  for (const deck of shape.decks) {
    parts.push(box(0, deck.y, z, deck.size, deck.h, deck.size, new THREE.Color(deck.color)));
    parts.push(box(0, deck.y + deck.h, z, deck.size * 1.06, 1, deck.size * 1.06, new THREE.Color(deck.color).multiplyScalar(0.8)));
  }
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const h = (shape.mast.to - shape.mast.from) / bands;
    const from = shape.mast.from + i * h;
    const size = THREE.MathUtils.lerp(3.4, 0.7, i / (bands - 1));
    parts.push(box(0, from, z, size, h, size, new THREE.Color(shape.colorAt(from + h / 2))));
  }
  return merged(parts, material);
}

function eiffel(z: number): THREE.Mesh {
  const iron = '#6f4d36';
  return lattice(
    {
      profile: [[0, 50, 25], [57, 32, 16], [115, 17.5, 10.5], [150, 9.6, 9], [190, 5.6, 10], [276, 2.4, 4.8]],
      decks: [
        { y: 55, h: 6, size: 74, color: iron },
        { y: 114, h: 5, size: 44, color: iron },
        { y: 274, h: 9, size: 13, color: iron },
      ],
      mast: { from: 283, to: 330 },
      colorAt: () => iron,
      panel: 9,
      thickness: 1.25,
    },
    z,
    inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }), 'metal'),
  );
}

function tokyoTower(z: number): THREE.Mesh {
  const red = '#ff4a17';
  const white = '#ffe9d2';
  return lattice(
    {
      profile: [[0, 40, 13], [60, 23, 9.5], [125, 11, 8], [160, 7, 9], [250, 3.2, 5.4]],
      decks: [
        { y: 145, h: 11, size: 27, color: '#fff1da' },
        { y: 248, h: 7, size: 12, color: '#fff1da' },
      ],
      mast: { from: 255, to: 333 },
      colorAt: (y) => (y < 145 ? red : Math.floor((y - 145) / 26) % 2 ? red : white),
      panel: 9,
      thickness: 1.3,
    },
    z,
    // Lit from inside at night, warmest low down where the floodlights are.
    inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'tokyo-tower', {
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.62) * mix(1.7, 0.95, smoothstep(0.0, 300.0, vWorld.y));',
    }),
  );
}

function burj(z: number): THREE.Mesh {
  const glass = new THREE.Color('#9fb4bf');
  const steel = new THREE.Color('#d5dade');
  const parts: THREE.BufferGeometry[] = [];
  // Three wings around a core. Each wing steps back in turn, which gives the spiral.
  const steps = 8;
  for (let wing = 0; wing < 3; wing++) {
    const angle = (wing * Math.PI * 2) / 3 + Math.PI / 6;
    for (let i = 0; i < steps; i++) {
      const top = 90 + ((i * 3 + wing) / (steps * 3)) * 500;
      const reach = 58 * (1 - i / steps);
      const radius = 11.5 - i * 0.55;
      const x = Math.cos(angle) * reach;
      const dz = Math.sin(angle) * reach;
      parts.push(tint(new THREE.CylinderGeometry(radius, radius, top, 14).translate(x, top / 2, z + dz), glass));
      parts.push(tint(new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 4, 14).translate(x, top + 2, z + dz), steel));
    }
  }
  const core: [number, number, number][] = [[0, 600, 14], [600, 650, 10], [650, 705, 7], [705, 760, 4.2]];
  for (const [from, to, r] of core) {
    parts.push(tint(new THREE.CylinderGeometry(r, r, to - from, 14).translate(0, (from + to) / 2, z), glass));
  }
  parts.push(tint(new THREE.CylinderGeometry(0.4, 2.6, 68, 10).translate(0, 794, z), steel));
  return merged(
    parts,
    inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.55 }), 'burj', {
      color: /* glsl */ `
        float floors = fract(vWorld.y / 4.0);
        float fine = fwidth(vWorld.y / 4.0);
        float band = mix(smoothstep(0.62, 0.7, floors), 0.35, clamp(fine * 2.0, 0.0, 1.0));
        diffuseColor.rgb *= mix(0.62, 1.12, band);
        diffuseColor.rgb *= mix(1.0, 0.45, smoothstep(0.965, 0.98, fract(vWorld.y / 132.0)));`,
    }),
  );
}

export function buildLandmark(city: City, z: number): THREE.Mesh {
  switch (city.landmark) {
    case 'empire':
      return empireSpire(z);
    case 'eiffel':
      return eiffel(z);
    case 'tokyo':
      return tokyoTower(z);
    case 'burj':
      return burj(z);
  }
}

/** How much ground around the tower must stay empty, as half-width and half-depth. */
export const FOOTPRINT: Record<City['landmark'], [number, number]> = {
  empire: [72, 40],
  eiffel: [80, 80],
  tokyo: [62, 62],
  burj: [95, 95],
};
