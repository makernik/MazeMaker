/**
 * Native geodesic sphere graph: subdivided icosahedron dual.
 * Cells are hexagons and 12 pentagons on the unit sphere.
 * Interface matches OrganicGraph so existing carvers and the solver can plug in.
 */

const PHI = (1 + Math.sqrt(5)) / 2;
const VERTEX_QUANT = 1e10;

/** Frequency n → 10n² + 2 dual cells. Range is ~80–400 for MazeMaker levels. */
export const SPHERE_FREQUENCY_BY_AGE = {
  '3': 3,
  '4-5': 3,
  '6-8': 4,
  '9-11': 5,
  '12-14': 5,
  '15-17': 6,
  '18+': 6,
};

export function cellCountForFrequency(frequency) {
  const n = Math.max(1, Math.floor(frequency));
  return 10 * n * n + 2;
}

export function frequencyForAgeRange(ageRange) {
  return SPHERE_FREQUENCY_BY_AGE[ageRange] ?? SPHERE_FREQUENCY_BY_AGE['9-11'];
}

export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

export function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function add3(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function length3(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function normalize3(a) {
  const len = length3(a);
  if (len < 1e-15) return { x: 0, y: 0, z: 1 };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

/** Angular distance on the unit sphere. */
export function angularDistance(a, b) {
  return Math.acos(clamp(dot3(a, b), -1, 1));
}

export function slerp3(a, b, t) {
  const omega = angularDistance(a, b);
  if (omega < 1e-12) return { x: a.x, y: a.y, z: a.z };
  const so = Math.sin(omega);
  const s0 = Math.sin((1 - t) * omega) / so;
  const s1 = Math.sin(t * omega) / so;
  return normalize3({
    x: a.x * s0 + b.x * s1,
    y: a.y * s0 + b.y * s1,
    z: a.z * s0 + b.z * s1,
  });
}

export function tangentBasis(normal) {
  const n = normalize3(normal);
  const axis = Math.abs(n.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const t1 = normalize3(cross3(axis, n));
  const t2 = cross3(n, t1);
  return { t1, t2 };
}

export function edgeKey(a, b) {
  return a < b ? `${a},${b}` : `${b},${a}`;
}

function vertexKey(v) {
  return `${Math.round(v.x * VERTEX_QUANT)},${Math.round(v.y * VERTEX_QUANT)},${Math.round(v.z * VERTEX_QUANT)}`;
}

function icosahedronVertices() {
  const raw = [];
  for (const s1 of [-1, 1]) {
    for (const s2 of [-1, 1]) {
      raw.push({ x: 0, y: s1, z: s2 * PHI });
      raw.push({ x: s1, y: s2 * PHI, z: 0 });
      raw.push({ x: s1 * PHI, y: 0, z: s2 });
    }
  }
  return raw.map(normalize3);
}

function icosahedronFaces(vertices) {
  let minDist = Infinity;
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const d = length3(sub3(vertices[i], vertices[j]));
      if (d < minDist) minDist = d;
    }
  }
  const adjacent = Array.from({ length: vertices.length }, () => []);
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (length3(sub3(vertices[i], vertices[j])) <= minDist * 1.01) {
        adjacent[i].push(j);
        adjacent[j].push(i);
      }
    }
  }

  const faces = [];
  const seen = new Set();
  for (let i = 0; i < vertices.length; i++) {
    const nbrs = adjacent[i];
    for (let a = 0; a < nbrs.length; a++) {
      for (let b = a + 1; b < nbrs.length; b++) {
        const j = nbrs[a];
        const k = nbrs[b];
        if (!adjacent[j].includes(k)) continue;
        const ids = [i, j, k].sort((x, y) => x - y);
        const key = ids.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        faces.push(orientFace(ids[0], ids[1], ids[2], vertices));
      }
    }
  }
  return faces;
}

function orientFace(i, j, k, vertices) {
  const a = vertices[i];
  const b = vertices[j];
  const c = vertices[k];
  const normal = cross3(sub3(b, a), sub3(c, a));
  const centroid = add3(add3(a, b), c);
  if (dot3(normal, centroid) < 0) return [i, k, j];
  return [i, j, k];
}

function barycentricPoint(a, b, c, n, i, j) {
  const k = n - i - j;
  return normalize3({
    x: a.x * k + b.x * i + c.x * j,
    y: a.y * k + b.y * i + c.y * j,
    z: a.z * k + b.z * i + c.z * j,
  });
}

/**
 * Build the subdivided icosahedron and its dual geodesic graph.
 *
 * @param {number} frequency - Subdivision frequency n (≥ 1). Cell count is 10n²+2.
 * @returns {SphereGraph}
 */
export function buildSphereGraph(frequency) {
  const n = Math.max(1, Math.floor(frequency));
  const icoVerts = icosahedronVertices();
  const icoFaces = icosahedronFaces(icoVerts);

  const primal = [];
  const primalIndex = new Map();

  function intern(point) {
    const key = vertexKey(point);
    const existing = primalIndex.get(key);
    if (existing !== undefined) return existing;
    const id = primal.length;
    primal.push({ id, x: point.x, y: point.y, z: point.z });
    primalIndex.set(key, id);
    return id;
  }

  const triangles = [];
  for (const [ia, ib, ic] of icoFaces) {
    const a = icoVerts[ia];
    const b = icoVerts[ib];
    const c = icoVerts[ic];
    const grid = [];
    for (let i = 0; i <= n; i++) {
      grid[i] = [];
      for (let j = 0; j <= n - i; j++) {
        grid[i][j] = intern(barycentricPoint(a, b, c, n, i, j));
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        const v00 = grid[i][j];
        const v10 = grid[i + 1][j];
        const v01 = grid[i][j + 1];
        triangles.push([v00, v10, v01]);
        if (j < n - i - 1) {
          const v11 = grid[i + 1][j + 1];
          triangles.push([v10, v11, v01]);
        }
      }
    }
  }

  const dualVertices = triangles.map((tri, id) => {
    const a = primal[tri[0]];
    const b = primal[tri[1]];
    const c = primal[tri[2]];
    const centroid = normalize3({
      x: a.x + b.x + c.x,
      y: a.y + b.y + c.y,
      z: a.z + b.z + c.z,
    });
    return { id, x: centroid.x, y: centroid.y, z: centroid.z };
  });

  const incident = Array.from({ length: primal.length }, () => []);
  const neighborSets = Array.from({ length: primal.length }, () => new Set());
  const dualEdgeMap = new Map();

  for (let t = 0; t < triangles.length; t++) {
    const [i, j, k] = triangles[t];
    incident[i].push(t);
    incident[j].push(t);
    incident[k].push(t);
    addPrimalEdge(neighborSets, dualEdgeMap, i, j, t);
    addPrimalEdge(neighborSets, dualEdgeMap, j, k, t);
    addPrimalEdge(neighborSets, dualEdgeMap, k, i, t);
  }

  const dualEdges = [];
  for (const edge of dualEdgeMap.values()) {
    if (edge.faces.length !== 2) continue;
    dualEdges.push({
      a: edge.faces[0],
      b: edge.faces[1],
      cellA: edge.u,
      cellB: edge.v,
    });
  }

  const nodes = primal.map((vertex) => {
    const neighbors = Array.from(neighborSets[vertex.id]).sort((a, b) => a - b);
    const polygonIds = orderIncidentFaces(vertex, incident[vertex.id], dualVertices);
    const polygon = polygonIds.map((fid) => {
      const d = dualVertices[fid];
      return { x: d.x, y: d.y, z: d.z };
    });
    return {
      id: vertex.id,
      x: vertex.x,
      y: vertex.y,
      z: vertex.z,
      neighbors,
      polygon,
      polygonIds,
    };
  });

  const walls = new Set();
  for (const node of nodes) {
    for (const nid of node.neighbors) {
      if (nid > node.id) walls.add(edgeKey(node.id, nid));
    }
  }

  return new SphereGraph(nodes, walls, {
    frequency: n,
    dualVertices,
    dualEdges,
    triangles,
  });
}

function addPrimalEdge(neighborSets, dualEdgeMap, u, v, faceId) {
  neighborSets[u].add(v);
  neighborSets[v].add(u);
  const key = edgeKey(u, v);
  let edge = dualEdgeMap.get(key);
  if (!edge) {
    edge = { u: Math.min(u, v), v: Math.max(u, v), faces: [] };
    dualEdgeMap.set(key, edge);
  }
  if (!edge.faces.includes(faceId)) edge.faces.push(faceId);
}

function orderIncidentFaces(vertex, faceIds, dualVertices) {
  const { t1, t2 } = tangentBasis(vertex);
  return faceIds
    .map((fid) => {
      const d = dualVertices[fid];
      const rel = sub3(d, vertex);
      const x = dot3(rel, t1);
      const y = dot3(rel, t2);
      return { fid, angle: Math.atan2(y, x) };
    })
    .sort((a, b) => a.angle - b.angle || a.fid - b.fid)
    .map((item) => item.fid);
}

/**
 * Sphere graph: unit-sphere cells with neighbor lists and wall state.
 */
export class SphereGraph {
  constructor(nodes, walls, extras = {}) {
    this.nodes = nodes;
    this.walls = walls;
    this.frequency = extras.frequency ?? 1;
    this.dualVertices = extras.dualVertices ?? [];
    this.dualEdges = extras.dualEdges ?? [];
    this.triangles = extras.triangles ?? [];
    this._byId = new Map(nodes.map((n) => [n.id, n]));
  }

  getNode(id) {
    return this._byId.get(id) ?? null;
  }

  getNeighbors(id) {
    const node = this._byId.get(id);
    return node ? node.neighbors : [];
  }

  hasWall(id1, id2) {
    return this.walls.has(edgeKey(id1, id2));
  }

  removeWall(id1, id2) {
    this.walls.delete(edgeKey(id1, id2));
  }

  /** Cell whose center is closest to +Z, ties broken by lowest id. */
  chooseStartFacingCamera() {
    let best = this.nodes[0];
    for (const node of this.nodes) {
      if (node.z > best.z + 1e-15 || (Math.abs(node.z - best.z) <= 1e-15 && node.id < best.id)) {
        best = node;
      }
    }
    return best.id;
  }
}
