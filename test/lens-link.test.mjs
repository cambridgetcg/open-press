import assert from "node:assert/strict";
import test from "node:test";

import { render } from "../lib/render.mjs";

test("a claimed quote opens the lens from the URL fragment and stays out of the query", () => {
  const quote = `We've got no shortage & "50% more" 🙂 #1`;
  const edition = { date: "2026-12-26", lead: { headline: "H", paragraphs: [{ text: "They said so.", tier: "claimed", quote }] } };

  for (const base of ["https://captioneer.io", "https://captioneer.io/"]) {
    const html = render({ name: "Test Press", instrument_of_record: base }, edition);
    const href = html.match(/class="lens" href="([^"]+)"/)[1].replaceAll("&#39;", "'").replaceAll("&amp;", "&");
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, "https://captioneer.io/");
    assert.equal(url.search, "");
    // The lens reads location.hash, takes what follows "#t=" and decodes it.
    assert.ok(url.hash.startsWith("#t="));
    assert.equal(decodeURIComponent(url.hash.slice(3)), quote);
  }
});
