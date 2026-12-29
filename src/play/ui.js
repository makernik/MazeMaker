/**
 * Play mode on the existing page.
 * One maze, freehand marker, no saved stats.
 */

import { generateMaze } from '../maze/generator.js';
import { generateOrganicMaze } from '../maze/organic-generator.js';
import { generatePolarMaze } from '../maze/polarGenerator.js';
import { generateBridgeMaze } from '../maze/bridges.js';
import { generateSquaresMaze } from '../maze/rooms-generator.js';
import { generateSphereMaze, restyleSphereMaze } from '../maze/sphere-generator.js';
import { getLayoutForMaze } from '../pdf/layout.js';
import { getDrawer, getDrawerKey } from '../pdf/drawers/index.js';
import { createCanvasBackend } from '../pdf/drawers/draw-backend.js';
import { getDifficultyPreset } from '../utils/constants.js';
import { generateSeed } from '../utils/rng.js';
import { playConfigKey, playSessionPlan } from './config.js';
import { SOLVE_PAUSE_MS, clampPlayTolerance } from './tolerance.js';
import {
  addPointer,
  clearPath,
  createPlayState,
  setHintVisible,
  setPlayLayout,
  setTolerance,
  tapSphereCell,
  traceSphereArc,
} from './session.js';
import { fitPlayCanvas } from './fit.js';
import { clientToLocal, drawPlayInk, isNearPlayCanvas, pointInRect } from './view.js';

/**
 * @param {{ getFormValues: Function, noteSeed?: Function, redrawPreview: Function }} options
 */
export function initPlay(options) {
  const { getFormValues, noteSeed, redrawPreview } = options;
  const layoutEl = document.querySelector('.app-layout');
  const canvas = document.getElementById('sample-preview-canvas');
  const sphereStage = document.getElementById('sphere-stage');
  const sphereCenter = document.getElementById('sphere-center');
  const progress = document.getElementById('expedition-progress');
  const lights = document.getElementById('beacon-lights');
  const count = document.getElementById('beacon-count');
  const coverage = document.getElementById('map-coverage');
  const trap = document.getElementById('trap-state');
  const sphereModeToggle = document.getElementById('sphere-mode-toggle');
  const raisedWalls = document.getElementById('sphere-raised');
  const sphereWallFieldset = document.getElementById('sphere-wall-fieldset');
  const printOpen = document.getElementById('print-open');
  const stage = document.getElementById('play-stage');
  const surface = document.querySelector('.sample-preview');
  const narrowQuery = window.matchMedia('(max-width: 768px)');
  const label = document.getElementById('preview-label');
  const controls = document.getElementById('play-controls');
  const toleranceInput = document.getElementById('play-tolerance');
  const toleranceOutput = document.getElementById('play-tolerance-display');
  const hintBtn = document.getElementById('play-hint');
  const clearBtn = document.getElementById('play-clear');
  const newBtn = document.getElementById('play-new');
  const printSheet = document.getElementById('print-sheet');
  const playStatus = document.getElementById('play-status');
  const celebrate = document.getElementById('play-celebrate');

  const toleranceByLevel = new Map();
  let active = false;
  let state = null;
  let configKey = '';
  let drawing = false;
  let celebrating = false;
  let pauseTimer = 0;
  let failures = 0;
  let sphereView = null;
  let sphereLoad = null;
  let generation = 0;
  let sphereMode = 'auto';

  function toleranceFor(ageRange) {
    if (toleranceByLevel.has(ageRange)) return toleranceByLevel.get(ageRange);
    return getDifficultyPreset(ageRange).playTolerance;
  }

  function syncToleranceControl() {
    const ageRange = getFormValues().ageRange;
    const value = toleranceFor(ageRange);
    toleranceInput.value = String(value);
    toleranceOutput.textContent = value.toFixed(2);
  }

  function instructions() {
    if (state?.exploration) {
      if (state.exploration.found.size === state.maze.expedition.beacons.length) return 'All beacons lit. Reach the green pin to finish.';
      return state.trace.started
        ? 'Collect the gold diamonds. A red X sends you back to your last checkpoint.'
        : 'Tap the navy pin, collect three gold diamonds, then reach the green pin.';
    }
    if (state?.maze.layout === 'sphere') return 'Trace from the navy pin to the green pin. Drag elsewhere to spin.';
    if (state?.maze.grid?.bridges) return 'Go straight over or under each bridge. No turns on a bridge.';
    return 'Draw from Start to Finish.';
  }

  function showProgress() {
    if (!state?.exploration) return;
    const { found, visited, spent } = state.exploration;
    const total = state.maze.expedition.beacons.length;
    lights.textContent = '◆'.repeat(found.size) + '◇'.repeat(total - found.size);
    count.textContent = found.size + '/' + total + ' beacons';
    coverage.textContent = Math.floor(100 * visited.size / state.topology.states.size) + '% mapped';
    trap.textContent = spent ? 'Trap spent' : 'Trap active';
    trap.classList.toggle('spent', spent);
  }

  function acceptSphereStep(next) {
    if (state === next) return;
    const before = state;
    state = next;
    sphereView?.setPlayState(state);
    if (state.exploration) {
      showProgress();
      const { found, spent } = state.exploration;
      if (spent !== before.exploration.spent) {
        setPlayStatus(found.size ? 'Trap sprung. Back at your last beacon.' : 'Trap sprung. Back at Start.');
      } else if (found !== before.exploration.found) {
        setPlayStatus(found.size === state.maze.expedition.beacons.length
          ? instructions() : 'Beacon lit. Checkpoint saved for this run.', 'success');
      } else if (!state.trace.solved && state.trace.stack.at(-1) === state.topology.finish) {
        setPlayStatus('Light all three beacons first. Hint will guide you to the nearest one.');
      } else if (!before.trace.started || before.trace.stack.at(-1) === state.topology.finish) {
        setPlayStatus(instructions());
      }
    }
    maybeSolved();
  }

  function setPlayStatus(message, type) {
    playStatus.textContent = message;
    playStatus.classList.remove('error', 'success');
    if (type) playStatus.classList.add(type);
  }

  function currentConfigKey() {
    const values = getFormValues();
    return playConfigKey(values.ageRange, values.mazeStyle, values.wallStyle, values.expedition);
  }

  function isSphereSelected() {
    return getFormValues().mazeStyle === 'sphere';
  }

  function syncSphereChrome() {
    const sphere = isSphereSelected();
    const expedition = sphere && getFormValues().expedition;
    sphereCenter.hidden = !sphere || !active;
    progress.hidden = !expedition || !active;
    if (active && label) label.textContent = expedition ? 'Sphere expedition' : 'Draw the path';
    surface.classList.toggle('expedition', expedition);
    if (sphereWallFieldset) sphereWallFieldset.hidden = !sphere;
    if (sphereModeToggle) sphereModeToggle.hidden = !sphere || !active;
    if (printOpen) {
      printOpen.hidden = sphere;
      printOpen.disabled = sphere;
    }
    toleranceInput.closest('.play-advanced').hidden = sphere;
    canvas.hidden = sphere;
    if (sphereStage) sphereStage.hidden = !sphere;
    surface.classList.toggle('sphere-play', sphere);
    // Clear the previous 2D fit. CSS keeps the phone globe square through resizes.
    if (sphere) stage.style.height = '';
  }

  async function ensureSphereView() {
    if (sphereView) return sphereView;
    if (!sphereStage) throw new Error('Sphere stage is missing');
    if (!sphereLoad) {
      sphereLoad = import('./sphere-view.js').then(({ createSphereView }) => createSphereView(sphereStage, {
        onTracePoint(hit, lastHit, phase) {
          if (!active || celebrating || !state || state.maze.layout !== 'sphere') return;
          acceptSphereStep(traceSphereArc(state, phase === 'start' ? null : lastHit, hit));
        },
        onTapCell(cellId) {
          if (!active || celebrating || !state || state.maze.layout !== 'sphere') return;
          acceptSphereStep(tapSphereCell(state, cellId));
        },
      }));
    }
    const pending = sphereLoad;
    const view = await pending;
    if (pending !== sphereLoad) return null;
    sphereView = view;
    sphereView.setRaised(raisedWalls.checked);
    sphereView.setPointerMode(sphereMode);
    return sphereView;
  }

  function disposeSphereView() {
    if (sphereView) {
      sphereView.dispose();
      sphereView = null;
    } else if (sphereLoad) {
      sphereLoad.then(view => view.dispose(), () => {});
    }
    sphereLoad = null;
  }

  function sheetOpen() {
    return Boolean(printSheet?.open);
  }

  function layoutFor(maze, fit) {
    const values = getFormValues();
    const style = values.mazeStyle === 'circular' ? 'classic' : values.mazeStyle;
    const layout = getLayoutForMaze(maze, {
      pageWidth: fit.pageWidth,
      pageHeight: fit.pageHeight,
      margin: fit.margin,
      style,
    });
    // Share the spare print footer space between the two end labels on screen.
    if (layout.layoutType === 'grid' || layout.layoutType === 'squares') {
      layout.offsetY = (fit.pageHeight - layout.cellSize * maze.rows) / 2;
    }
    return layout;
  }

  /**
   * Size the bitmap to the stage. On a phone, grow the stage so a portrait
   * maze is limited by width instead of the leftover viewport height.
   * @param {object} maze
   */
  function applyFit(maze) {
    const narrow = narrowQuery.matches;
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = rect.width >= 40 ? rect.width : 560;
    const cssHeight = rect.height >= 40 ? rect.height : 720;
    const fit = fitPlayCanvas(maze, cssWidth, cssHeight, dpr, { allowGrow: narrow });
    if (narrow) {
      const next = `${Math.round(fit.cssHeight * 100) / 100}px`;
      if (stage.style.height !== next) stage.style.height = next;
    } else if (stage.style.height) {
      stage.style.height = '';
    }
    if (canvas.width !== fit.pageWidth || canvas.height !== fit.pageHeight) {
      canvas.width = fit.pageWidth;
      canvas.height = fit.pageHeight;
    }
    return fit;
  }

  function render() {
    if (!state) return;
    syncSphereChrome();
    if (state.maze.layout === 'sphere') {
      if (sphereView) {
        sphereView.setPlayState(state);
        sphereView.resize();
      }
      return;
    }
    const fit = applyFit(state.maze);
    const values = getFormValues();
    const layout = layoutFor(state.maze, fit);
    state = setPlayLayout(state, layout);
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#FAFAF8';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, -1, 0, h);
    const drawer = getDrawer(getDrawerKey(state.maze, values.mazeStyle));
    const backend = createCanvasBackend(ctx);
    const ageRange = values.ageRange;
    const useArrows = ageRange === '3' || ageRange === '4-5' || ageRange === '6-8';
    drawer.drawWalls(backend, state.maze, layout);
    drawer.drawLabels(backend, state.maze, layout, { useArrows, canvasHeight: h });
    drawPlayInk(ctx, state);
    ctx.restore();
  }

  function endCelebration() {
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = 0;
    }
    celebrating = false;
    if (celebrate) celebrate.hidden = true;
    hintBtn.disabled = false;
    clearBtn.disabled = false;
    if (newBtn) newBtn.disabled = false;
    toleranceInput.disabled = false;
  }

  function fail(error) {
    failures += 1;
    console.error('Generation failed:', error);
    setPlayStatus(
      failures >= 2
        ? 'Generation failed again. Check the console for details.'
        : 'Generation failed. Please try again.',
      'error'
    );
  }

  function generatePlayMaze(values, seed) {
    if (values.mazeStyle === 'sphere') {
      return generateSphereMaze({
        ageRange: values.ageRange,
        seed,
        expedition: values.expedition,
        wallStyle: values.wallStyle === 'curved' ? 'curved' : 'jagged',
      });
    }
    if (values.mazeStyle === 'circular') return generatePolarMaze({ ageRange: values.ageRange, seed });
    if (values.mazeStyle === 'bridges') return generateBridgeMaze({ ageRange: values.ageRange, seed });
    if (values.mazeStyle === 'squares') return generateSquaresMaze({ ageRange: values.ageRange, seed });
    if (values.mazeStyle === 'jagged' || values.mazeStyle === 'curvy') {
      const maze = generateOrganicMaze({ ageRange: values.ageRange, seed });
      if (values.mazeStyle === 'curvy') maze.organicCurve = 'curvy';
      return maze;
    }
    const preset = getDifficultyPreset(values.ageRange);
    return generateMaze({ ageRange: values.ageRange, seed, algorithm: preset.algorithm });
  }

  async function reseed(reason) {
    endCelebration();
    const values = getFormValues();
    syncToleranceControl();
    syncSphereChrome();
    const plan = playSessionPlan({
      previousKey: configKey,
      ageRange: values.ageRange,
      mazeStyle: values.mazeStyle,
      wallStyle: values.wallStyle,
      expedition: values.expedition,
      reason,
      currentSeed: state?.maze?.seed ?? 0,
      rollSeed: generateSeed,
    });
    if (!plan.regenerate && state) {
      configKey = plan.key;
      render();
      return;
    }
    const seed = plan.seed;
    const ticket = ++generation;
    try {
      const restyle = reason === 'wall' && !state?.trace.solved && state?.maze.layout === 'sphere' && state.maze.ageRange === values.ageRange;
      const maze = restyle
        ? restyleSphereMaze(state.maze, values.wallStyle)
        : generatePlayMaze(values, seed);
      if (maze.layout === 'sphere') {
        state = restyle
          ? { ...state, maze, topology: { ...state.topology, maze } }
          : createPlayState(maze, {}, toleranceFor(values.ageRange));
        configKey = plan.key;
        failures = 0;
        if (noteSeed) noteSeed(maze.seed);
        setPlayStatus(instructions());
        showProgress();
        const view = await ensureSphereView();
        if (!view || ticket !== generation || !active) return;
        view.setPlayState(state);
        view.resize();
        return;
      }
      disposeSphereView();
      const fit = applyFit(maze);
      const layout = layoutFor(maze, fit);
      state = createPlayState(maze, layout, toleranceFor(values.ageRange));
      configKey = plan.key;
      failures = 0;
      if (noteSeed) noteSeed(seed);
      setPlayStatus(instructions());
      render();
    } catch (error) {
      if (ticket !== generation || !active) return;
      if (!sphereView) sphereLoad = null;
      fail(error);
    }
  }

  function maybeSolved() {
    if (!state?.trace.solved || celebrating) return;
    celebrating = true;
    drawing = false;
    hintBtn.disabled = true;
    clearBtn.disabled = true;
    if (newBtn) newBtn.disabled = true;
    toleranceInput.disabled = true;
    state = setHintVisible(state, false);
    const message = state.exploration ? 'Expedition complete' : 'Solved';
    if (celebrate) {
      celebrate.textContent = message;
      celebrate.hidden = false;
    }
    setPlayStatus(message, 'success');
    render();
    pauseTimer = window.setTimeout(() => {
      pauseTimer = 0;
      celebrating = false;
      reseed('solved');
    }, SOLVE_PAUSE_MS);
  }

  function isControlTarget(target) {
    return !!target?.closest?.('button, a, input, select, textarea, summary, label');
  }

  function touchBeginsPlay(clientX, clientY) {
    if (pointInRect(clientX, clientY, surface.getBoundingClientRect())) return true;
    return isNearPlayCanvas(clientX, clientY, canvas.getBoundingClientRect());
  }

  function onPointerDown(event) {
    if (!active || celebrating || !state || sheetOpen()) return;
    if (state.maze.layout === 'sphere') return;
    if (isControlTarget(event.target)) return;
    if (!touchBeginsPlay(event.clientX, event.clientY)) return;
    if (event.cancelable) event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    drawing = true;
    const local = clientToLocal(canvas, event.clientX, event.clientY, state.view);
    state = addPointer(state, local, 'start');
    render();
    maybeSolved();
  }

  function onPointerMove(event) {
    if (!drawing || !active || celebrating || !state) return;
    if (state.maze.layout === 'sphere') return;
    const local = clientToLocal(canvas, event.clientX, event.clientY, state.view);
    const stroke = state.strokes[state.strokes.length - 1];
    const prev = stroke && stroke[stroke.length - 1];
    if (prev) {
      const dx = (local.x ?? 0) - (prev.x ?? 0);
      const dy = (local.y ?? 0) - (prev.y ?? 0);
      if (Math.hypot(dx, dy) < state.topology.sampleStep * 0.35) return;
    }
    state = addPointer(state, local, 'move');
    render();
    maybeSolved();
  }

  function onPointerUp(event) {
    if (!drawing) return;
    drawing = false;
    if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
  }

  let blockingTouch = false;

  function onTouchStart(event) {
    if (!active || sheetOpen()) return;
    const t = event.touches[0];
    if (!t || isControlTarget(event.target)) {
      blockingTouch = false;
      return;
    }
    blockingTouch = state?.maze?.layout === 'sphere'
      ? pointInRect(t.clientX, t.clientY, (sphereStage || surface).getBoundingClientRect())
      : touchBeginsPlay(t.clientX, t.clientY);
    if (blockingTouch && event.cancelable) event.preventDefault();
  }

  function onTouchMove(event) {
    if (!active || !blockingTouch) return;
    if (event.cancelable) event.preventDefault();
  }

  function onTouchEnd() {
    blockingTouch = false;
  }

  toleranceInput.addEventListener('input', () => {
    const values = getFormValues();
    const value = clampPlayTolerance(toleranceInput.value);
    toleranceByLevel.set(values.ageRange, value);
    toleranceOutput.textContent = value.toFixed(2);
    if (!active || !state || celebrating) return;
    state = setTolerance(state, value);
    if (state.maze.layout === 'sphere') {
      if (sphereView) sphereView.setPlayState(state);
    } else {
      render();
    }
    maybeSolved();
  });

  raisedWalls.addEventListener('change', () => sphereView?.setRaised(raisedWalls.checked));

  hintBtn.addEventListener('click', () => {
    if (!active || !state || celebrating) return;
    const show = !state.hintVisible;
    state = setHintVisible(state, show);
    const hint = state.exploration ? 'Follow the dashed line toward your next goal.' : 'Hint shows the next two turns.';
    setPlayStatus(show ? hint : instructions());
    if (show && state.maze.layout === 'sphere') sphereView?.recenter();
    if (sphereView && state.maze.layout === 'sphere') sphereView.setPlayState(state);
    else render();
  });

  clearBtn.addEventListener('click', () => {
    if (!active || !state || celebrating) return;
    state = clearPath(state);
    showProgress();
    setPlayStatus(instructions());
    if (sphereView && state.maze.layout === 'sphere') {
      sphereView.setPlayState(state);
      sphereView.recenter();
    } else render();
  });

  if (newBtn) {
    newBtn.addEventListener('click', () => {
      if (!active || celebrating) return;
      reseed('new');
    });
  }

  surface.addEventListener('pointerdown', onPointerDown);
  surface.addEventListener('pointermove', onPointerMove);
  surface.addEventListener('pointerup', onPointerUp);
  surface.addEventListener('pointercancel', onPointerUp);
  surface.addEventListener('contextmenu', (event) => {
    if (active) event.preventDefault();
  });
  document.addEventListener('touchstart', onTouchStart, { passive: false });
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd);
  document.addEventListener('touchcancel', onTouchEnd);

  const resizeObserver = new ResizeObserver(() => {
    if (!active || !state || celebrating) return;
    if (state.maze.layout === 'sphere') {
      if (sphereView) sphereView.resize();
      return;
    }
    render();
  });
  resizeObserver.observe(stage);
  narrowQuery.addEventListener('change', () => {
    if (!narrowQuery.matches) stage.style.height = '';
    if (!active || !state || celebrating) return;
    render();
  });

  function setMode(mode) {
    active = mode === 'play';
    layoutEl.classList.toggle('mode-play', active);
    document.documentElement.classList.toggle('play-mode', active);
    document.body.classList.toggle('play-mode', active);
    controls.hidden = !active;
    canvas.style.touchAction = active ? 'none' : '';
    if (!active) stage.style.height = '';
    if (label) label.textContent = active ? 'Draw the path' : 'Sample output';
    canvas.setAttribute(
      'aria-label',
      active ? 'Maze. Draw a path from Start to Finish.' : 'Sample maze preview'
    );
    if (!active) {
      endCelebration();
      drawing = false;
      disposeSphereView();
      canvas.width = 560;
      canvas.height = 720;
      canvas.hidden = false;
      if (sphereStage) sphereStage.hidden = true;
      redrawPreview();
      return;
    }
    syncToleranceControl();
    syncSphereChrome();
    if (!state || configKey !== currentConfigKey()) reseed('open');
    else render();
  }

  sphereCenter.addEventListener('click', () => sphereView?.recenter());

  if (sphereModeToggle) {
    sphereModeToggle.addEventListener('click', () => {
      if (sphereMode === 'auto') sphereMode = 'draw';
      else if (sphereMode === 'draw') sphereMode = 'spin';
      else sphereMode = 'auto';
      sphereModeToggle.textContent = sphereMode === 'auto' ? 'Auto' : sphereMode === 'draw' ? 'Draw' : 'Spin';
      sphereModeToggle.setAttribute('aria-pressed', sphereMode === 'draw' ? 'true' : 'false');
      if (sphereView) sphereView.setPointerMode(sphereMode);
    });
  }

  syncToleranceControl();
  syncSphereChrome();

  return {
    isActive() {
      return active;
    },
    setMode,
    onConfigChange(reason = 'level') {
      if (!active) return;
      reseed(reason);
    },
    newMaze() {
      if (!active || celebrating) return;
      reseed('new');
    },
    getMaze() {
      return state?.maze ?? null;
    },
  };
}
