// @vitest-environment-options {"url": "https://es.linkedin.com/jobs/view/123/apply"}
import { afterEach, describe, expect, it, vi } from "vitest";

import { bookmarkletHref } from "./bookmarklet";

// (Xperia fork) The bookmarklet on a site whose terms forbid automation:
// it reads nothing, opens nothing, and offers the answers to copy.

const DOSSIER = "https://dossier.example:8443";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("the bookmarklet on LinkedIn", () => {
  it("doesn't open Dossier's window nor read the form, and says why", () => {
    document.body.innerHTML = `<form><label for="e">Email</label><input id="e" type="email"></form>`;
    vi.spyOn(window, "open");
    // The panel's shadow root is closed: kept here to read it.
    const roots: ShadowRoot[] = [];
    const attach = Element.prototype.attachShadow;
    vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (this: Element, init: ShadowRootInit) {
      const root = attach.call(this, init);
      roots.push(root);
      return root;
    });
    new Function(decodeURIComponent(bookmarkletHref(DOSSIER, "key").slice("javascript:".length)))();

    expect(window.open).not.toHaveBeenCalled();
    expect(roots[0].textContent).toContain("Dossier doesn't fill forms on es.linkedin.com");
    expect(roots[0].querySelector("a")).toMatchObject({ href: `${DOSSIER}/fill`, target: "_blank", rel: "noopener noreferrer" });
    expect(document.querySelectorAll("[data-dossier-fill]")).toHaveLength(0);
  });
});
