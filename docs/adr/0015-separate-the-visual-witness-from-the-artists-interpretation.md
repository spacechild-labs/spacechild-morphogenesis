# ADR-SCM-0015: Separate the visual witness from the artist's interpretation

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Stage 14, development directive", version 0.2, section 4, ADR-SCM-0015. The source of this record is that directive, not the PRD. This record is our own short restatement; the directive holds the full text.

Context. A layout that keeps every node in one place helps the eye follow it, but a place given by node number shows the order of creation, so a picture can show history that the graph does not hold. A layout computed again for every tick has the opposite fault: it can move things that did not change.

Decision. Two layouts are offered: the original diagnostic one, and a comparison layout anchored on the ports. Which node is which is tracked from frame to frame. Where alike branches could change places, the ambiguity is declared. An artist's overlay is shown only as a separate view. If geometry is ever to feed back into the computation, that is a new law with its own version.

Tradeoff and test. Hiding incidental order can take visual detail away. Relabeled traces are replayed, the still and reduced-motion forms are tested, and movement that only the layout made is not allowed to pass as movement of the run. When the renderer cannot meet the test, the comparison falls back to the graph alone.

In this stage: built as far as the pair viewer needs, as development work on development seeds. A layout is a way of drawing and is not a finding; nothing is known yet about a viewer adding value.

- `src/observe/layout-ports.js`: projection `scm/projection/e3-port-anchored/0.1`. The place of a node comes from the structure alone (column: the port of its component; row: its distance from that port; place in the row: its rank in the canonical order of ADR-SCM-0013). A site is named by its slot, never by its node number. Two states with the same structural key get the same picture, whatever their numbering (`tests/e3-layout.test.mjs` replays relabeled copies). When the key is unknown there is no picture, and the viewer gives the comparison as text.
- Movement made by the layout is not removed; it is declared. `layoutMoves` lists every node that is drawn elsewhere with nothing about it changed, the viewer counts and marks those nodes at each transition, and the number of tied orderings is shown.
- The diagnostic ring of the law is kept as a second view, with the sentence that a place on the ring shows creation order and can leak history.
- `src/ui/pairs.js`, the pane "Two histories, one structure?": two plates always on the same tick; restart, step, play and pause, scrub, and a jump to the first different frame; a filmstrip of still frames, which is the reduced-motion form; a text description of the current frame; the structural comparison hidden until it is asked for.
- The artwork view is a third, separate view. It takes an overlay document of the existing typed format (ADR-SCM-0009, `docs/OVERLAY.md`), is captioned "Not the witness", and keeps its own record. The overlay code is handed the layout only; `tests/ui-pairs.test.mjs` checks that every state digest and the pair row are the same before, during and after the artwork view.
- Not built: free drawing tools; a gallery; an overlay on any picture other than these plates; a layout for a law other than E3; geometry that enters a law. No browser was used to look at the pane; it was tried on the stand-in page of the tests only.
