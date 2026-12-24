# Artist overlays

An overlay is a drawing an artist puts on top of a witness. By its builder's account it was written before the overlay code and before any overlay was attached to anything; file times differ by about a minute and nothing was committed, so the repository does not show that order. It fixes four things: what an overlay may contain, what the three fidelity classes mean, the tolerance rule, and what an overlay can never do.

## The contract

1. **An overlay is authored.** Its derivation class is A (authored), always. No field of an overlay can raise the derivation class of a candidate, a run or a report: the document has no such field (an unknown field is refused), and every composition this code writes says `derivation: "A"`.
2. **The witness does not change.** The witness SVG and its digest are computed from the state alone, before the overlay is looked at. The code that draws an overlay is handed the finished witness text and the layout; it is never handed a law, a model, a state or a run, so it has no way to step or change one.
3. **A picture with an overlay is not the witness.** There are three views: the witness only (the witness, byte for byte), the overlay only, and the two together. The last two carry the words "not the witness" in the picture and in their record.
4. **Nothing here touches an identity mark.** An overlay that declares itself identity-related, or that uses a reserved name anywhere in its ids, labels, credits or words, is refused by code (`E_OVERLAY_IDENTITY`). An overlay is never a proposal into any agent's identity or mark, and a form that happens to look like an existing mark means nothing.

## The document

An overlay is a typed JSON document (`scm/overlay/0.1`, `spec/overlay.schema.json`). It is never SVG text. The SVG is generated from the document by `src/overlay/compile.js`, which writes a fixed list of elements and attributes and nothing else.

```
{ "schema": "scm/overlay/0.1",
  "id": "halo",                         lower-case letters, digits, dot, dash
  "title": "A halo round each site",
  "artist": "artist-01",                an opaque handle, never a name or an address
  "source": "drawn for this repository",
  "licence": "CC0-1.0",
  "revision": 1,
  "fidelity": { "class": "faithful", "tolerance": 12 },
  "identity": { "related": false },     must be exactly this
  "target": { "projectionId": "...", "viewBox": [0, 0, 1000, 1000] },
  "anchors": [ ... ],
  "layers": [ { "id": "halo", "label": "Halo", "items": [ ... ] } ] }
```

`artist`, `source`, `licence`, `revision`, `fidelity`, `identity` and `target` are required. An overlay without a licence or an artist handle is refused (`E_OVERLAY_CREDIT`). `target` names the layout the overlay was drawn for; it is refused on any other layout.

### The allowlist of primitives

Six kinds, and no other:

| kind | fields |
| --- | --- |
| `line` | `x1`, `y1`, `x2`, `y2` |
| `circle` | `cx`, `cy`, `r` |
| `polyline` | `points`: a list of `[x, y]` |
| `path` | `d`: a list of segments `["M", x, y]`, `["L", x, y]`, `["Q", x1, y1, x, y]`, `["C", x1, y1, x2, y2, x, y]`, `["Z"]`; the first is an `M`. A path string is refused. |
| `text` | `x`, `y`, `text` (1 to 120 characters, words only), `size`, and optionally `align` (`start`, `middle`, `end`) |
| `group` | `items`: more primitives, at most four groups deep |

Every primitive may also have `stroke`, `fill`, `width`, `opacity` and `at`.

- **Numbers** are finite and between -100000 and 100000. A value that is not a finite number is refused.
- **Colours are tokens**: `ground`, `line`, `on`, `plus`, `minus`, `phase`, `mark`, `text`, `dim` (the witness's own nine colours), and `none`. A colour value of any other form is refused (`E_OVERLAY_COLOUR`).
- **`at`** names an anchor: the primitive is then drawn relative to where that anchor is placed.

What cannot be expressed, because no field holds it: a script, a link, an image, a reference to anything outside the document, a style text, an event attribute, a data address, a `foreignObject`, an animation. A document that tries is refused: an unknown kind is `E_OVERLAY_PRIMITIVE`, an unknown field is `E_OVERLAY_SCHEMA`. Words in a `text` are written as text and may not hold an address.

Bounds (`E_OVERLAY_BOUND`): the document text is at most 262144 characters; at most 16 layers, 2000 primitives, 4000 path segments and polyline points together, 256 anchors.

### Anchors

An anchor says "this point of my drawing belongs to that thing of the witness". It points to a site by its id (`"kind": "site", "ref": 3`), to an edge by its id (`"kind": "edge", "ref": "line-6"`; its place is the middle of the edge's sites), or to a position of the witness in parts of its view box (`"kind": "position", "ref": [0.5, 0.1]`).

Each anchor is marked `"origin": "derived"` or `"origin": "manual"`:

- **derived**: the place is computed from the layout when the overlay is drawn. It has no `x` and `y` and is always exactly on its target.
- **manual**: the artist placed it by hand, at `x`, `y` in view-box units. It may be off its target; by how much is measured.

## The three fidelity classes

- **aesthetic**: the overlay claims no correspondence with the witness. It is decoration. Nothing is checked.
- **faithful**: the overlay claims that each of its anchors sits on what it points to, within a stated tolerance. This is checked every time the overlay is drawn.
- **transformed**: the overlay says itself that it moves, bends or restyles what the witness shows.

### The tolerance rule

A faithful overlay states `tolerance`, in view-box units. It must be 0 or more and at most 5 percent of the longer side of the target view box (50 units in a 1000 by 1000 box); a larger stated tolerance is refused (`E_OVERLAY_FIDELITY`), and so is a faithful overlay with no anchor. For each anchor the offset is the straight distance between where the anchor is placed and where its target is in the layout. If every offset is at most the tolerance, the overlay is reported `faithful`. If any is larger, the overlay is **reported as `transformed`**, with the anchors that failed. The claim in the document is kept in the record beside the reported class; the reported class is the one shown.

Limits of this check, stated plainly: it measures anchors and nothing else. Strokes that are tied to no anchor are not checked. "Faithful" therefore means "the anchors are where they say", not "the drawing is right". An aesthetic or transformed overlay is never reported as faithful.

## Forms

- **Still and reduced motion.** An overlay has no motion: no field can express one. Its still form and its reduced-motion form are the overlay itself.
- **Monochrome.** `--mono` (the "One colour" box in the studio) draws every stroke and fill in the one colour `text`.

## Using it

```
node scripts/scm.mjs overlay validate <overlay.json> [--run <dir> --tick <n>]
node scripts/scm.mjs overlay compose <overlay.json> --run <dir> --tick <n> --view witness|overlay|combined --out <file.svg> [--mono]
```

`validate` checks the document; with a run it also places the anchors and reports the fidelity class. `compose` writes the picture and `<file.svg>.meta.json`, which holds the view, the label, the witness digest (the same for all three views), the overlay digest, the credits, `derivation: "A"` and the fidelity report. The same inputs give the same bytes.

In the studio the pane "Artist overlay" takes the document by text area, offers the three views by keyboard, and gives the composed SVG and its record in a text area to copy. The studio writes no file.

Examples, valid and refused, are in `experiments/fixtures/overlay-examples.json`.

## Refusal codes

`E_OVERLAY_SCHEMA` (shape, field, type, number), `E_OVERLAY_PRIMITIVE` (a kind outside the allowlist), `E_OVERLAY_COLOUR`, `E_OVERLAY_BOUND`, `E_OVERLAY_CREDIT`, `E_OVERLAY_IDENTITY`, `E_OVERLAY_ANCHOR`, `E_OVERLAY_FIDELITY`.

Reserved names: the prefixes `scm.identity.`, `identity.` and `sigil.`, at the start of a string or after any character that is not a letter or a digit; and the words `sigil`, `kannaka` and `identity mark`, anywhere. The list is `RESERVED_PREFIXES` and `RESERVED_WORDS` in `src/overlay/schema.js`; the owner adds terms there.

They are looked for in what a string reads as to a person, not in its characters (`skeletonOf`): full-width letters and the long s are folded, accents and characters that are not seen (zero-width space, soft hyphen, direction marks) are taken out, case is ignored, look-alike letters of Cyrillic and Greek and digits used for letters are read as their Latin letter, and for the words every separator is dropped first, so `s i g i l` and `s-i-g-i-l` are found too. Apart from that, words may hold no character that is not seen or that turns the direction of reading, no line separator and no half of a surrogate pair (`E_OVERLAY_SCHEMA`).

Limits of this check, stated plainly. The table of look-alike letters is a list of the common ones, not all of Unicode, so a rarer look-alike can pass. Digits and signs read as letters: 0 o, 1 i, 3 e, 4 a, 5 s, 7 t, 9 and 6 g, $ s, ! i, @ a, and the two-character forms `|<` (k) and `/\` (a); other such forms (8 for b, 2 for z, a bracket for c) are not in the table. The digit 1, capital I, small l and the bar | are read as each other (a third reading, in which every "l" is an "i" on both sides), so `sigi1` and `ldentity.` are refused; the price is that a harmless word such as "sigli" is refused too. Because separators are dropped, words that spell a reserved word across a gap are refused although they mean nothing by it. The check reads strings only: a mark drawn with strokes is not recognised. Of two equal keys in the JSON text the last one wins. The words of an overlay may say anything else, "checked" or "true" included; what tells an overlay view from the witness is the caption "not the witness", not the artist's words. A bare host name with no `://` passes as words; it is written as text and is not a link.

## The artwork view of the pair viewer

Stage 14 (`docs/adr/0015-separate-the-visual-witness-from-the-artists-interpretation.md`). The studio pane "Two histories, one structure?" (`src/ui/pairs.js`; `docs/E3.md`, "The port-anchored layout") has a third view, artwork, beside its two unstyled views. It takes an overlay document of the format above, by text area, with `target.projectionId` set to `scm/projection/e3-port-anchored/0.1`, and draws it above each of the two plates with the caption "Not the witness". The unstyled views stay one choice away, and the contract above holds unchanged: the overlay code is handed the layout only, never a state, a pair or a run, and `tests/ui-pairs.test.mjs` checks that the state digests of all 49 ticks of both sides and the text of the pair row are the same before, during and after the artwork view. The view keeps its own record in a separate text area (`scm/pair-artwork/0.1`: overlay digest, artist handle, licence, source, pair kind and index, tick, state digests, view parameters), so artwork and its credits are stored apart from the comparison. One synthetic example ships (`EXAMPLE_PAIR_OVERLAY`: position anchors only, artist `artist-01`, licence CC0-1.0, fidelity class aesthetic). The identity rule is the same as everywhere: nothing here touches a mark. Not built: drawing tools, a gallery, and any path by which artwork changes a research status.

## Not in this stage

Free drawing tools, an overlay on a play picture, signing of overlays, and a registry of overlays. This stage ships import, anchors and the three views.
