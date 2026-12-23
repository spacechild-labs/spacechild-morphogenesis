// One error type for the whole kernel. Every rejection carries a stable code from ERR
// (src/kernel/contracts.js), so tests, the CLI and the oracle fixture can compare codes, not prose.
// OWNED BY THE ARCHITECT. Runs in node and in the browser.

export class ScmError extends Error {
  /**
   * @param {string} code    one of the ERR values
   * @param {string} message plain words
   * @param {object} [detail] small JSON-able context
   */
  constructor(code, message, detail) {
    super(code + ': ' + message);
    this.name = 'ScmError';
    this.code = code;
    this.detail = detail === undefined ? null : detail;
  }
}

/** Throw an ScmError. */
export function fail(code, message, detail) {
  throw new ScmError(code, message, detail);
}

/** A stub body: the builder who owns the file replaces it. */
export function notImplemented(what) {
  throw new ScmError('E_NOT_IMPLEMENTED', what + ' is not built yet');
}
