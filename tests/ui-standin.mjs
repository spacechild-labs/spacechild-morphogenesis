// The stand-in page the studio tests run the ONE-FILE BUNDLE on (no browser): a plain tree of objects, enough
// of a page for the studio to build itself, to be clicked and to be read back. It has no parser, so anything
// the studio shows it made element by element. Not a test file.
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { bundle } from '../scripts/bundle.mjs';

// ---------------------------------------------------------------- the stand-in page

export class FakeNode {
  constructor(tag, ns) {
    this.tag = tag; this.ns = ns || null; this.tagName = ns ? tag : tag.toUpperCase(); this.nodeType = 1;
    this.attrs = {}; this.kids = []; this.listeners = {}; this.style = { cssText: '' }; this.parent = null; this.own = {};
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  removeAttribute(k) { delete this.attrs[k]; }
  append(...kids) {
    for (const kid of kids) {
      const node = kid instanceof FakeNode ? kid : Object.assign(new FakeNode('#text'), { nodeType: 3, text: String(kid) });
      node.parent = this;
      this.kids.push(node);
    }
  }
  appendChild(kid) { this.append(kid); return kid; }
  replaceChildren(...kids) { this.kids = []; this.append(...kids); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, ev) { for (const fn of this.listeners[type] || []) fn(Object.assign({ target: this, preventDefault() {} }, ev)); }
  focus() {} select() {} scrollIntoView() {}
  closest() { return null; } querySelector() { return null; }
  get firstChild() { return this.kids[0] || null; }
  get options() { return this.kids.filter((k) => k.tag === 'option'); }
  get textContent() { return this.nodeType === 3 ? this.text : this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; if (v !== '' && v !== null && v !== undefined) this.append(String(v)); }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = String(v); }
  get hidden() { return this.hasAttribute('hidden'); } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get disabled() { return 'disabled' in this.own ? this.own.disabled : this.hasAttribute('disabled'); } set disabled(v) { this.own.disabled = !!v; }
  get checked() { return 'checked' in this.own ? this.own.checked : this.hasAttribute('checked'); } set checked(v) { this.own.checked = !!v; }
  get value() {
    if ('value' in this.own) return this.own.value;
    if (this.tag === 'select') return this.options.length ? this.options[0].getAttribute('value') : '';
    return this.hasAttribute('value') ? this.attrs.value : '';
  }
  set value(v) { this.own.value = String(v); }
}

export function all(node, pred, out = []) {
  if (node.nodeType === 1 && pred(node)) out.push(node);
  for (const kid of node.kids) all(kid, pred, out);
  return out;
}
export const hasClass = (name) => (n) => (' ' + n.className + ' ').includes(' ' + name + ' ');
/** True when the node or anything above it is hidden. */
export function isHidden(node) {
  for (let n = node; n; n = n.parent) if (n.hidden) return true;
  return false;
}

/**
 * Start the bundle on a fresh stand-in page.
 * @param {{reducedMotion?: boolean}} [opts] reducedMotion: the page of a person who asked for less motion
 */
export function startStudio(opts) {
  const html = bundle({ write: false }).html;
  const js = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const root = new FakeNode('main');
  root.id = 'app';
  const made = { html: [], svg: [] };
  const timers = [];
  const document = new FakeNode('#document');
  Object.assign(document, {
    readyState: 'complete',
    createElement(tag) { made.html.push(tag); return new FakeNode(tag); },
    createElementNS(ns, tag) { made.svg.push([ns, tag]); return new FakeNode(tag, ns); },
    createTextNode(text) { return Object.assign(new FakeNode('#text'), { nodeType: 3, text: String(text) }); },
    getElementById(id) { return all(root, (n) => n.id === id)[0] || null; },
    execCommand() { return true; },
  });
  const context = vm.createContext({
    document, window: opts && opts.reducedMotion ? { matchMedia: (q) => ({ matches: /prefers-reduced-motion: reduce/.test(q) }) } : {}, navigator: {}, console, performance, Date, Math,
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout(id) { if (id >= 1) timers[id - 1] = null; },
  });
  context.globalThis = context;
  vm.runInContext(js, context);
  const byId = (id) => { const n = document.getElementById(id); assert.ok(n, 'the page has #' + id); return n; };
  return { html, js, root, document, made, timers, byId, one: (cls) => all(root, hasClass(cls))[0] };
}
