// Small DOM helpers shared by the interface files.

/**
 * Make an element. props: class, text, style, on<event>: fn, anything else is an attribute
 * (true gives an empty attribute; null, undefined and false are left out).
 */
export function el(tag, props, ...kids) {
  const node = document.createElement(tag);
  if (props) {
    for (const k of Object.keys(props)) {
      const v = props[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'style') node.style.cssText = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === undefined || kid === null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

export function button(label, onclick, props) {
  return el('button', { type: 'button', class: 'btn', ...(props || {}), onclick }, label);
}

/** True when the key press belongs to a field the person is typing in. */
export function isTyping(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

/**
 * Copy text. Tries select + copy on the visible text area first, then the clipboard interface.
 * The order matters: inside a sandboxed frame the clipboard interface is blocked by policy and the
 * browser writes an error to the console for every attempt, while select + copy works there. So the
 * clipboard interface is only tried when selection failed and the page has a real origin.
 * Resolves true when a copy was made; the text area stays on screen either way.
 */
export function copyText(text, area) {
  return new Promise((resolve) => {
    let ok = false;
    try {
      if (area) {
        area.focus();
        area.select();
        ok = document.execCommand('copy') === true;
      }
    } catch (err) { ok = false; }
    if (ok) { resolve(true); return; }
    try {
      const opaque = typeof window !== 'undefined' && String(window.origin) === 'null';
      if (!opaque && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(() => resolve(true), () => resolve(false));
        return;
      }
    } catch (err) { /* fall through */ }
    resolve(false);
  });
}

export function openDialog(dialog) {
  if (!dialog) return;
  try {
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
      return;
    }
  } catch (err) { /* fall through to the plain attribute */ }
  dialog.setAttribute('open', '');
}

export function closeDialog(dialog) {
  if (!dialog) return;
  try {
    if (typeof dialog.close === 'function' && dialog.open) { dialog.close(); return; }
  } catch (err) { /* fall through */ }
  dialog.removeAttribute('open');
}

/** Fill a dialog with a sticky head (title + close) and a body; returns the body. */
export function dialogFrame(dialog, title) {
  const body = el('div', { class: 'sheet-body' });
  dialog.replaceChildren(
    el('div', { class: 'sheet-head' },
      el('h2', { id: dialog.id + '-title', text: title }),
      button('Close', () => closeDialog(dialog))),
    body,
  );
  return body;
}

export function now() {
  try { return performance.now(); } catch (err) { return Date.now(); }
}
