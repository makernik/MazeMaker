import { dot3, edgeKey, tangentBasis } from '../maze/sphere-graph.js';
import { locateSphere } from './locate.js';

// Both finishes share a footprint. Height changes the appearance only.
export const SPHERE_WALL_WIDTH = 0.016;
const regions = new WeakMap();

// Project each cell onto its tangent plane from the globe center. Great
// circles become lines, so a crossing test works even at a pole or seam.
function project(point, cell) {
  const z = dot3(point, cell.center);
  return { x: dot3(point, cell.t1) / z, y: dot3(point, cell.t2) / z };
}

function buildRegions(maze) {
  const cells = maze.nodes.map(center => ({ center, ...tangentBasis(center), edges: [] }));
  const walls = new Map(maze.polylines.map(line => [edgeKey(line.cellA, line.cellB), line.points]));
  for (const { a, b, cellA, cellB } of maze.graph.dualEdges) {
    const wall = walls.get(edgeKey(cellA, cellB));
    // An opening is the shared line between the actual ends of its walls.
    const points = wall ?? [maze.dualVertices[a], maze.dualVertices[b]];
    for (const id of [cellA, cellB]) {
      const cell = cells[id];
      let from = project(points[0], cell);
      for (let i = 1; i < points.length; i++) {
        const to = project(points[i], cell);
        cell.edges.push({ from, to, solid: Boolean(wall) });
        from = to;
      }
    }
  }
  return cells;
}

function contains(cell, point) {
  const { x, y } = project(point, cell);
  let inside = false;
  for (const { from, to, solid } of cell.edges) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const px = x - from.x;
    const py = y - from.y;
    if (solid) {
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
      if ((px - t * dx) ** 2 + (py - t * dy) ** 2 <= (SPHERE_WALL_WIDTH / 2) ** 2) return null;
    }
    if ((from.y > y) !== (to.y > y) && px < py * dx / dy) inside = !inside;
  }
  return inside;
}

// The nearest center just narrows the search. A curved wall can put a
// hit in an adjacent cell. A hit on the wall itself makes no move.
export function pickSphereCell(point, maze) {
  const nearest = locateSphere(point, maze);
  if (nearest == null || !maze.polylines) return nearest;
  if (!regions.has(maze)) regions.set(maze, buildRegions(maze));
  const cells = regions.get(maze);
  for (const id of [nearest, ...maze.graph.getNeighbors(nearest)]) {
    const result = contains(cells[id], point);
    if (result === true) return id;
    if (result === null) return null;
  }
  return null;
}
