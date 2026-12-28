/**
 * Playable 3D Sphere renderer. Three.js is imported only from this module,
 * which itself loads only after Sphere mode is selected.
 */

import { locateSphere } from './locate.js';
import { currentHintKeys } from './session.js';
import {
  isInSphereRim,
  isNearTraceTip,
  shouldDrawPointer,
  surfacePath,
} from './sphere-controls.js';

const SPHERE_COLOR = 0xe9e4da;
const WALL_COLOR = 0x192a3a;
const TRACE_COLOR = 0x9b6347;
const SOLVED_COLOR = 0x2e6a57;
const HINT_COLOR = 0x41464a;
const WALL_RADIUS = 1.004;
const TRACE_RADIUS = 1.008;
const PIN_RADIUS = 1.03;

/**
 * @param {HTMLElement} container
 * @param {{
 *   onTracePoint?: Function,
 *   onTapCell?: Function,
 *   onStatus?: Function,
 * }} [handlers]
 */
export async function createSphereView(container, handlers = {}) {
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const { Line2 } = await import('three/addons/lines/Line2.js');
  const { LineMaterial } = await import('three/addons/lines/LineMaterial.js');
  const { LineGeometry } = await import('three/addons/lines/LineGeometry.js');

  const { LineSegments2 } = await import('three/addons/lines/LineSegments2.js');
  const { LineSegmentsGeometry } = await import('three/addons/lines/LineSegmentsGeometry.js');
  const canvas = document.createElement('canvas');
  canvas.id = 'sphere-canvas';
  canvas.className = 'sphere-canvas';
  canvas.setAttribute('aria-label', 'Sphere maze. Draw a path from Start to Finish.');
  canvas.tabIndex = 0;


  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'low-power',
  });
  container.appendChild(canvas);
  renderer.setClearColor(SPHERE_COLOR, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SPHERE_COLOR);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
  camera.position.set(0, 0.18, 2.85);

  const hemi = new THREE.HemisphereLight(0xfffaf2, 0xd8d0c4, 1.15);
  const key = new THREE.DirectionalLight(0xfff8ee, 1.35);
  key.position.set(2.1, 2.8, 2.6);
  const fill = new THREE.DirectionalLight(0xe9e4da, 0.55);
  fill.position.set(-2.4, -0.6, 1.2);
  // Keep the illuminated face toward the viewer even at the far pole.
  camera.add(key, fill);
  scene.add(hemi, camera);

  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.MeshLambertMaterial({
      color: SPHERE_COLOR,
    }),
  );
  scene.add(globe);

  const wallGroup = new THREE.Group();
  const traceGroup = new THREE.Group();
  const hintGroup = new THREE.Group();
  const pinGroup = new THREE.Group();
  scene.add(wallGroup, traceGroup, hintGroup, pinGroup);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.62;
  controls.maxDistance = 4.4;
  controls.rotateSpeed = 0.82;
  controls.zoomSpeed = 0.65;
  controls.touches.ONE = THREE.TOUCH.ROTATE;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  controls.target.set(0, 0, 0);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  const projected = new THREE.Vector3();

  let maze = null;
  let playState = null;
  let frame = 0;
  let disposed = false;
  let pointerMode = 'auto';
  let drawing = false;
  let lastHit = null;
  let pointerDownAt = 0;
  let pointerDownPos = null;
  let activePointers = new Set();
  let moved = false;

  const wallMaterial = new LineMaterial({
    color: WALL_COLOR,
    linewidth: 2.6,
    worldUnits: false,
    dashed: false,
  });
  const traceMaterial = new LineMaterial({
    color: TRACE_COLOR,
    linewidth: 4.2,
    worldUnits: false,
  });
  const solvedMaterial = new LineMaterial({
    color: SOLVED_COLOR,
    linewidth: 4.4,
    worldUnits: false,
  });
  const historyMaterial = new LineMaterial({ color: 0x458581, linewidth: 3.3 });
  const hintMaterial = new LineMaterial({
    color: HINT_COLOR,
    linewidth: 2.4,
    worldUnits: false,
    dashed: true,
    dashSize: 0.045,
    gapSize: 0.03,
  });

  function size() {
    const rect = container.getBoundingClientRect();
    const width = Math.max(2, Math.round(rect.width));
    const height = Math.max(2, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
    wallMaterial.resolution.set(width * dpr, height * dpr);
    traceMaterial.resolution.set(width * dpr, height * dpr);
    solvedMaterial.resolution.set(width * dpr, height * dpr);
    historyMaterial.resolution.set(width * dpr, height * dpr);
    hintMaterial.resolution.set(width * dpr, height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    requestFrame();
    return { width, height };
  }

  function disposeObject(object) {
    object.traverse((child) => {
      child.geometry?.dispose();
      if (child.isMesh && !child.isLineSegments2) child.material?.dispose();
    });
  }

  function clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject(child);
    }
  }

  function scaledPoints(points, radius) {
    const out = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      out.push(p.x * radius, p.y * radius, p.z * radius);
    }
    return out;
  }

  function makeLine(points, radius, material) {
    if (!points || points.length < 2) return null;
    const geometry = new LineGeometry();
    geometry.setPositions(scaledPoints(points, radius));
    const line = new Line2(geometry, material);
    line.computeLineDistances();
    return line;
  }

  function rebuildWalls() {
    clearGroup(wallGroup);
    if (!maze) return;
    // Each wall is a separate polyline. Batch disjoint pairs in one draw call.
    const segments = [];
    for (const { points } of maze.polylines) {
      for (let i = 1; i < points.length; i++) {
        segments.push(...scaledPoints([points[i - 1], points[i]], WALL_RADIUS));
      }
    }
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(segments);
    wallGroup.add(new LineSegments2(geometry, wallMaterial));
  }

  function pinMesh(node, color) {
    const group = new THREE.Group();
    const normal = new THREE.Vector3(node.x, node.y, node.z).normalize();
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.018, 0.09, 10),
      new THREE.MeshLambertMaterial({ color }),
    );
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 16, 12),
      new THREE.MeshLambertMaterial({ color }),
    );
    stem.position.copy(normal.clone().multiplyScalar(PIN_RADIUS + 0.028));
    head.position.copy(normal.clone().multiplyScalar(PIN_RADIUS + 0.078));
    stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    group.add(stem, head);
    return group;
  }

  // Local +Z is the surface normal. A diamond and a cross remain
  // distinguishable even when the player cannot tell their colors apart.
  function badge(id, kind) {
    const normal = new THREE.Vector3().copy(maze.graph.getNode(Number(id)));
    const group = new THREE.Group();
    const r = Math.min(0.063, maze.cellRadius * 0.49);
    group.position.copy(normal).multiplyScalar(1.014);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const part = (geometry, color, z = 0) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
      mesh.position.z = z;
      group.add(mesh);
      return mesh;
    };
    if (kind === 'trap') {
      part(new THREE.CircleGeometry(r, 32), 0xaf372a);
      for (const sign of [-1, 1]) {
        part(new THREE.BoxGeometry(r * 1.48, r * 0.32, r * 0.18), 0xfffaf2, 0.002).rotation.z = sign * Math.PI / 4;
      }
    } else {
      const lit = kind === 'lit';
      part(new THREE.CircleGeometry(r, 32), lit ? 0x19665f : 0x69400d);
      const jewel = new THREE.Mesh(
        new THREE.OctahedronGeometry(r * 0.86),
        new THREE.MeshStandardMaterial({
          color: lit ? 0x5bd6c3 : 0xffbb22, emissive: lit ? 0x136154 : 0x9f4900,
          roughness: 0.32, flatShading: true,
        }),
      );
      jewel.position.z = 0.006;
      group.add(jewel);
      part(new THREE.RingGeometry(r * 1.1, r * 1.23, 32), lit ? 0x19665f : 0x87521f);
    }
    return group;
  }

  function rebuildPins() {
    clearGroup(pinGroup);
    if (!maze) return;
    const start = maze.graph.getNode(maze.startId);
    const finish = maze.graph.getNode(maze.finishId);
    if (start) pinGroup.add(pinMesh(start, WALL_COLOR));
    if (finish) pinGroup.add(pinMesh(finish, SOLVED_COLOR));
    if (maze.expedition) {
      const { found, spent } = playState.exploration;
      for (const id of maze.expedition.beacons) pinGroup.add(badge(id, found.has(id) ? 'lit' : 'beacon'));
      if (!spent) pinGroup.add(badge(maze.expedition.trap, 'trap'));
    }
  }

  function tracePoints() {
    if (!playState?.trace?.stack?.length) return [];
    return playState.trace.stack.map((key) => {
      const node = maze.graph.getNode(Number(key));
      return { x: node.x, y: node.y, z: node.z };
    });
  }

  function drawHistory() {
    const segments = [];
    for (const edge of playState.exploration.passages) {
      const points = surfacePath(edge.split('|').map(playState.topology.center));
      for (let i = 1; i < points.length; i++) {
        segments.push(...scaledPoints([points[i - 1], points[i]], TRACE_RADIUS - 0.003));
      }
    }
    if (!segments.length) return;
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(segments);
    traceGroup.add(new LineSegments2(geometry, historyMaterial));
  }

  function rebuildTrace() {
    clearGroup(traceGroup);
    clearGroup(hintGroup);
    if (!maze || !playState) return;
    const points = tracePoints();
    if (playState.exploration) drawHistory();
    if (points.length > 0) {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.028, 14, 10),
        new THREE.MeshLambertMaterial({
          color: playState.trace.solved ? SOLVED_COLOR : TRACE_COLOR,
        }),
      );
      const p = points.at(-1);
      marker.position.copy(p).multiplyScalar(1.024);
      traceGroup.add(marker);
      const radius = Math.min(0.077, maze.cellRadius * 0.7);
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.83, radius, 36),
        new THREE.MeshBasicMaterial({ color: 0xba502a }));
      ring.position.copy(p).multiplyScalar(1.018);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), marker.position.clone().normalize());
      traceGroup.add(ring);
    }
    if (points.length > 1) {
      const material = playState.trace.solved ? solvedMaterial : traceMaterial;
      const line = makeLine(surfacePath(points), TRACE_RADIUS, material);
      if (line) traceGroup.add(line);
    }

    if (playState.hintVisible && !playState.trace.solved) {
      const keys = currentHintKeys(playState);
      const hintPts = keys.map((key) => {
        const node = maze.graph.getNode(Number(key));
        return { x: node.x, y: node.y, z: node.z };
      });
      const hint = makeLine(surfacePath(hintPts), TRACE_RADIUS + 0.005, hintMaterial);
      if (hint) hintGroup.add(hint);
    }
  }

  function projectCell(id) {
    if (!maze) return null;
    const node = maze.graph.getNode(Number(id));
    if (!node) return null;
    // A point on the hidden side can project under the finger too.
    if (camera.position.dot(node) <= 1) return null;
    projected.set(node.x, node.y, node.z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: (projected.x * 0.5 + 0.5) * rect.width + rect.left,
      y: (-projected.y * 0.5 + 0.5) * rect.height + rect.top,
      z: projected.z,
    };
  }

  function tipCellId() {
    if (playState?.trace?.stack?.length) {
      return playState.trace.stack[playState.trace.stack.length - 1];
    }
    return maze ? String(maze.startId) : null;
  }

  function sphereScreen() {
    const rect = canvas.getBoundingClientRect();
    projected.set(0, 0, 0).project(camera);
    const cx = (projected.x * 0.5 + 0.5) * rect.width;
    const cy = (-projected.y * 0.5 + 0.5) * rect.height;
    const distance = camera.position.length();
    const radius = rect.height * 0.5 * camera.projectionMatrix.elements[5] / Math.sqrt(distance ** 2 - 1);
    return { center: { x: cx, y: cy }, radius, rect };
  }

  function hitSphere(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObject(globe, false);
    if (!hits.length) return null;
    hitPoint.copy(hits[0].point).normalize();
    return { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z };
  }

  function rotateToward(clientX, clientY) {
    const { center, radius, rect } = sphereScreen();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    if (!isInSphereRim(localX, localY, center, radius)) return;
    const hit = hitSphere(clientX, clientY);
    if (!hit) return;
    const camDir = camera.position.clone().normalize();
    const target = new THREE.Vector3(hit.x, hit.y, hit.z);
    const axis = new THREE.Vector3().crossVectors(camDir, target);
    if (axis.lengthSq() < 1e-8) return;
    axis.normalize();
    const dist = Math.hypot(localX - center.x, localY - center.y);
    const t = Math.min(1, Math.max(0, (dist / radius - (1 - 0.18)) / 0.18));
    const angle = 0.045 * t;
    camera.position.applyAxisAngle(axis, angle);
    camera.up.applyAxisAngle(axis, angle);
    camera.lookAt(0, 0, 0);
    controls.update();
  }

  function recenter() {
    if (!maze) return;
    const node = maze.graph.getNode(Number(tipCellId()));
    // Flush any momentum left by a spin before moving the camera.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera.up.set(0, 1, 0);
    const distance = camera.position.length();
    camera.position.copy(node).multiplyScalar(distance);
    controls.update();
    camera.updateMatrixWorld();
    requestFrame();
  }

  function updateDataset() {
    if (!maze) {
      canvas.dataset.sphereReady = '';
      return;
    }
    const start = projectCell(maze.startId);
    const finish = projectCell(maze.finishId);
    const tip = projectCell(tipCellId());
    canvas.dataset.sphereReady = 'true';
    if (start) {
      canvas.dataset.startX = start.x.toFixed(1);
      canvas.dataset.startY = start.y.toFixed(1);
    } else {
      delete canvas.dataset.startX;
      delete canvas.dataset.startY;
    }
    if (finish) {
      canvas.dataset.finishX = finish.x.toFixed(1);
      canvas.dataset.finishY = finish.y.toFixed(1);
    } else {
      delete canvas.dataset.finishX;
      delete canvas.dataset.finishY;
    }
    if (tip) {
      canvas.dataset.tipX = tip.x.toFixed(1);
      canvas.dataset.tipY = tip.y.toFixed(1);
    } else {
      delete canvas.dataset.tipX;
      delete canvas.dataset.tipY;
    }
    canvas.dataset.traceLength = String(playState?.trace?.stack?.length ?? 0);
    canvas.dataset.solved = playState?.trace?.solved ? 'true' : 'false';
  }

  function requestFrame() {
    if (!disposed && !frame) frame = requestAnimationFrame(tick);
  }

  function tick() {
    frame = 0;
    if (disposed) return;
    controls.update();
    renderer.render(scene, camera);
    updateDataset();
  }

  function onPointerDown(event) {
    if (disposed || !maze) return;
    activePointers.add(event.pointerId);
    if (activePointers.size >= 2) {
      drawing = false;
      controls.enabled = true;
      lastHit = null;
      pointerDownPos = null;
      return;
    }
    const hit = hitSphere(event.clientX, event.clientY);
    const tipScreen = projectCell(tipCellId());
    const localTip = tipScreen
      ? { x: tipScreen.x, y: tipScreen.y }
      : null;
    const draw = shouldDrawPointer({
      mode: pointerMode,
      nearTip: isNearTraceTip(event.clientX, event.clientY, localTip),
      onSphere: Boolean(hit),
    });
    pointerDownAt = performance.now();
    pointerDownPos = { x: event.clientX, y: event.clientY };
    moved = false;
    if (draw) {
      drawing = true;
      controls.enabled = false;
      lastHit = hit;
      canvas.setPointerCapture(event.pointerId);
      if (event.cancelable) event.preventDefault();
      if (hit && handlers.onTracePoint) handlers.onTracePoint(hit, lastHit, 'start');
    } else {
      drawing = false;
      controls.enabled = true;
    }
  }

  function onPointerMove(event) {
    if (disposed || !maze) return;
    if (pointerDownPos) {
      const dx = event.clientX - pointerDownPos.x;
      const dy = event.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 3) moved = true;
    }
    if (!drawing || activePointers.size >= 2) return;
    if (event.cancelable) event.preventDefault();
    const hit = hitSphere(event.clientX, event.clientY);
    if (hit && handlers.onTracePoint) handlers.onTracePoint(hit, lastHit, 'move');
    if (!drawing) return;
    if (hit) lastHit = hit;
    rotateToward(event.clientX, event.clientY);
  }

  function onPointerUp(event) {
    if (disposed) return;
    activePointers.delete(event.pointerId);
    const elapsed = performance.now() - pointerDownAt;
    const tap = event.type === 'pointerup' && !moved && elapsed < 450 && pointerDownPos;
    if (drawing && tap && handlers.onTapCell) {
      const hit = hitSphere(event.clientX, event.clientY);
      if (hit) {
        const cellId = locateSphere(hit, maze);
        if (cellId != null) handlers.onTapCell(cellId);
      }
    } else if (!drawing && tap && pointerMode !== 'spin' && handlers.onTapCell) {
      const hit = hitSphere(event.clientX, event.clientY);
      if (hit) {
        const cellId = locateSphere(hit, maze);
        if (cellId != null) handlers.onTapCell(cellId);
      }
    }
    drawing = false;
    lastHit = null;
    controls.enabled = true;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const resizeObserver = new ResizeObserver(() => {
    if (!disposed) size();
  });
  resizeObserver.observe(container);

  controls.addEventListener('change', requestFrame);
  size();

  return {
    canvas,
    recenter,
    setPlayState(nextState) {
      const newBoard = maze?.graph !== nextState.maze.graph;
      const wallsChanged = maze !== nextState.maze;
      const redraw = wallsChanged || playState?.trace !== nextState.trace ||
        playState?.hintVisible !== nextState.hintVisible;
      const prior = playState?.exploration;
      const next = nextState.exploration;
      const trapped = !newBoard && next?.spent && !prior?.spent;
      const pinsChanged = newBoard || prior?.spent !== next?.spent || prior?.found !== next?.found;
      maze = nextState.maze;
      playState = nextState;
      if (newBoard) {
        drawing = false;
        lastHit = null;
        pointerDownPos = null;
        activePointers.clear();
        controls.enabled = true;
        camera.up.set(0, 1, 0);
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = true;
        camera.position.set(0, 0.18, 3.1);
        if (next) {
          // Frame the first landmark and Start together, even near the rim.
          const start = maze.graph.getNode(maze.startId);
          const beacon = maze.graph.getNode(Number(maze.expedition.beacons[0]));
          camera.position.copy(start).add(beacon).setLength(3.1);
        }
        controls.update();
        camera.updateMatrixWorld();
        scene.background = next ? null : new THREE.Color(SPHERE_COLOR);
        renderer.setClearColor(next ? 0x000000 : SPHERE_COLOR, next ? 0 : 1);
        hintMaterial.color.setHex(next ? 0x164bac : HINT_COLOR);
        canvas.setAttribute('aria-label', next
          ? 'Sphere expedition. Collect three gold beacons, avoid the red cross and reach the green pin.'
          : 'Sphere maze. Draw a path from Start to Finish.');
      }
      if (trapped) {
        drawing = false;
        pointerDownPos = null;
        lastHit = null;
        controls.enabled = true;
        recenter();
      }
      if (pinsChanged) rebuildPins();
      if (wallsChanged) rebuildWalls();
      if (redraw) {
        rebuildTrace();
        requestFrame();
      }
    },
    setPointerMode(mode) {
      pointerMode = mode === 'draw' || mode === 'spin' ? mode : 'auto';
    },
    getPointerMode() {
      return pointerMode;
    },
    resize() {
      size();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      controls.removeEventListener('change', requestFrame);
      controls.dispose();
      clearGroup(wallGroup);
      clearGroup(traceGroup);
      clearGroup(hintGroup);
      clearGroup(pinGroup);
      globe.geometry.dispose();
      globe.material.dispose();
      wallMaterial.dispose();
      traceMaterial.dispose();
      solvedMaterial.dispose();
      historyMaterial.dispose();
      hintMaterial.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
