/**
 * Printable pack for the level and style on screen.
 * With includeCurrent, page 1 is the maze being played.
 * Later pages are the ones a pack of this quantity would have used
 * for those same slots and base seed.
 */

import { generateMazes } from '../maze/generator.js';
import { generateOrganicMaze } from '../maze/organic-generator.js';
import { generatePolarMazes } from '../maze/polarGenerator.js';
import { generateBridgeMaze } from '../maze/bridges.js';
import { generateSquaresMaze } from '../maze/rooms-generator.js';
import {
  DEFAULT_QUANTITY,
  MAX_QUANTITY,
  MIN_QUANTITY,
  OLDER_AGE_RANGES_FOR_RANDOMIZER,
  getDifficultyPreset,
} from '../utils/constants.js';

export function isOrganicStyle(style) {
  return style === 'jagged' || style === 'curvy';
}

function clampQuantity(quantity) {
  const n = Math.round(Number(quantity));
  if (!Number.isFinite(n)) return DEFAULT_QUANTITY;
  return Math.min(MAX_QUANTITY, Math.max(MIN_QUANTITY, n));
}

function filenameFor(mazeStyle, ageRange, count) {
  if (mazeStyle === 'circular') return `mazes-circular-${ageRange}-${count}pk.pdf`;
  if (['squares', 'bridges', 'mix'].includes(mazeStyle)) return `mazes-${mazeStyle}-${ageRange}-${count}pk.pdf`;
  if (isOrganicStyle(mazeStyle)) return `mazes-${mazeStyle}-${ageRange}-${count}pk.pdf`;
  return `mazes-${ageRange}-${count}pk.pdf`;
}

function generateStylePack({ ageRange, mazeStyle, quantity, baseSeed }) {
  if (mazeStyle === 'circular') {
    const preset = getDifficultyPreset(ageRange);
    const mazes = generatePolarMazes({
      ageRange,
      quantity,
      baseSeed,
      algorithm: preset.algorithm,
      useAlgorithmRandomizerForOlderAges: OLDER_AGE_RANGES_FOR_RANDOMIZER.includes(ageRange),
    });
    return { mazes, baseSeed, ageRange, quantity: mazes.length };
  }
  if (mazeStyle === 'squares' || mazeStyle === 'bridges') {
    const generate = mazeStyle === 'squares' ? generateSquaresMaze : generateBridgeMaze;
    const mazes = [];
    for (let i = 0; i < quantity; i++) {
      mazes.push(generate({ ageRange, seed: baseSeed + i }));
    }
    return { mazes, baseSeed, ageRange, quantity: mazes.length };
  }
  if (isOrganicStyle(mazeStyle)) {
    const mazes = [];
    for (let i = 0; i < quantity; i++) {
      mazes.push(generateOrganicMaze({ ageRange, seed: baseSeed + i }));
    }
    return { mazes, baseSeed, ageRange, quantity: mazes.length };
  }
  const preset = getDifficultyPreset(ageRange);
  return generateMazes({
    ageRange,
    quantity,
    baseSeed,
    algorithm: preset.algorithm,
    useAlgorithmRandomizerForOlderAges: OLDER_AGE_RANGES_FOR_RANDOMIZER.includes(ageRange),
  });
}

/**
 * @param {object} config
 * @param {string} config.ageRange
 * @param {string} config.mazeStyle
 * @param {number} config.quantity
 * @param {number} config.baseSeed
 * @param {boolean} [config.mixStyles]
 * @param {boolean} [config.includeCurrent]
 * @param {object | null} [config.currentMaze]
 */
export function assemblePrintPack(config) {
  const quantity = clampQuantity(config.quantity);
  const { ageRange, mazeStyle, baseSeed } = config;
  const printable = ['classic', 'bridges', 'circular', 'squares', 'jagged', 'curvy'];
  if (!printable.includes(mazeStyle) || (config.includeCurrent && config.currentMaze?.layout === 'sphere')) {
    throw new Error('Choose a printable style');
  }
  const rotation = [mazeStyle, ...printable.filter(style => style !== mazeStyle)];
  const pageStyles = Array.from({ length: quantity }, (_, i) =>
    config.mixStyles ? rotation[i % rotation.length] : mazeStyle);
  const mazes = config.mixStyles
    ? pageStyles.map((style, i) => generateStylePack({
      ageRange, mazeStyle: style, quantity: 1, baseSeed: baseSeed + i,
    }).mazes[0])
    : generateStylePack({ ageRange, mazeStyle, quantity, baseSeed }).mazes;
  const include = Boolean(config.includeCurrent && config.currentMaze);
  if (include) mazes[0] = config.currentMaze;
  return {
    mazes,
    baseSeed, ageRange, pageStyles,
    quantity: mazes.length,
    includedCurrent: include,
    styleForPdf: config.mazeStyle === 'circular' ? 'classic' : config.mazeStyle,
    filename: filenameFor(config.mixStyles ? 'mix' : mazeStyle, ageRange, mazes.length),
  };
}
