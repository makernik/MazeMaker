/**
 * When the on-screen maze is rolled again.
 * Start over is not a reason here: it clears the stroke and keeps the seed.
 */

/**
 * @param {string} ageRange
 * @param {string} mazeStyle
 * @param {string} [wallStyle]
 * @param {boolean} [expedition]
 * @returns {string}
 */
export function playConfigKey(ageRange, mazeStyle, wallStyle, expedition = false) {
  if (mazeStyle === 'sphere') {
    const wall = wallStyle === 'curved' ? 'curved' : 'jagged';
    return `${ageRange}|sphere|${wall}` + (expedition ? '|expedition' : '');
  }
  return `${ageRange}|${mazeStyle}`;
}

/**
 * @param {object} request
 * @param {string} request.previousKey
 * @param {string} request.ageRange
 * @param {string} request.mazeStyle
 * @param {boolean} [request.expedition]
 * @param {string} [request.wallStyle]
 * @param {string} request.reason - 'level' | 'style' | 'wall' | 'new' | 'solved' | 'open'
 * @param {number} request.currentSeed
 * @param {() => number} request.rollSeed
 * @returns {{ key: string, regenerate: boolean, seed: number }}
 */
export function playSessionPlan(request) {
  const key = playConfigKey(request.ageRange, request.mazeStyle, request.wallStyle, request.expedition);
  const regenerate =
    request.reason === 'new' ||
    request.reason === 'solved' ||
    request.previousKey !== key;
  return {
    key,
    regenerate,
    seed: regenerate && request.reason !== 'wall' ? request.rollSeed() : request.currentSeed,
  };
}
