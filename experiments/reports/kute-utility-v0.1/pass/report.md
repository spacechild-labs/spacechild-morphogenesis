# Protocol kute-utility-v0.1: report of the one pass

No group has the outcome `saving`. By section 8 of the protocol: **KUTE is kept for interchange only, and this null is the result.** No utility is claimed.

## Record

- Freeze commit: 4598025ac60a6d06c63f744d4d5206dfe3ed91ac. Freeze digest: sha256:5446666fcbeaa055839be2d94d924f44f24a32db2469a49342ebd71d266b9e83. Pinned files: 70.
- Training grant committed in bc0e9c02856c7603f0a3ecb7c6e404765c7b3e3c, held-out grant in 3f0d5ed776493aa4a2225882eccc10851e9495cd, each alone and pushed. The pass was run at the second one with a clean checkout, after `corpus.mjs digests --check` passed.
- One pass, not interrupted, 204 runs. Exit code 0. All 48 checks of section 6 passed.
- Executable: sha256 2768d52b692e0e17fe58b5d9766f60f43cf5a700d061553ac76fc0ff6eaa2853, `kute 0.10.0`. Node 24.13.0, zlib 1.3.1-470d3a2, Brotli 1.1.0.
- Digest of the exact part: sha256:8573796ed8b07afe1889bc9c62e6edbc58bc0bdce1e13f0b26e2acffc055a756.
- Files here: `analysis.json` is the tool's `measured.json`, `exact.json` and `corpus-digests.json` are its other two files, `log.txt` is what it printed. All are byte for byte as written. The run folders are not kept; they can be rebuilt only from the commit above, since the seeds are now spent.

## Result

| Group | Unit | KUTE container | Vocabulary | W (both) | R (`dict-stream`) | B (best compressed) | Saving 1 - W / R | W below B |
|---|---|---|---|---|---|---|---|---|
| `e0-walk` | short | 1059 | 10668 | 11727 | 1612 | 355 | -6.275 | no |
| `e0-walk` | long | 20290 | 10668 | 30958 | 65336 | 11169 | 0.526 | no |
| `e1-kick` | short | 1293 | 7163 | 8456 | 1580 | 348 | -4.352 | no |
| `e1-kick` | long | 2512 | 7163 | 9675 | 4447 | 1053 | -1.176 | no |
| `e2-kick` | short | 753 | 8710 | 9463 | 1656 | 526 | -4.714 | no |
| `e2-kick` | long | 3637 | 8710 | 12347 | 5242 | 2540 | -1.355 | no |

| Group | Size chosen | Outcome |
|---|---|---|
| `e0-walk` | 64 | `saving-only-on-long-runs` |
| `e1-kick` | 64 | `no-saving` |
| `e2-kick` | 64 | `no-saving` |

## Reading

- The one saving against the uncompressed reference is on the long walks. There ordinary Brotli needs 11,169 bytes and KUTE 30,958; the KUTE container alone, without its vocabulary, is 20,290 and also larger than Brotli's.
- On both kicked laws the vocabulary file alone is larger than the whole reference stream, on both lengths.
- The smallest size, 64, was chosen in every group. That is the edge of the list of sizes; a smaller one was not tried and will not be under this protocol.
- What did work: every round trip was exact, damage was refused, encoding was repeatable, and no learned composite spans two runs. That is why KUTE stays usable for interchange.
- `strict` refused all runs it had to in `e0-walk` (31) and `e1-kick` (32). In `e2-kick` no evaluation run held an unknown symbol, so there the refusal was **not exercised**.
- The outcomes are those the rehearsal on development seeds had shown (`docs/KUTE.md`), so this pass confirms and does not surprise.
- Not shown: anything about other corpora, lengths, sizes or versions of KUTE, about prompt tokens, or about what a composite means. Six byte counts are compared; there is no interval.
