import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { render } from "../lib/render.mjs";
import { canonicalHtml, provenance, verifyRenderedProvenance } from "../lib/sign.mjs";

const paper = {
  name: "Test Press",
  signing_pubkey_hex: "f".repeat(64),
  instrument_of_record: "https://captioneer.io",
};
const edition = {
  no: 1,
  date: "2026-07-10",
  lead: {
    headline: "Canonical provenance survives its own colophon",
    paragraphs: [{ text: "A visible claim.", tier: "verified" }],
  },
};
const seedHex = "42".repeat(32);
const pressCli = fileURLToPath(new URL("../press.mjs", import.meta.url));

function signedCopy() {
  const bare = render(paper, edition);
  const prov = provenance(Buffer.from(bare, "utf8"), seedHex);
  const html = render(paper, { ...edition, ...prov });
  return { bare, prov, html };
}

test("published provenance stamps round-trip to canonical HTML", () => {
  const { bare, prov, html } = signedCopy();
  assert.equal(canonicalHtml(html), bare);

  const result = verifyRenderedProvenance(html, { ...prov });
  assert.equal(result.valid, true);
  assert.equal(result.hash_matches, true);
  assert.equal(result.hash_stamp_matches, true);
  assert.equal(result.signature_valid, true);
  assert.match(html, new RegExp(`key <span class="mono">${prov.signing_pubkey_hex.slice(0, 16)}…`));
  assert.doesNotMatch(html, /ffffffffffffffff…/);
});

test("body tampering fails canonical hash verification", () => {
  const { prov, html } = signedCopy();
  const tampered = html.replace("A visible claim.", "A changed claim.");
  const result = verifyRenderedProvenance(tampered, { ...prov });
  assert.equal(result.valid, false);
  assert.equal(result.hash_matches, false);
});

test("colophon tampering fails even when canonical content is intact", () => {
  const { prov, html } = signedCopy();
  const tampered = html.replace(prov.canonical_sha256, "0".repeat(64));
  const result = verifyRenderedProvenance(tampered, { ...prov });
  assert.equal(result.valid, false);
  assert.equal(result.hash_matches, true);
  assert.equal(result.hash_stamp_matches, false);
});

test("CLI builds and verifies a signed archive with an entry-scoped key", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "open-press-provenance-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paperPath = join(dir, "press.config.json");
  const editionPath = join(dir, "edition.json");
  const outdir = join(dir, "archive");
  const manifestPath = join(dir, "editions.json");
  const htmlPath = join(outdir, "2026-07-10-no1.html");
  writeFileSync(paperPath, JSON.stringify(paper));
  writeFileSync(editionPath, JSON.stringify(edition));

  const built = spawnSync(process.execPath, [pressCli, "build", editionPath, "--paper", paperPath, "--outdir", outdir], {
    encoding: "utf8",
    env: { ...process.env, PRESS_SIGN_HEX: seedHex },
  });
  assert.equal(built.status, 0, built.stderr);

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.editions[0].signing_pubkey_hex.length, 64);
  assert.match(manifest.signing_key.scheme, /canonical HTML bytes/);

  const verified = spawnSync(process.execPath, [pressCli, "verify", htmlPath], { encoding: "utf8" });
  assert.equal(verified.status, 0, verified.stderr);
  assert.match(verified.stdout, /^VERIFIED COPY /);
  assert.match(verified.stdout, /not that what it reports is true/);

  writeFileSync(htmlPath, readFileSync(htmlPath, "utf8").replace("A visible claim.", "A changed claim."));
  const rejected = spawnSync(process.execPath, [pressCli, "verify", htmlPath], { encoding: "utf8" });
  assert.equal(rejected.status, 1);
  assert.match(rejected.stdout, /^FAILED COPY /);
});

test("the README's steps work in a new paper's own folder, and the archive is not written over", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "open-press-steps-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, "morning-ledger");
  mkdirSync(cwd);
  const run = (...args) => spawnSync(process.execPath, [pressCli, ...args], { cwd, encoding: "utf8" });
  const write = (e) => writeFileSync(join(cwd, "my-edition.json"), JSON.stringify(e));
  const archive = () => JSON.parse(readFileSync(join(cwd, "editions.json"), "utf8"));

  assert.equal(run("new", "The Morning Ledger").status, 0);
  assert.match(run("new", "Another").stderr, /already here/);
  write(edition);
  const built = run("build", "my-edition.json");
  assert.equal(built.status, 0, built.stderr);
  assert.equal(archive().paper, "The Morning Ledger");
  const page = join(cwd, "editions/2026-07-10-no1.html");
  assert.equal(run("verify", page).status, 0);

  const first = readFileSync(page, "utf8");
  assert.equal(run("build", "my-edition.json").status, 0, "building the same edition again changes nothing");
  write({ ...edition, lead: { ...edition.lead, headline: "Another headline" } });
  const again = run("build", "my-edition.json");
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already in the archive/);
  assert.equal(readFileSync(page, "utf8"), first);
  assert.equal(run("build", "my-edition.json", "--replace").status, 0);
  assert.notEqual(readFileSync(page, "utf8"), first);
  assert.equal(archive().editions.length, 1);
});

test("a paper is not filed in another paper's archive", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "open-press-other-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "press.config.json"), JSON.stringify({ name: "Mine" }));
  writeFileSync(join(dir, "editions.json"), JSON.stringify({ paper: "Theirs", editions: [] }));
  writeFileSync(join(dir, "my-edition.json"), JSON.stringify(edition));
  const built = spawnSync(process.execPath, [pressCli, "build", "my-edition.json"], { cwd: dir, encoding: "utf8" });
  assert.equal(built.status, 1);
  assert.match(built.stderr, /archive of "Theirs", not of "Mine"/);
});

test("a signed edition is not lost: not by another folder, not by --replace, not by a bad key", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "open-press-signed-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "press.config.json"), JSON.stringify({ name: "Mine" }));
  const write = (e) => writeFileSync(join(dir, "e.json"), JSON.stringify(e));
  const run = (env, ...args) => spawnSync(process.execPath, [pressCli, ...args], { cwd: dir, encoding: "utf8", env: { ...process.env, PRESS_SIGN_HEX: env } });
  const key = "11".repeat(32);

  write(edition);
  assert.equal(run(key, "build", "e.json").status, 0);
  const record = readFileSync(join(dir, "editions.json"), "utf8");
  for (const args of [["build", "e.json", "--outdir", "out"], ["build", "e.json", "--replace"], ["build", "--replace", "e.json"]]) {
    const tried = run("", ...args);
    assert.equal(tried.status, 1, args.join(" "));
    assert.match(tried.stderr, /already in the archive, signed/);
  }
  const badKey = run("0x" + key, "build", "e.json");
  assert.equal(badKey.status, 1);
  assert.match(badKey.stderr, /not 64 hex characters/);
  assert.doesNotMatch(badKey.stderr, /1111/);
  assert.equal(readFileSync(join(dir, "editions.json"), "utf8"), record);
  assert.equal(run("", "verify", "editions/2026-07-10-no1.html").status, 0);
});

test("a date or number that can't name a file is refused, and so is a folder with no paper", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "open-press-names-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const build = (e) => {
    writeFileSync(join(dir, "e.json"), JSON.stringify(e));
    return spawnSync(process.execPath, [pressCli, "build", "e.json"], { cwd: dir, encoding: "utf8" });
  };
  assert.match(build(edition).stderr, /no press\.config\.json here/);
  writeFileSync(join(dir, "press.config.json"), JSON.stringify({ name: "Mine" }));
  for (const bad of [{ date: "../../escaped" }, { date: "2026/12/26" }, { date: "" }, { no: "/../../up" }, { no: { a: 1 } }]) {
    const built = build({ ...edition, ...bad });
    assert.equal(built.status, 1, JSON.stringify(bad));
    assert.match(built.stderr, /because it names the file/);
  }
});
