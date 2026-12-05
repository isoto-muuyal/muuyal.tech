import { describe, it } from "node:test";
import assert from "node:assert/strict";
import defaultContent from "../client/src/data/content.json";
import en from "../client/src/locales/en.json";
import es from "../client/src/locales/es.json";
import { mergeLocaleTree, siteContentSchema, validateLocaleTree } from "./site-content";

describe("siteContentSchema", () => {
  it("accepts the bundled content", () => {
    assert.equal(siteContentSchema.safeParse(defaultContent).success, true);
  });

  it("rejects duplicate ids, bad slugs and unsafe URLs", () => {
    const duplicate = structuredClone(defaultContent);
    duplicate.services[1].id = duplicate.services[0].id;
    assert.equal(siteContentSchema.safeParse(duplicate).success, false);

    const badSlug = structuredClone(defaultContent);
    badSlug.projects[0].id = "Has Spaces";
    assert.equal(siteContentSchema.safeParse(badSlug).success, false);

    const script = structuredClone(defaultContent);
    script.company.linkedin = "javascript:alert(1)";
    assert.equal(siteContentSchema.safeParse(script).success, false);
  });
});

describe("validateLocaleTree", () => {
  it("accepts the bundled translations", () => {
    assert.deepEqual(validateLocaleTree(en), []);
    assert.deepEqual(validateLocaleTree(es), []);
  });

  it("reports invalid leaves with their path", () => {
    assert.deepEqual(validateLocaleTree({ hero: { title: 1 } }), ["hero.title: must be text, a list of text or a group"]);
    assert.deepEqual(validateLocaleTree([]), ["root: must be an object"]);
  });
});

describe("mergeLocaleTree", () => {
  const defaults = { a: "A", list: ["x"], group: { b: "B" } };

  it("applies matching overrides", () => {
    assert.deepEqual(mergeLocaleTree(defaults, { a: "a2", list: ["y", "z"], group: { b: "b2" } }), {
      a: "a2",
      list: ["y", "z"],
      group: { b: "b2" },
    });
  });

  it("keeps defaults for missing or mistyped keys and drops unknown keys", () => {
    assert.deepEqual(mergeLocaleTree(defaults, { a: 5, group: "oops", extra: "ignored" }), defaults);
    assert.deepEqual(mergeLocaleTree(defaults, null), defaults);
  });
});
