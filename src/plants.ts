import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inAir } from './atmosphere';
import type { City } from './cities';
import { paint } from './geometry';
import { NOISE } from './glsl';

type Kind = City['trees']['kind'];

/** One tree, about 9 metres tall. Its colours are multiplied by the colour of each tree drawn. */
export function treeGeometry(kind: Kind, random: () => number): THREE.BufferGeometry {
  switch (kind) {
    case 'leafy':
      return leafyGeometry(random);
    case 'palm':
      return palmGeometry();
    case 'spruce':
      return spruceGeometry();
  }
}

export function treeMaterial(kind: Kind): THREE.MeshStandardMaterial {
  return inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), `tree-${kind}`, {
    fragmentHead: NOISE,
    color: /* glsl */ `
      vec3 leafAt = vWorld * 5.0;
      float leaves = (valueNoise(leafAt.xy + leafAt.z) + valueNoise(leafAt.zy * 1.1 - leafAt.x)) * 0.5;
      ${kind !== 'leafy' ? '' : `
      // Thin out the crown where it is seen edge-on, so its outline is leafy instead of round.
      float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
      if (vWorld.y > 3.4 && leaves > 0.3 + facing * 0.95) discard;`}
      diffuseColor.rgb *= 0.45 + 1.1 * leaves;`,
  });
}

function leafyGeometry(random: () => number): THREE.BufferGeometry {
  const crown = (x: number, y: number, z: number, r: number) => {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const position = blob.attributes.position!;
    const normal = blob.attributes.normal!;
    const v = new THREE.Vector3();
    // Corners are shared by position, so the bumps use the position to stay closed.
    const phase = random() * 9;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
      const bump = 1 + 0.16 * Math.sin(v.x * 7 + phase) * Math.sin(v.y * 6 + phase) + 0.1 * Math.sin(v.z * 9 + phase);
      v.multiplyScalar(r * bump);
      position.setXYZ(i, v.x + x, v.y * 0.86 + y, v.z + z);
    }
    // Darker underneath.
    return paint(blob, (_, py) => new THREE.Color().setScalar(0.55 + 0.5 * THREE.MathUtils.smoothstep(py, y - r, y + r)));
  };
  const trunk = paint(new THREE.CylinderGeometry(0.16, 0.28, 4, 5).toNonIndexed().translate(0, 2, 0), new THREE.Color(0.5, 0.36, 0.3));
  const crowns = [crown(0, 7, 0, 1.9)];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + random();
    crowns.push(crown(Math.cos(a) * 1.5, 5 + random() * 1.1, Math.sin(a) * 1.5, 1.65 + random() * 0.4));
  }
  return mergeGeometries([trunk, ...crowns]);
}

function spruceGeometry(): THREE.BufferGeometry {
  const snow = new THREE.Color(3.2, 2.7, 3.2);
  const needles = new THREE.Color(0.75, 0.85, 0.8);
  const parts = [paint(new THREE.CylinderGeometry(0.14, 0.24, 1.8, 6).translate(0, 0.9, 0), new THREE.Color(0.7, 0.45, 0.35))];
  for (let i = 0; i < 5; i++) {
    const r = 2.3 - i * 0.42;
    const y = 1.3 + i * 1.35;
    // Snow lies on the outer edge of each layer of branches.
    const cone = new THREE.ConeGeometry(r, 2.3, 11, 3).translate(0, y + 1.15, 0);
    parts.push(paint(cone, (_, py) => (py < y + 0.9 ? snow : needles)));
  }
  return mergeGeometries(parts);
}

function palmGeometry(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.16, 0.26, 7, 6).translate(0, 3.5, 0), new THREE.Color(1.5, 1, 0.9))];
  for (let i = 0; i < 9; i++) {
    const frond = new THREE.PlaneGeometry(0.75, 3.4, 1, 4).rotateX(-Math.PI / 2).translate(0, 0, 1.7);
    const position = frond.attributes.position!;
    for (let j = 0; j < position.count; j++) {
      const out = position.getZ(j);
      position.setXYZ(j, position.getX(j) * (1 - out * 0.22), 7 + 0.55 * out - 0.3 * out * out, out);
    }
    frond.computeVertexNormals();
    parts.push(paint(frond.rotateY((i / 9) * Math.PI * 2), '#ffffff'));
  }
  return mergeGeometries(parts);
}
