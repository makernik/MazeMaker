import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

// Sampled centerlines in world coordinates. A globe supplies its radial
// normal at each point. A flat board can supply the same normal everywhere.
// The shoulders and half-round end caps share a cross section and one mesh.
export function raisedWallGeometry(paths, normalAt, { width, height, inset = 0 }) {
  const r = width / 2;
  const shoulder = Math.min(r * 0.65, height);
  // Lateral distance, height and the angle of the outward normal from up.
  const half = [
    [r, -inset, Math.PI / 2],
    [r, height - shoulder, Math.PI / 2],
    [r - shoulder * (1 - Math.SQRT1_2), height - shoulder * (1 - Math.SQRT1_2), Math.PI / 4],
    [r - shoulder, height, 0],
  ];
  const profile = [...half, ...half.slice().reverse().map(([s, h, a]) => [-s, h, -a])];
  const positions = [], normals = [], indices = [];
  const up = new Vector3(), side = new Vector3(), tangent = new Vector3();
  const v = new Vector3(), radial = new Vector3();

  function vertex(p, axis, [s, h, angle]) {
    v.copy(p).addScaledVector(axis, s).addScaledVector(up, h);
    positions.push(v.x, v.y, v.z);
    v.copy(up).multiplyScalar(Math.cos(angle)).addScaledVector(axis, Math.sin(angle));
    normals.push(v.x, v.y, v.z);
    return positions.length / 3 - 1;
  }

  function cap(p, start) {
    const center = vertex(p, side, [0, height, 0]);
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      radial.copy(side).multiplyScalar(start ? 1 : -1).applyAxisAngle(up, i * Math.PI / steps);
      for (const entry of half) vertex(p, radial, entry);
      if (!i) continue;
      const end = positions.length / 3 - 1;
      for (let j = end - half.length + 1; j < end; j++) {
        const k = j - half.length;
        indices.push(k, j, k + 1, j, j + 1, k + 1);
      }
      indices.push(end - half.length, end, center);
    }
  }

  for (const path of paths) {
    if (path.length < 2) continue;
    let previous;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      up.copy(normalAt(p)).normalize();
      tangent.subVectors(path[i + 1] ?? p, path[i - 1] ?? p);
      side.crossVectors(up, tangent).normalize();
      const row = positions.length / 3;
      for (const entry of profile) vertex(p, side, entry);
      if (i) {
        for (let j = 0; j < profile.length - 1; j++) {
          const a = previous + j, b = row + j;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
      if (i === 0 || i === path.length - 1) cap(p, i === 0);
      previous = row;
    }
  }
  const result = new BufferGeometry();
  result.setAttribute('position', new Float32BufferAttribute(positions, 3));
  result.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  result.setIndex(indices);
  return result;
}
