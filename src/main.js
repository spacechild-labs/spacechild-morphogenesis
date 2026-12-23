// Entry of the studio. Nothing happens at load except waiting for the document
// (tests/bundle.test.mjs loads this file with a document that never becomes ready and no window).

import { startStudio } from './ui/app.js';

function start() {
  const root = document.getElementById('app');
  if (!root) return;
  try {
    startStudio(root);
  } catch (err) {
    // The shell must still say something useful when a part of the kernel is missing or broken.
    const box = document.createElement('div');
    box.className = 'boot-problem';
    box.setAttribute('role', 'alert');
    const head = document.createElement('h2');
    head.textContent = 'The studio could not start';
    const text = document.createElement('p');
    text.textContent = String(err && err.message ? err.message : err);
    const hint = document.createElement('p');
    hint.textContent = 'Nothing was run. This usually means a part of the kernel is not built yet. Run "node tests/run.mjs" in the repository to see which.';
    box.append(head, text, hint);
    root.replaceChildren(box);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
