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

/** Glass with a pale line at every floor. */
function glassMaterial(key: string, floor: number, roughness = 0.22): THREE.MeshStandardMaterial {
  return inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0.5 }), key, {
    color: /* glsl */ `
      float level = vWorld.y / ${floor.toFixed(2)};
      float band = mix(smoothstep(0.62, 0.7, fract(level)), 0.35, clamp(fwidth(level) * 2.0, 0.0, 1.0));
      diffuseColor.rgb *= mix(0.68, 1.15, band);`,
  });
}

function drum(y: number, h: number, top: number, bottom: number, z: number, color: string, sides = 20, x = 0) {
  return tint(new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + h / 2, z), new THREE.Color(color));
}

function ball(y: number, r: number, z: number, color: string, x = 0) {
  return tint(new THREE.SphereGeometry(r, 32, 20).translate(x, y, z), new THREE.Color(color));
}

function cityHall(z: number): THREE.Mesh {
  const brick = new THREE.Color('#9a4a35');
  const copper = '#7fb09a';
  const gold = '#f3c04a';
  const parts = [
    // The tower leans in slightly, as the real one does.
    tint(new THREE.CylinderGeometry(9.2, 11.2, 82, 4).rotateY(Math.PI / 4).translate(0, 41, z), brick),
    box(0, 82, z, 14.6, 1.6, 14.6, new THREE.Color(copper)),
    box(0, 92.5, z, 9.5, 1.2, 9.5, new THREE.Color(copper)),
    drum(93.7, 4.5, 2.6, 4.2, z, copper, 8),
    drum(98.2, 3.6, 0.5, 1.7, z, copper, 8),
    drum(101.8, 4.2, 0.16, 0.2, z, gold, 8),
  ];
  for (const x of [-1, 0, 1]) for (const dz of [-1, 0, 1]) if (x || dz) parts.push(box(x * 3.9, 83.6, z + dz * 3.9, 1.1, 9, 1.1, new THREE.Color(copper)));
  for (const x of [-1.2, 0, 1.2]) parts.push(tint(new THREE.TorusGeometry(0.5, 0.18, 6, 14).rotateX(Math.PI / 2).translate(x, 104 + (x ? 0 : 0.9), z), new THREE.Color(gold)));
  // The halls behind it, around a courtyard.
  for (const [x, dz, w, d] of [[-36, 6, 62, 14], [-36, -34, 62, 14], [-60, -14, 14, 40], [-8, -20, 14, 28]] as const) {
    parts.push(box(x, 0, z + dz, w, 21, d, brick), box(x, 21, z + dz, w + 1, 2.4, d + 1, new THREE.Color('#dfe6ee')));
  }
  return merged(
    parts,
    inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 'brick', {
      color: /* glsl */ `
        if (diffuseColor.r > diffuseColor.g * 2.2) {
          vec2 slot = vec2((vWorld.x + vWorld.z) / 3.4, vWorld.y / 6.5);
          vec2 soft = fwidth(slot);
          vec2 f = abs(fract(slot) - 0.5);
          float opening = smoothstep(0.13 + soft.x, 0.13, f.x) * smoothstep(0.3 + soft.y, 0.3, f.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.05, 0.07), opening * 0.85 * (1.0 - smoothstep(0.3, 0.8, soft.x)));
        }`,
    }),
  );
}

function karlatornet(z: number, shore: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const floors = 74;
  const h = 246 / floors;
  for (let i = 0; i < floors; i++) {
    const t = i / floors;
    // Straight, then a quarter turn through the middle, then straight again.
    const turn = THREE.MathUtils.smoothstep(t, 0.36, 0.62) * (Math.PI / 2);
    const size = 31 - 3.5 * t;
    const slab = new THREE.BoxGeometry(size, h, size).rotateY(turn).translate(0, (i + 0.5) * h, z);
    parts.push(tint(slab, new THREE.Color(i % 2 ? '#b9c6cf' : '#a5b4bf')));
  }
  parts.push(box(24, 0, z + 6, 34, 24, 40, new THREE.Color('#93a3ae')));
  const mesh = merged(parts, glassMaterial('glass-karla', h));

  // Shipyard cranes on the quay.
  const orange = new THREE.Color('#e8602a');
  const crane: THREE.BufferGeometry[] = [];
  for (const [cz, size] of [[-40, 1], [-190, 0.72], [130, 0.6]] as const) {
    const x = -shore - 22;
    const top = 84 * size;
    const point = (dx: number, y: number, dz: number) => new THREE.Vector3(x + dx * size, y, cz + dz * size);
    for (const end of [-34, 34]) {
      for (const foot of [-9, 9]) crane.push(beam(point(end, 0, foot), point(end, top, foot * 0.35), 3.2 * size, orange));
      crane.push(beam(point(end, top * 0.45, -6), point(end, top * 0.45, 6), 2 * size, orange));
    }
    for (const rail of [-3.5, 3.5]) crane.push(beam(point(-58, top, rail), point(50, top, rail), 4.5 * size, orange));
    crane.push(box(x - 8, top - 7 * size, cz, 8 * size, 6 * size, 8 * size, new THREE.Color('#e9e4d8')));
  }
  mesh.add(merged(crane, inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 'metal')));
  return mesh;
}

function shard(z: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  // Overlapping slivers of glass that lean in and never quite meet.
  const slivers: [number, number, number, number][] = [
    [0, 310, 33, 6], [0.9, 298, 34, 5], [1.7, 288, 33, 7], [2.6, 302, 34, 5], [3.5, 282, 33, 6], [4.4, 294, 34, 5], [5.3, 278, 33, 6],
  ];
  slivers.forEach(([angle, top, reach], i) => {
    const wide = 15;
    const sliver = new THREE.BoxGeometry(wide * 2, top, 3, 1, 1, 1).translate(0, top / 2, 0);
    const position = sliver.attributes.position!;
    for (let j = 0; j < position.count; j++) {
      const up = position.getY(j) / top;
      position.setXYZ(j, position.getX(j) * (1 - up * 0.86), position.getY(j), position.getZ(j) + reach * (1 - up) * 0.9 + 1.4);
    }
    sliver.computeVertexNormals();
    parts.push(tint(sliver.rotateY(angle).translate(0, 0, z), new THREE.Color(i % 2 ? '#a9c0cc' : '#c0d2da')));
  });
  parts.push(drum(0, 286, 2.5, 30, z, '#7f98a6', 8));
  return merged(parts, glassMaterial('glass-shard', 3.9, 0.14));
}

function fernsehturm(z: number): THREE.Mesh {
  const concrete = '#c9c4ba';
  const steel = '#d3d9de';
  const parts = [
    drum(0, 24, 9.5, 17, z, concrete, 28),
    drum(24, 176, 4.6, 9.5, z, concrete, 28),
    ball(216, 16, z, steel),
    drum(230, 18, 3.4, 5.4, z, concrete),
    drum(213.5, 5, 16.35, 16.35, z, '#39434c', 40),
    drum(248, 5, 4.6, 4.6, z, steel),
  ];
  for (let i = 0; i < 9; i++) {
    const r = THREE.MathUtils.lerp(2.5, 0.5, i / 8);
    parts.push(drum(253 + i * 12.8, 12.8, r * 0.92, r, z, i % 2 ? '#f1ece2' : '#d6342a', 10));
  }
  return merged(parts, inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.3 }), 'metal'));
}

function orientalPearl(z: number): THREE.Mesh {
  const pink = '#ff3f8e';
  const violet = '#8a6bff';
  const parts = [ball(93, 25, z, pink), ball(272, 22.5, z, pink), ball(342, 7.5, z, pink)];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const [x, dz] = [Math.cos(a) * 11, Math.sin(a) * 11];
    parts.push(drum(0, 270, 4.5, 4.5, z + dz, violet, 16, x));
    parts.push(beam(new THREE.Vector3(Math.cos(a) * 56, 0, z + Math.sin(a) * 56), new THREE.Vector3(x, 88, z + dz), 7, new THREE.Color(violet)));
    for (let j = 0; j < 2; j++) parts.push(ball(148 + j * 44 + i * 12, 6.2, z + dz, pink, x));
  }
  parts.push(drum(290, 50, 3, 5, z, violet), drum(348, 46, 1.6, 2.6, z, '#e8dcff'), drum(394, 74, 0.35, 1.5, z, '#ffb0d4', 8));
  return merged(
    parts,
    inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), 'pearl', {
      emissive: /* glsl */ `
        // Rows of lights that climb the tower.
        float row = vWorld.y / 5.0;
        float wave = 0.65 + 0.5 * sin(row * 0.7 - time * 2.4);
        float line = mix(smoothstep(0.35, 0.5, abs(fract(row) - 0.5)), 0.3, clamp(fwidth(row) * 2.0, 0.0, 1.0));
        totalEmissiveRadiance += diffuseColor.rgb * (0.55 + 1.5 * line * wave);`,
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
    case 'cityhall':
      return cityHall(z);
    case 'karla':
      return karlatornet(z, city.water?.from ?? 0);
    case 'eiffel':
      return eiffel(z);
    case 'shard':
      return shard(z);
    case 'fernseh':
      return fernsehturm(z);
    case 'tokyo':
      return tokyoTower(z);
    case 'pearl':
      return orientalPearl(z);
    case 'burj':
      return burj(z);
  }
}

/** How much ground around the tower must stay empty, as half-width and half-depth. */
export const FOOTPRINT: Record<City['landmark'], [number, number]> = {
  empire: [72, 40],
  cityhall: [72, 48],
  karla: [50, 40],
  eiffel: [80, 80],
  shard: [46, 46],
  fernseh: [52, 52],
  tokyo: [62, 62],
  pearl: [76, 76],
  burj: [95, 95],
};
