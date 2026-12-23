// The one authored picture layout of the seven points and seven lines.
// It is a PROJECTION OF INCIDENCE: distances and the round line mean nothing.
// Both renderers (the SVG witness and the studio viewport) read their geometry from here,
// so they can be compared with each other. Nothing here reads or changes simulator state.
// OWNED BY THE ARCHITECT.

export const PROJECTION = Object.freeze({
  id: 'scm/projection/fano-triangle/0.1',
  viewBox: Object.freeze([0, 0, 1000, 1000]),
  /** POINT_XY[site] = [x, y]; index 0 is unused. Corners 1, 2, 4; side middles 3, 5, 6; centre 7. */
  points: Object.freeze([
    null,
    Object.freeze([500, 120]), // 1 top corner
    Object.freeze([110, 796]), // 2 bottom left corner
    Object.freeze([305, 458]), // 3 middle of side 1-2
    Object.freeze([890, 796]), // 4 bottom right corner
    Object.freeze([695, 458]), // 5 middle of side 1-4
    Object.freeze([500, 796]), // 6 middle of side 2-4
    Object.freeze([500, 571]), // 7 centre
  ]),
  /**
   * How each line is drawn, by line index (same order as FANO_LINES).
   * kind 'segment': a straight stroke from `from` to `to`, passing through the third point.
   * kind 'circle':  the round line through the three side middles.
   */
  lines: Object.freeze([
    Object.freeze({ index: 0, points: Object.freeze([1, 2, 3]), kind: 'segment', from: 1, to: 2 }),
    Object.freeze({ index: 1, points: Object.freeze([1, 4, 5]), kind: 'segment', from: 1, to: 4 }),
    Object.freeze({ index: 2, points: Object.freeze([1, 6, 7]), kind: 'segment', from: 1, to: 6 }),
    Object.freeze({ index: 3, points: Object.freeze([2, 4, 6]), kind: 'segment', from: 2, to: 4 }),
    Object.freeze({ index: 4, points: Object.freeze([2, 5, 7]), kind: 'segment', from: 2, to: 5 }),
    Object.freeze({ index: 5, points: Object.freeze([3, 4, 7]), kind: 'segment', from: 4, to: 3 }),
    Object.freeze({ index: 6, points: Object.freeze([3, 5, 6]), kind: 'circle', cx: 500, cy: 571, r: 225 }),
  ]),
  /** What this picture cannot tell you. Copied into every witness's metadata. */
  loss: Object.freeze([
    'Positions are chosen by hand. Distance, angle and the round shape of line 6 carry no information.',
    'The picture shows one tick. Order in time is not in a still frame.',
    'Which operation produced a state is not shown: several operations can lead to the same picture.',
  ]),
});

/** [x, y] of a site (1..7). */
export function pointXY(site) {
  return PROJECTION.points[site];
}
