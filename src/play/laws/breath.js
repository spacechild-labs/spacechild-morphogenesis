// Play law: two rings that breathe.
import { playLaw, circle } from '../lawkit.js';

const maj = (a, b, c) => (a + b + c >= 2 ? 1 : 0);

export const BREATH = playLaw({
  name: 'breath',
  title: 'Breath: two rings, in and out',
  summary: 'An inner ring and an outer ring with twice as many sites, each site 0 or 1. The seed sets the outer '
    + 'ring; the inner one starts empty. On even ticks the lattice breathes in: each inner site takes the '
    + 'majority of three outer sites beside it. On odd ticks it breathes out: each outer site takes the '
    + 'majority of its two ring neighbours and the OPPOSITE of an inner site, read "twist" places round.',
  max: 1,
  paramSpec: [
    { key: 'inner', label: 'Sites on the inner ring', type: 'number', min: 3, max: 9, default: 6, help: 'The outer ring has twice as many.' },
    { key: 'twist', label: 'Twist', type: 'number', min: 0, max: 8, default: 1, help: 'How many places round the inner ring an outer site reads.' },
  ],
  shape(p) {
    const n = p.inner;
    const edges = [];
    for (let i = 0; i < n; i++) edges.push([1 + i, 1 + ((i + 1) % n)]);
    for (let j = 0; j < 2 * n; j++) edges.push([n + 1 + j, n + 1 + ((j + 1) % (2 * n))]);
    for (let j = 0; j < 2 * n; j++) edges.push([1 + (j >> 1), n + 1 + j]);
    // inner sites 1..n, outer sites n+1..3n; inner site i sits between outer sites 2i and 2i + 1
    return { sites: circle(n, 170, 1, 0.25).concat(circle(2 * n, 340, n + 1)), edges };
  },
  start(p, rng) {
    const cells = new Array(3 * p.inner).fill(0);
    for (let j = p.inner; j < cells.length; j++) cells[j] = rng.int(2);
    return cells;
  },
  step(model, cells, tick) {
    const n = model.params.inner;
    const m = 2 * n;
    const inner = cells.slice(0, n);
    const outer = cells.slice(n);
    if (tick % 2 === 0) return inner.map((v, i) => maj(outer[(2 * i + m - 1) % m], outer[2 * i], outer[(2 * i + 1) % m])).concat(outer);
    const twist = model.params.twist;
    return inner.concat(outer.map((v, j) => maj(outer[(j + m - 1) % m], outer[(j + 1) % m], 1 - inner[((j >> 1) + twist) % n])));
  },
});
