// Play law: a kink that walks round a ring.
import { playLaw, circle } from '../lawkit.js';

const LEVELS = 8;

export const KINK = playLaw({
  name: 'kink',
  title: 'Kink: a twist that walks round a ring',
  summary: 'A ring of sites, each holding a phase in eighths of a turn (0 to 7). The start is flat but for one '
    + 'short staircase, the kink, put where the seed says, winding through as many whole turns as "turns" asks. '
    + 'On every tick each site takes one step toward the phase of the neighbour before it, the short way round '
    + '(straight across goes up). Watch what the staircase does.',
  max: LEVELS - 1,
  paramSpec: [
    { key: 'sites', label: 'Sites on the ring', type: 'number', min: 6, max: 24, default: 12, help: 'How many sites the ring has.' },
    { key: 'turns', label: 'Whole turns in the kink', type: 'number', min: 0, max: 2, default: 1, help: '0 is a flat ring with one bump.' },
  ],
  shape(p) {
    const edges = [];
    for (let i = 1; i <= p.sites; i++) edges.push([i, (i % p.sites) + 1]);
    return { sites: circle(p.sites, 340, 1), edges };
  },
  start(p, rng) {
    const cells = new Array(p.sites).fill(0);
    const at = rng.int(p.sites);
    if (p.turns === 0) cells[at] = 1 + rng.int(3);
    for (let k = 1; k < 4 * p.turns; k++) cells[(at + k) % p.sites] = (2 * k) % LEVELS; // steps of a quarter turn
    return cells;
  },
  step(model, cells) {
    const n = cells.length;
    return cells.map((v, i) => {
      const d = (cells[(i + n - 1) % n] - v + LEVELS) % LEVELS;
      return d === 0 ? v : (v + (d <= LEVELS / 2 ? 1 : LEVELS - 1)) % LEVELS;
    });
  },
});
