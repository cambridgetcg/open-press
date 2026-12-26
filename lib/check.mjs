/** check.mjs — what the press refuses to print.
 *
 *    checkEdition(paper, edition) -> { problems, unchecked }
 *
 *  `problems` names each place with an unknown tier, an unknown block type,
 *  a tier or quote where it would not be printed, or a figure without a tier. A figure is text with a digit in it: a number
 *  spelled out in words is not seen. Dates and datelines are not figures.
 *  `unchecked` names the raw blocks, whose HTML is the author's own.
 *
 *  This checks that a tier is there, never that it is the right one. */

import { BLOCK_TYPES, paperTiers } from "./render.mjs";

const hasFigure = (...texts) => texts.some((t) => /\p{N}/u.test(String(t ?? "")));

export function checkEdition(paper, edition) {
  const tiers = paperTiers(paper);
  const names = Object.keys(tiers).join(", ");
  const problems = [];
  const unchecked = [];

  const check = (place, tier, ...texts) => {
    if (tier) {
      if (!Object.hasOwn(tiers, tier)) problems.push(`${place}: unknown tier "${tier}" (use ${names})`);
    } else if (hasFigure(...texts)) {
      problems.push(`${place}: a figure without a tier (add "tier": ${names})`);
    }
  };
  // The lens link is made from a quote on a claimed paragraph. Anywhere else it would vanish.
  const quoted = (place, part, isParagraph) => {
    if (part?.quote && !(isParagraph && part.tier === "claimed")) {
      problems.push(`${place}: "quote" is printed only on a paragraph with the tier "claimed"`);
    }
  };
  const paragraphs = (place, list) =>
    (list ?? []).forEach((p, i) => {
      if (typeof p === "string") return check(`${place}[${i}]`, null, p);
      quoted(`${place}[${i}]`, p, true);
      check(`${place}[${i}]`, p.tier, p.text);
    });

  // A tier or quote written on the block itself, where only its parts print one.
  const misplaced = (place, b, printed, ...keys) => {
    for (const key of keys) {
      if (b[key]) problems.push(`${place}: "${key}" is not printed on a ${b.type} block${printed ? ` (put it on each ${printed})` : ""}`);
    }
  };

  const blocks = {
    prose: (at, b) => {
      if (!b.paragraphs) {
        quoted(at, b, true);
        return check(at, b.tier, b.text);
      }
      misplaced(at, b, "paragraph", "tier", "quote");
      paragraphs(`${at}.paragraphs`, b.paragraphs);
    },
    tiles: (at, b) => {
      misplaced(at, b, "tile", "tier", "quote");
      (b.tiles ?? []).forEach((t, i) => {
        quoted(`${at}.tiles[${i}]`, t);
        check(`${at}.tiles[${i}]`, t.tier, t.n, t.unit, t.note);
      });
    },
    timeline: (at, b) => {
      misplaced(at, b, "item", "tier", "quote");
      (b.items ?? []).forEach((x, i) => {
        quoted(`${at}.items[${i}]`, x);
        check(`${at}.items[${i}]`, x.tier, x.text);
      });
    },
    verdict: (at, b) => {
      misplaced(at, b, null, "quote");
      check(at, b.tier, b.title);
      (b.lines ?? []).forEach((l, i) => {
        quoted(`${at}.lines[${i}]`, l);
        check(`${at}.lines[${i}]`, l.tier, l.label, l.text);
      });
    },
    table: (at, b) => {
      misplaced(at, b, null, "quote");
      check(at, b.tier, ...(b.head ?? []), ...(b.rows ?? []).flat());
    },
    raw: (at, b) => {
      misplaced(at, b, null, "tier", "quote");
      unchecked.push(at);
    },
  };

  if (edition.lead) {
    quoted("lead", edition.lead);
    check("lead", edition.lead.tier, edition.lead.headline, edition.lead.dek);
    paragraphs("lead.paragraphs", edition.lead.paragraphs);
  }
  (edition.sections ?? []).forEach((s, i) => {
    const at = `sections[${i}]`;
    quoted(at, s);
    check(at, s.tier, s.kicker, s.headline, s.dek);
    (s.blocks ?? []).forEach((b, j) => {
      const place = `${at}.blocks[${j}]`;
      if (BLOCK_TYPES.includes(b.type)) blocks[b.type](place, b);
      else problems.push(`${place}: unknown block type "${b.type}" (use ${BLOCK_TYPES.join(", ")})`);
    });
  });
  return { problems, unchecked };
}
