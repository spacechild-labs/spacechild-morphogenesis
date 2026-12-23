// Play law: a tide of tokens in a small tree.
import { playLaw } from '../lawkit.js';

const SITES = 15; // a binary tree of four rows: site 1 is the root, site k has children 2k and 2k + 1

export const TREE = playLaw({
  name: 'tree',
  title: 'Tree: a tide of tokens, out to the leaves and back',
  summary: 'A tree of fifteen sites in four rows, each holding some tokens. The seed puts a handful at the root '
    + 'and drops three more anywhere. The tide goes out for "tide" ticks: every site above the last row that '
    + 'holds a token hands one to a child, left and right in turn. Then it comes in for as many ticks: every '
    + 'site below the root hands one token to its parent. No token is made or lost.',
  max: 99,
  paramSpec: [
    { key: 'tide', label: 'Ticks the tide runs each way', type: 'number', min: 1, max: 16, default: 4, help: 'After this many ticks the tide turns.' },
  ],
  shape() {
    const sites = [];
    const edges = [];
    for (let row = 0; row < 4; row++) {
      const count = 1 << row;
      for (let k = 0; k < count; k++) sites.push({ id: count + k, x: Math.round((1000 * (2 * k + 1)) / (2 * count)), y: 150 + 220 * row });
    }
    for (let id = 2; id <= SITES; id++) edges.push([id >> 1, id]);
    return { sites, edges };
  },
  start(p, rng) {
    const cells = new Array(SITES).fill(0);
    cells[0] = 5 + rng.int(6);
    for (let k = 0; k < 3; k++) cells[rng.int(SITES)] += 1;
    return cells;
  },
  step(model, cells, tick) {
    const next = cells.slice();
    const out = Math.floor(tick / model.params.tide) % 2 === 0;
    for (let id = 1; id <= SITES; id++) {
      if (cells[id - 1] === 0) continue;
      let to = 0; // 0: this site keeps its tokens
      if (out && 2 * id <= SITES) to = 2 * id + ((tick + id) % 2);
      if (!out && id > 1) to = id >> 1;
      if (to) { next[id - 1] -= 1; next[to - 1] += 1; }
    }
    return next;
  },
});
