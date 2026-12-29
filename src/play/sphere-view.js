/**
 * Playable 3D Sphere renderer. Three.js is imported only from this module,
 * which itself loads only after Sphere mode is selected.
 */

import { passageId } from '../maze/passages.js';
import { createSphereCamera, goalBearing } from './sphere-camera.js';
import { objectivePath } from './exploration.js';
import { raisedWallGeometry } from './raised-walls.js';
import { INK, passageStrips, sphereInkGeometry } from './sphere-ink.js';
import { pickSphereCell } from './sphere-hit.js';
import { currentHintKeys } from './session.js';
import {
  isInSphereRim,
  isNearTraceTip,
  shouldDrawPointer,
} from './sphere-controls.js';

const SPHERE_COLOR = 0xe9e4da;
const WALL_COLOR = 0x192a3a;
const TRACE_COLOR = 0x9b6347;
const SOLVED_COLOR = 0x2e6a57;
const HINT_COLOR = 0x41464a;
const PIN_RADIUS = 1.03;
const PIN_HEAD = PIN_RADIUS + 0.078;
const BADGE_RADIUS = 1.014;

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
  const bearing = document.createElement('span');
  bearing.className = 'sphere-bearing';
  bearing.setAttribute('role', 'img');
  bearing.hidden = true;
  container.append(canvas, bearing);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(SPHERE_COLOR, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SPHERE_COLOR);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 20);
  camera.position.set(0, 0.18, 2.85);

  const hemi = new THREE.HemisphereLight(0xfffaf2, 0xd8d0c4, 1.15);
  const key = new THREE.DirectionalLight(0xfff8ee, 1.35);
  key.position.set(-3, 4, 1);
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.1, bottom: -1.1, near: 2, far: 10 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00015;
  key.shadow.radius = 2;
  key.shadow.intensity = 0.55;
  const fill = new THREE.DirectionalLight(0xe9e4da, 0.55);
  fill.position.set(3, -1.5, 0);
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

  const navigation = createSphereCamera(camera, requestFrame);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1);
  const hitPoint = new THREE.Vector3();
  const projected = new THREE.Vector3();

  let maze = null;
  let playState = null;
  let goal = null;
  let frame = 0;
  let disposed = false;
  let raised = false;
  let pointerMode = 'auto';
  let gesture = null;
  const pointers = new Map();

  const ink = {
    relief: new THREE.MeshPhongMaterial({ color: 0x20374b, specular: 0x4f6375, shininess: 24 }),
    groove: new THREE.MeshBasicMaterial({ color: 0x683921 }),
    copper: new THREE.MeshPhongMaterial({ color: 0xcd7847, specular: 0xffc690, shininess: 32 }),
    wall: new THREE.MeshBasicMaterial({ color: WALL_COLOR }),
    history: new THREE.MeshBasicMaterial({ color: 0x458581 }),
    trace: new THREE.MeshBasicMaterial({ color: TRACE_COLOR }),
    solved: new THREE.MeshBasicMaterial({ color: SOLVED_COLOR }),
    hint: new THREE.MeshBasicMaterial({ color: HINT_COLOR }),
  };
  const sharedMaterials = new Set(Object.values(ink));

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
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    requestFrame();
    return { width, height };
  }

  function disposeObject(object) {
    object.traverse((child) => {
      child.geometry?.dispose();
      if (child.isMesh && !sharedMaterials.has(child.material)) child.material?.dispose();
    });
  }

  function clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject(child);
    }
  }

  function drawInk(group, layer, strips) {
    if (!strips.length) return;
    group.add(new THREE.Mesh(sphereInkGeometry(strips, INK[layer]), ink[layer]));
  }

  function rebuildWalls() {
    clearGroup(wallGroup);
    if (!maze) return;
    const paths = maze.polylines.map(line => line.points);
    if (!raised) return drawInk(wallGroup, 'wall', paths);
    const geometry = raisedWallGeometry(paths, point => point, {
      width: INK.wall.width, height: 0.014, inset: 0.002,
    });
    const walls = new THREE.Mesh(geometry, ink.relief);
    walls.castShadow = true;
    wallGroup.add(walls);
  }

  function setRaised(enabled) {
    canvas.dataset.raised = String(enabled);
    if (raised === enabled) return;
    raised = enabled;
    renderer.shadowMap.enabled = key.castShadow = globe.receiveShadow = raised;
    key.intensity = raised ? 2.3 : 1.35;
    hemi.intensity = raised ? 0.86 : 1.15;
    fill.intensity = raised ? 0.4 : 0.55;
    globe.material.color.setHex(raised ? 0xf8f2e4 : SPHERE_COLOR);
    globe.material.needsUpdate = true;
    rebuildWalls();
    rebuildTrace();
    requestFrame();
  }

  function pinMesh(node, color) {
    const group = new THREE.Group();
    const normal = new THREE.Vector3(node.x, node.y, node.z).normalize();
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.018, 0.12, 10),
      new THREE.MeshLambertMaterial({ color }),
    );
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 16, 12),
      new THREE.MeshLambertMaterial({ color }),
    );
    stem.position.copy(normal.clone().multiplyScalar(PIN_RADIUS + 0.028));
    head.position.copy(normal.clone().multiplyScalar(PIN_HEAD));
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
    group.position.copy(normal).multiplyScalar(BADGE_RADIUS);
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

  function drawHistory() {
    // A straight copy underneath a smoothed turn would show through.
    const active = playState.trace.stack;
    const history = new Set(playState.exploration.passages);
    for (let i = 1; i < active.length; i++) history.delete(passageId(active[i - 1], active[i]));
    const strips = Array.from(history, edge => edge.split('|').map(playState.topology.center));
    drawInk(traceGroup, 'history', strips);
  }

  function rebuildTrace() {
    clearGroup(traceGroup);
    clearGroup(hintGroup);
    if (!maze || !playState) return;
    const seeking = playState.exploration && playState.exploration.found.size < maze.expedition.beacons.length;
    const id = seeking ? objectivePath(playState).at(-1) : playState.topology.finish;
    goal = id && !playState.trace.solved ? {
      node: playState.topology.center(id), radius: seeking ? BADGE_RADIUS : PIN_HEAD,
    } : null;
    bearing.dataset.target = seeking ? 'beacon' : 'finish';
    bearing.setAttribute('aria-label', seeking ? 'Direction to next beacon' : 'Direction to finish');
    const points = playState.trace.stack.map(playState.topology.center);
    const round = maze.wallStyle === 'curved' ? maze.cellRadius : 0;
    if (playState.exploration) drawHistory();
    if (points.length > 0) {
      const color = playState.trace.solved ? SOLVED_COLOR : TRACE_COLOR;
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(raised ? 0.036 : 0.028, 32, 20),
        raised ? new THREE.MeshPhongMaterial({ color, specular: 0xffebcb, shininess: 32 })
          : new THREE.MeshLambertMaterial({ color }),
      );
      marker.castShadow = raised;
      const p = points.at(-1);
      marker.position.copy(p).multiplyScalar(raised ? 1.035 : 1.024);
      traceGroup.add(marker);
      const radius = Math.min(0.077, maze.cellRadius * 0.7);
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.83, radius, 36),
        new THREE.MeshBasicMaterial({ color: 0xba502a }));
      ring.position.copy(p).multiplyScalar(1.018);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), marker.position.clone().normalize());
      traceGroup.add(ring);
    }
    const trail = passageStrips(points, false, round);
    if (raised && !playState.trace.solved) {
      drawInk(traceGroup, 'groove', trail);
      drawInk(traceGroup, 'copper', trail);
    } else {
      drawInk(traceGroup, playState.trace.solved ? 'solved' : 'trace', trail);
    }

    if (playState.hintVisible && !playState.trace.solved) {
      const hints = currentHintKeys(playState).map(playState.topology.center);
      drawInk(hintGroup, 'hint', passageStrips(hints, INK.hint.dashed, round));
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

  function followTip() {
    const tip = projectCell(tipCellId());
    const rect = canvas.getBoundingClientRect();
    const center = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
    const radius = rect.height * 0.5 * camera.projectionMatrix.elements[5] /
      Math.sqrt(camera.position.lengthSq() - 1);
    const visible = Math.min(radius, rect.height * 0.5, rect.width * 0.5);
    if (tip && !isInSphereRim(tip.x, tip.y, center, visible)) return;
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    navigation.center(maze.graph.getNode(Number(tipCellId())), animate);
  }

  function hitSphere(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    if (!raycaster.ray.intersectSphere(sphere, hitPoint)) return null;
    return { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z };
  }

  function recenter() {
    if (!maze) return;
    gesture = null;
    navigation.center(maze.graph.getNode(Number(tipCellId())));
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

  function updateBearing() {
    const mark = goal && goalBearing(camera, goal.node, goal.radius, canvas.offsetWidth, canvas.offsetHeight);
    bearing.hidden = !mark;
    if (!mark) return;
    bearing.style.transform = `translate(${mark.x}px, ${mark.y}px) translate(-50%, -50%)`;
    bearing.style.setProperty('--heading', `${mark.angle}rad`);
  }

  function tick(now) {
    frame = 0;
    if (disposed) return;
    navigation.advance(now);
    renderer.render(scene, camera);
    updateBearing();
    updateDataset();
  }

  // The first pointer owns the stroke or spin. A second switches to pinch
  // and neither can resume drawing until all contacts lift.
  const pointOf = event => ({ x: event.clientX, y: event.clientY });
  const separation = () => {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  function onPointerDown(event) {
    if (disposed || !maze || event.button !== 0) return;
    if (event.cancelable) event.preventDefault();
    navigation.stop();
    canvas.setPointerCapture(event.pointerId);
    const point = pointOf(event);
    pointers.set(event.pointerId, point);
    gesture = null;
    if (pointers.size !== 1) return;

    const tip = tipCellId();
    const screen = projectCell(tip);
    const hit = hitSphere(point.x, point.y);
    const draw = shouldDrawPointer({
      mode: pointerMode,
      nearTip: isNearTraceTip(point.x, point.y, screen),
      onSphere: Boolean(hit),
    });
    // A finger may land off center or cover another cell. Anchor an Auto
    // stroke to the actual tip. A deliberate tap still uses the tapped cell.
    const grab = draw && pointerMode === 'auto';
    gesture = {
      draw, tip, origin: point, time: performance.now(), moved: false,
      offsetX: grab ? screen.x - point.x : 0,
      offsetY: grab ? screen.y - point.y : 0,
      lastHit: grab ? playState.topology.center(tip) : hit,
    };
  }

  function onPointerMove(event) {
    const previous = pointers.get(event.pointerId);
    if (!previous || disposed) return;
    if (event.cancelable) event.preventDefault();
    const point = pointOf(event);
    const span = pointers.size === 2 ? separation() : 0;
    pointers.set(event.pointerId, point);
    if (span > 0) navigation.zoom(separation() / span);

    const active = gesture;
    if (!active) return;
    const from = active.moved ? previous : active.origin;
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    if (!active.moved && Math.hypot(dx, dy) < 4) return;
    const starting = !active.moved;
    active.moved = true;
    if (!active.draw) {
      navigation.spin(dx, dy, canvas.getBoundingClientRect().height);
      return;
    }
    if (starting) handlers.onTracePoint?.(active.lastHit, null, 'start');
    if (gesture !== active) return; // A trap can end the stroke.
    const hit = hitSphere(point.x + active.offsetX, point.y + active.offsetY);
    if (hit) handlers.onTracePoint?.(hit, active.lastHit, 'move');
    active.lastHit = hit;
  }

  function onPointerUp(event) {
    if (!pointers.delete(event.pointerId)) return;
    const active = gesture;
    gesture = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (!active || event.type !== 'pointerup' || disposed) return;
    const tap = !active.moved && performance.now() - active.time < 450;
    if (tap && pointerMode !== 'spin') {
      const hit = hitSphere(event.clientX, event.clientY);
      if (hit) handlers.onTapCell?.(pickSphereCell(hit, maze));
    }
    // Follow only a legal advance, never a spin, blocked stroke or pinch.
    if (pointerMode === 'auto' && (active.draw || tap) &&
        !playState.trace.solved && active.tip !== tipCellId()) followTip();
  }

  function onWheel(event) {
    if (event.cancelable) event.preventDefault();
    if (disposed || pointers.size) return;
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
    navigation.zoom(Math.exp(-event.deltaY * scale * 0.001));
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const resizeObserver = new ResizeObserver(() => {
    if (!disposed) size();
  });
  resizeObserver.observe(container);

  size();

  return {
    canvas,
    setRaised,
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
        gesture = null;
        pointers.clear();
        const eye = new THREE.Vector3(0, 0.18, 3.1);
        if (next) {
          // Frame the first landmark and Start together, even near the rim.
          const start = maze.graph.getNode(maze.startId);
          const beacon = maze.graph.getNode(Number(maze.expedition.beacons[0]));
          eye.copy(start).add(beacon).setLength(3.1);
        }
        navigation.reset(eye);
        scene.background = next ? null : new THREE.Color(SPHERE_COLOR);
        renderer.setClearColor(next ? 0x000000 : SPHERE_COLOR, next ? 0 : 1);
        ink.hint.color.setHex(next ? 0x164bac : HINT_COLOR);
        canvas.setAttribute('aria-label', next
          ? 'Sphere expedition. Collect three gold beacons, avoid the red cross and reach the green pin.'
          : 'Sphere maze. Draw a path from Start to Finish.');
      }
      if (trapped) recenter();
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
      canvas.removeEventListener('lostpointercapture', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      navigation.stop();
      pointers.clear();
      gesture = null;
      clearGroup(wallGroup);
      clearGroup(traceGroup);
      clearGroup(hintGroup);
      clearGroup(pinGroup);
      key.shadow.dispose();
      globe.geometry.dispose();
      globe.material.dispose();
      for (const material of sharedMaterials) material.dispose();
      renderer.dispose();
      bearing.remove();
      canvas.remove();
    },
  };
}
