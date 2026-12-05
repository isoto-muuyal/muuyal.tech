import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyClick } from "./analytics";

describe("classifyClick", () => {
  it("honours explicit data-track attributes first", () => {
    assert.equal(classifyClick({ href: "https://github.com/x", track: "demo", label: "" }), "demo_click");
    assert.equal(classifyClick({ href: null, track: "Resume", label: "" }), "resume_download");
    assert.equal(classifyClick({ href: null, track: "github", label: "" }), "github_click");
  });

  it("detects GitHub links by host", () => {
    assert.equal(
      classifyClick({ href: "https://github.com/user/repo", track: null, label: "View on GitHub" }),
      "github_click",
    );
    assert.equal(classifyClick({ href: "https://gist.github.com/abc", track: null, label: "" }), "github_click");
  });

  it("detects resume downloads by path", () => {
    assert.equal(classifyClick({ href: "/resume.pdf", track: null, label: "Download" }), "resume_download");
    assert.equal(classifyClick({ href: "https://site.dev/files/cv-2026.pdf", track: null, label: "" }), "resume_download");
    assert.equal(classifyClick({ href: "/docs/cvs-guide", track: null, label: "" }), null);
  });

  it("detects external demo links by label", () => {
    assert.equal(
      classifyClick({ href: "https://app.example.com", track: null, label: "link-live-demo Live demo" }),
      "demo_click",
    );
    assert.equal(classifyClick({ href: "/project/demo", track: null, label: "demo" }), null);
  });

  it("returns null for ordinary clicks", () => {
    assert.equal(classifyClick({ href: "/#contact", track: null, label: "Contact" }), null);
    assert.equal(classifyClick({ href: null, track: null, label: "button-menu" }), null);
    assert.equal(classifyClick({ href: null, track: "unknown", label: "" }), null);
  });
});
