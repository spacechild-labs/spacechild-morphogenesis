// The fidelity report of an overlay on one layout. docs/OVERLAY.md, "The tolerance rule".
// It measures anchors and nothing else: a stroke tied to no anchor is not checked.
//   aesthetic    claims nothing; nothing is checked; reported aesthetic
//   transformed  says itself that it changes what the witness shows; reported transformed
//   faithful     every anchor within the stated tolerance of its target -> reported faithful;
//                any anchor past it -> reported TRANSFORMED, with the anchors that failed
// No class can be raised: an aesthetic or transformed overlay is never reported faithful.

/**
 * @param {Object} doc       a checked overlay
 * @param {Object[]} placed  what resolveAnchors gave for the same overlay
 * @returns {{claimed, reported, tolerance: number|null, maxOffset: number, anchors: {id, origin, offset, within}[], reason: string}}
 */
export function fidelityOf(doc, placed) {
  const claimed = doc.fidelity.class;
  const tolerance = claimed === 'faithful' ? doc.fidelity.tolerance : null;
  const anchors = placed.map((a) => ({ id: a.id, origin: a.origin, offset: a.offset, within: tolerance === null ? null : a.offset <= tolerance }));
  const maxOffset = anchors.reduce((m, a) => (a.offset > m ? a.offset : m), 0);
  let reported = claimed;
  let reason = claimed === 'aesthetic' ? 'claims no correspondence with the witness; nothing was checked'
    : 'declared transformed by its author';
  if (claimed === 'faithful') {
    const past = anchors.filter((a) => !a.within).map((a) => a.id);
    if (past.length) {
      reported = 'transformed';
      reason = 'claimed faithful within ' + tolerance + ', but ' + past.length + ' of ' + anchors.length + ' anchors are past it: ' + past.join(', ');
    } else {
      reason = 'all ' + anchors.length + ' anchors are within ' + tolerance + ' of their targets; strokes tied to no anchor are not checked';
    }
  }
  return { claimed, reported, tolerance, maxOffset, anchors, reason };
}
