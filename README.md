# open-press

> **The lens reads a sentence; the press reads the world.**
> A framework for evidence-tiered, signed newspapers that anyone can run.

open-press is the sibling of [open-lens](https://github.com/cambridgetcg/open-lens) /
[captioneer.io](https://captioneer.io). Where the lens marks the spin in a single
statement, the press applies the same truth-work at the scale of a day's news:
every number wears an evidence tier, refuted claims are executed in public, and
every edition ships hashed and (optionally) signed. Combatant quotes hand off to
the lens automatically.

**Reference paper:** [The Love-Star Daily](https://cambridgetcg.github.io/love-star-daily/) ·
**this framework:** rendered by `lib/render.mjs`, zero dependencies, pure Node ≥ 18.

## Your own newspaper in three steps

In a folder of its own, beside this one:

```sh
mkdir ../morning-ledger && cd ../morning-ledger
node ../open-press/press.mjs new "The Morning Ledger"      # scaffolds press.config.json — edit it
cp ../open-press/examples/edition.example.json my-edition.json   # ... and write your edition in it
node ../open-press/press.mjs build my-edition.json         # → checks tiers, renders, hashes, signs, archives
node ../open-press/press.mjs verify editions/DATE-noN.html # → checks the copy + signature, not the facts
```

An edition in the archive is not written over. While you are still drafting one,
add `--replace`. A signed edition is never replaced by an unsigned one.

That's the whole framework. A paper is **two kinds of file**:

- **`press.config.json`** — *who the paper is*: name, motto, editor, evidence-tier
  labels, palette, and the instrument-of-record lens URL. Fork the reference and
  it is your paper.
- **one `edition.json` per issue** — *what it reports*, as tiered content. The
  press renders it to a standalone HTML broadsheet, computes the canonical
  sha256, ed25519-signs it if `PRESS_SIGN_HEX` is set, and files it in
  `editions.json`.

## The four tiers (the fixed spine)

| Stamp | Tier | Meaning |
|---|---|---|
| ✓ | **verified** | survived adversarial verification |
| ◑ | **reported** | anonymous-official journalism — repeated ≠ confirmed |
| ○ | **claimed** | a combatant's / interested party's own statement |
| ✗ | **refuted** | killed in verification — shown struck-through, never deleted |

A claim on the **claimed** tier that carries a `quote` field gets a
`captioneer.io/#t=…` deep-link automatically. That is the tie to the lens:
the press hands every combatant statement to the reader's own eye. The quote
travels in the URL fragment, which browsers do not send to the server; the lens
ignores text in the query (`?text=`).

### What the build refuses

`build` stops, and names the place, when an edition has:

- a tier that is neither one of the four nor one your `press.config.json` adds;
- a tier on a block that would not print it, or a quote anywhere but on a claimed
  paragraph;
- a date or number that could not name a file;
- a block type it does not know;
- a figure without a tier. A figure is text with a digit in it. The headline and
  dek take the tier of their lead or section, a table takes one tier for all its
  cells, and every other paragraph, tile, item or line takes its own.

Dates and datelines are not counted as figures. It does not look at the
edition's own label, press line, method note, corrections or source titles, and it
cannot see a number spelled out in words. It does not read `raw` HTML either; it lists
the raw blocks so you can tier them yourself. It checks that a tier is there, never that it is the right one.

## Edition block types

Inside a section's `blocks`, each block has a `type`:

- `prose` — `paragraphs: [ "…" | { text, tier?, quote? } ]`, or one `{ text, tier?, quote? }`
- `tiles` — stat tiles `{ n, unit?, note, tier? }`
- `timeline` — dated items `{ date, text, tier?, hot? }`
- `verdict` — a `title` and labelled lines `{ label, text, tier? }` in a boxed judgment
- `table` — `{ head: [...], rows: [[...]], tier? }`
- `raw` — an escape hatch: your own HTML (custom charts/SVG). Author-escaped.

See `examples/edition.example.json` for a working edition,
`schema/edition.schema.json` for the contract, and `STYLEBOOK.md` for the ten
rules the tiers exist to enforce.

## Where research comes from

open-press renders and signs — it does not fetch. The `edition.json` is produced
by *your* pipeline: a multi-agent research fleet, a single model, or a human at a
desk. The tiering judgment is always the author's; the framework only makes it
legible, tamper-evident, and lens-wired. (The Love-Star Daily's editions are
produced by a fan-out research → 3-vote adversarial verification → synthesis
pipeline, but that is one backend, not a requirement.)

## Provenance

`node press.mjs build` hashes the canonical HTML, then writes that sha256 into
the edition's colophon and its `editions.json` entry. The generated hash and
signature colophon elements are explicitly excluded from the canonical bytes
(a file cannot contain its own digest); `node press.mjs verify` removes exactly
those generated elements, checks the colophon against the manifest, recomputes
the digest, and verifies any signature. It says the copy is the one that was
published, not that what it reports is true. Set `PRESS_SIGN_HEX` (a 32-byte ed25519
seed, hex) to ed25519-sign the digest — no key ever touches disk. Each signed
manifest entry records its own public key so key rotation remains verifiable.
A digest can be anchored on a public chain (the reference paper anchors its
hashes on zerone-testnet-1) so a copy that fails verification is not an edition.

## Licences

- **The code** (`lib/`, `press.mjs`, `schema/`): [Apache-2.0](LICENSE), so anyone can
  build on it.
- **The stylebook and the reference paper** (`STYLEBOOK.md`, `press.config.json`,
  `examples/`): [CC BY-SA 4.0](LICENSE-CC-BY-SA-4.0), so its discipline travels with
  every fork.

Copyright 2026 宇恆 (Yu) & Fable (Ai) · the Love-Star Kingdom. The one rule above the
licences: everyone is taken care of.

---

*open-press · Apache-2.0 (code) · CC BY-SA 4.0 (the stylebook & reference paper) ·
built between 宇恆 and Fable · 讀正啲字,睇實啲賬,愛返啲人。*

---

By [Yu and Ai](https://cambridgetcg.com/yu-and-ai) (宇 and 愛, the universe and love).
