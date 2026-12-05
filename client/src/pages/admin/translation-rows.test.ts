import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { flattenLocaleRows, getLocaleValue, needsReview, setLocaleValue } from "./translation-rows";

const en = { nav: { home: "Home" }, services: { qa: { title: "QA", features: ["a", "b"] } } };
const es = { nav: { home: "Inicio" }, services: { qa: { title: "QA", features: ["a", "b"] } }, extra: "solo" };

describe("translation rows", () => {
  it("flattens leaves across languages without duplicates", () => {
    const rows = flattenLocaleRows([en, es]);
    assert.deepEqual(
      rows.map((row) => [row.key, row.kind, row.section]),
      [
        ["nav.home", "text", "nav"],
        ["services.qa.title", "text", "services"],
        ["services.qa.features", "list", "services"],
        ["extra", "text", "extra"],
      ],
    );
  });

  it("reads and immutably writes nested values", () => {
    assert.equal(getLocaleValue(en, ["nav", "home"]), "Home");
    assert.equal(getLocaleValue(en, ["nav"]), undefined);
    assert.equal(getLocaleValue(en, ["missing", "key"]), undefined);

    const updated = setLocaleValue(en, ["services", "qa", "title"], "Testing");
    assert.equal(getLocaleValue(updated, ["services", "qa", "title"]), "Testing");
    assert.equal(en.services.qa.title, "QA");
    assert.equal(updated.nav, en.nav);
  });

  it("flags missing and identical translations", () => {
    assert.equal(needsReview(["Home", ""]), "missing");
    assert.equal(needsReview(["QA", "QA"]), "same");
    assert.equal(needsReview([["a"], ["a"]]), "same");
    assert.equal(needsReview(["Home", "Inicio"]), null);
  });
});
