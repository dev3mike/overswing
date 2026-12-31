import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

/** One colour, or a colour for each place on the shape. */
export type Paint = THREE.ColorRepresentation | ((x: number, y: number, z: number) => THREE.ColorRepresentation);

/** Colours every corner of a shape, so parts of different colours can be merged and drawn as one. */
export function paint(geometry: THREE.BufferGeometry, color: Paint): THREE.BufferGeometry {
  const position = geometry.attributes.position!;
  const colors = new Float32Array(position.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    c.set(typeof color === 'function' ? color(position.getX(i), position.getY(i), position.getZ(i)) : color).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Shapes can only be merged when all or none of them are indexed. */
export function unindexed(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

/** A square bar from one point to another. */
export function beam(from: THREE.Vector3, to: THREE.Vector3, thickness: number): THREE.BufferGeometry {
  const along = to.clone().sub(from);
  const geometry = new THREE.BoxGeometry(thickness, along.length(), thickness);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()));
  return geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}
