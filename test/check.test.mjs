import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { checkEdition } from "../lib/check.mjs";
import { render } from "../lib/render.mjs";

const pressCli = fileURLToPath(new URL("../press.mjs", import.meta.url));
const paper = { name: "Test Press" };
const withBlocks = (...blocks) => ({ no: 1, date: "2026-12-26", lead: { dateline: "26 DECEMBER", headline: "No figure here" }, sections: [{ headline: "S", blocks }] });

const refused = [
  ["unknown tier", withBlocks({ type: "tiles", tiles: [{ n: "7", note: "n", tier: "verfied" }] }), /^sections\[0\]\.blocks\[0\]\.tiles\[0\]: unknown tier "verfied"/],
  ["inherited object key as tier", withBlocks({ type: "timeline", items: [{ date: "d", text: "t", tier: "constructor" }] }), /items\[0\]: unknown tier "constructor"/],
  ["unknown block", withBlocks({ type: "raw", html: "" }, { type: "chart", rows: [["13"]] }), /^sections\[0\]\.blocks\[1\]: unknown block type "chart"/],
  ["block without a type", withBlocks({ text: "words" }), /blocks\[0\]: unknown block type "undefined"/],
  ["tile", withBlocks({ type: "tiles", tiles: [{ n: "42%", note: "n" }] }), /tiles\[0\]: a figure without a tier/],
  ["plain paragraph", withBlocks({ type: "prose", paragraphs: ["Words.", "Losses reached 900."] }), /blocks\[0\]\.paragraphs\[1\]: a figure without a tier/],
  ["prose text", withBlocks({ type: "prose", text: "Losses reached 900." }), /blocks\[0\]: a figure without a tier/],
  ["timeline item", withBlocks({ type: "timeline", items: [{ date: "7 July", text: "3 ships" }] }), /items\[0\]: a figure without a tier/],
  ["verdict line", withBlocks({ type: "verdict", lines: [{ label: "L", text: "down 4" }] }), /lines\[0\]: a figure without a tier/],
  ["table", withBlocks({ type: "table", head: ["who"], rows: [["a", "12"]] }), /blocks\[0\]: a figure without a tier/],
  ["tier on a prose block that has paragraphs", withBlocks({ type: "prose", tier: "claimed", paragraphs: ["Words."] }), /blocks\[0\]: "tier" is not printed on a prose block \(put it on each paragraph\)/],
  ["quote on a tiles block", withBlocks({ type: "tiles", quote: "q", tiles: [{ n: "x", note: "n" }] }), /blocks\[0\]: "quote" is not printed on a tiles block/],
  ["tier on raw HTML", withBlocks({ type: "raw", html: "", tier: "verified" }), /blocks\[0\]: "tier" is not printed on a raw block/],
  ["quote on a paragraph that is not claimed", withBlocks({ type: "prose", paragraphs: [{ text: "Words.", tier: "reported", quote: "q" }] }), /paragraphs\[0\]: "quote" is printed only/],
  ["quote on a tile", withBlocks({ type: "tiles", tiles: [{ n: "x", note: "n", tier: "claimed", quote: "q" }] }), /tiles\[0\]: "quote" is printed only/],
  ["quote on the lead", { date: "2026-12-26", lead: { headline: "H", tier: "claimed", quote: "q" } }, /^lead: "quote" is printed only/],
  ["section headline", { date: "2026-12-26", sections: [{ headline: "Down 94%" }] }, /^sections\[0\]: a figure without a tier/],
  ["lead headline", { date: "2026-12-26", lead: { headline: "Down 94%" } }, /^lead: a figure without a tier/],
];

for (const [name, edition, message] of refused) {
  test(`refused, with its place: ${name}`, () => {
    const { problems } = checkEdition(paper, edition);
    assert.equal(problems.length, 1, problems.join("\n"));
    assert.match(problems[0], message);
  });
}

test("tiered figures, dates and words pass, and every tier given is printed", () => {
  const edition = withBlocks(
    { type: "prose", text: "Losses reached 900.", tier: "reported" },
    { type: "tiles", tiles: [{ n: "🔎", note: "no figure" }, { n: 42, note: "n", tier: "reported" }] },
    { type: "timeline", items: [{ date: "7 July 2026", text: "It sank." }] },
    { type: "verdict", title: "3 things", tier: "reported", lines: [{ label: "L", text: "down 4", tier: "reported" }] },
    { type: "table", rows: [["a", "12"]], tier: "reported" },
  );
  edition.sections[0] = { ...edition.sections[0], headline: "Down 94%", tier: "reported" };
  assert.deepEqual(checkEdition(paper, edition), { problems: [], unchecked: [] });
  const stamps = render(paper, edition).match(/◑ REPORTED/g);
  assert.equal(stamps.length, 1 + 6); // the legend, then one per tier above
});

test("the renderer never drops an unknown tier or block", () => {
  assert.throws(() => render(paper, withBlocks({ type: "chart" })), /unknown block type "chart"/);
  assert.throws(() => render(paper, withBlocks({ type: "tiles", tiles: [{ n: "x", note: "n", tier: "sure" }] })), /unknown tier "sure"/);
});

test("the CLI writes nothing for a refused edition, and names raw blocks it did not check", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "open-press-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const editionPath = join(dir, "edition.json");
  const build = (edition) => {
    writeFileSync(editionPath, JSON.stringify(edition));
    return spawnSync(process.execPath, [pressCli, "build", editionPath, "--outdir", join(dir, "editions")], { encoding: "utf8" });
  };

  const bad = build(withBlocks({ type: "chart" }, { type: "tiles", tiles: [{ n: "42%", note: "n" }] }));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^Not built: /);
  assert.match(bad.stderr, /blocks\[0\]: unknown block type "chart"/);
  assert.match(bad.stderr, /blocks\[1\]\.tiles\[0\]: a figure without a tier/);
  assert.equal(existsSync(join(dir, "editions")), false);
  assert.equal(existsSync(join(dir, "editions.json")), false);

  const good = build(withBlocks({ type: "raw", html: "<b>42%</b>" }));
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /raw HTML, tiers not checked: sections\[0\]\.blocks\[0\]/);
});
