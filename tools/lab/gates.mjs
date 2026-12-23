// The step-agreement gate of the lab library: may the statistics of a pass be read at all?
//
// A run is bad when it is not valid (it ended invalid or incomplete) or when it was checked at a finer
// step and did not agree (stepCheck of src/kernel/lawkit/stepcheck.js gives `passed` for one run). The gate
// fails when the bad runs are more than `maxBadFraction` of all runs. It is the rule N1 of protocol
// e1-e2-v0.1, section 10, as a function; tests/lab-stats.test.mjs holds it to the counts of the round-one report.
// A law that counts whole ticks has no step size: its plan answers null for every run and only validity counts.
// A failed gate is a failed experiment, not a negative result: tools/lab/report.mjs then prints NOT EVALUABLE.

/**
 * @param {Object[]} rows one per run
 * @param {{maxBadFraction: number, valid: (row) => boolean, stepAgreed: (row) => boolean|null}} o
 *        stepAgreed: true or false for a run that was checked at a finer step, null for a run that was not
 * @returns {{passed: boolean, total: number, invalid: number, checked: number, notAgreed: number,
 *            badFraction: number|null, maxBadFraction: number}}
 *   an empty pass does not pass
 */
export function stepAgreementGate(rows, o) {
  let invalid = 0;
  let checked = 0;
  let notAgreed = 0;
  for (const r of rows) {
    if (!o.valid(r)) { invalid += 1; continue; }
    const agreed = o.stepAgreed(r);
    if (agreed === null || agreed === undefined) continue;
    checked += 1;
    if (agreed !== true) notAgreed += 1;
  }
  const total = rows.length;
  const badFraction = total ? (invalid + notAgreed) / total : null;
  return { passed: total > 0 && badFraction <= o.maxBadFraction, total, invalid, checked, notAgreed, badFraction, maxBadFraction: o.maxBadFraction };
}
