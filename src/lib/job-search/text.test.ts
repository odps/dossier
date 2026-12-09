import { describe, expect, it } from "vitest";

import { fromMarkdown, plainText, remoteFromText } from "./text";

describe("text from sources", () => {
  it("takes HTML out of a field, entities decoded, on one line", () => {
    expect(plainText("Senior <strong>Designer</strong> &amp;\n  Researcher")).toBe("Senior Designer & Researcher");
    expect(plainText(null)).toBe("");
  });

  it("reads light Markdown as plain text, keeping line breaks", () => {
    expect(fromMarkdown("**Who we are**\r\nA team.\n\n\n\n__Perks__\n- Lunch")).toBe("Who we are\nA team.\n\nPerks\n- Lunch");
    expect(fromMarkdown(undefined)).toBe("");
  });

  it("knows a remote posting from its place or title, in English and Spanish", () => {
    for (const place of ["Remote - Spain", "100% remoto", "Teletrabajo", "Valencia (en remoto)", "España · Remota", "Remote EU"]) expect(remoteFromText(place)).toBe(true);
    expect(remoteFromText("Madrid", "Desarrollador Java (Remoto)")).toBe(true);
    for (const place of ["Valencia", "Madrid · Híbrido", "Barcelona (teletrabajo parcial)", "Teletrabajo posible", "Hybrid - Berlin, remote days", "Remotely managed site"]) {
      expect(remoteFromText(place)).toBeNull();
    }
  });
});
