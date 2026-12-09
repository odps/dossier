import { describe, expect, it } from "vitest";

import { countPdfPages } from "./pages";
import { pdfTextString, withPdfInfo } from "./info";

// A PDF laid out as Chromium's Skia writes them: the information dictionary
// first, a cross-reference table and a trailer.
function chromiumPdf(): Uint8Array {
  const objects = [
    "1 0 obj\n<</Title (Jane Doe \\(Resume\\))\n/Creator (Mozilla/5.0 \\(Windows NT 10.0\\) HeadlessChrome/158.0.0.0)\n/Producer (Skia/PDF m158)>>\nendobj\n",
    "2 0 obj\n<</Type /Catalog /Pages 3 0 R>>\nendobj\n",
    "3 0 obj\n<</Type /Pages /Count 1 /Kids [4 0 R]>>\nendobj\n",
    "4 0 obj\n<</Type /Page /Parent 3 0 R /MediaBox [0 0 595 842]>>\nendobj\n",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xref = body.length;
  body += `xref\n0 5\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<</Size 5\n/Root 2 0 R\n/Info 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(body);
}

const latin1 = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

describe("withPdfInfo (Xperia fork)", () => {
  it("appends the new information as an update readers take, and blanks the browser's user agent in place", () => {
    const pdf = chromiumPdf();
    const updated = withPdfInfo(pdf, { title: "Jane Doe – Resume", author: "Jane Doe", subject: "Product Designer @ Ledgerly", keywords: ["Figma", "UX"] }, new Date(Date.UTC(2026, 11, 9, 15, 30)));
    const text = latin1(updated);
    // The bytes before keep their places, so the old cross-reference table still holds.
    expect(updated.length).toBeGreaterThan(pdf.length);
    expect(latin1(updated.slice(0, pdf.length)).replace(/\(\s+\)/, "()")).toBe(latin1(pdf).replace(/\/Creator \((?:\\.|[^\\)])*\)/, "/Creator ()"));
    expect(text).not.toContain("HeadlessChrome");
    expect(text).not.toContain("Mozilla");

    const update = text.slice(pdf.length);
    expect(update).toMatch(/^\n5 0 obj\n<<\/Title <FEFF/);
    expect(update).toContain(`/Author ${pdfTextString("Jane Doe")}`);
    expect(update).toContain(`/Subject ${pdfTextString("Product Designer @ Ledgerly")}`);
    expect(update).toContain(`/Keywords ${pdfTextString("Figma, UX")}`);
    expect(update).toContain("/Creator (Dossier)\n/Producer (Dossier)\n/CreationDate (D:20261209153000Z)");
    expect(update).toContain("trailer\n<</Size 6\n/Root 2 0 R\n/Info 5 0 R\n/Prev ");

    // The new cross-reference entry points at the new object, and startxref at the new table.
    const objectAt = Number(/xref\n5 1\n(\d{10}) 00000 n \n/.exec(update)![1]);
    expect(text.slice(objectAt, objectAt + 7)).toBe("5 0 obj");
    const xrefAt = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(update)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
    expect(countPdfPages(updated)).toBe(1);
  });

  it("writes any script, in UTF-16 with its byte order mark", () => {
    expect(pdfTextString("Zoë")).toBe("<FEFF005A006F00EB>");
    expect(pdfTextString("آیین")).toBe("<FEFF062206CC06CC0646>");
  });

  it("leaves a PDF it can't read as it is", () => {
    const odd = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<</Type /XRef>>\nstream\nendstream\nendobj\nstartxref\n9\n%%EOF");
    expect(withPdfInfo(odd, { title: "x" })).toBe(odd);
    const encrypted = latin1(chromiumPdf()).replace("/Info 1 0 R>>", "/Info 1 0 R /Encrypt 9 0 R>>");
    const bytes = new TextEncoder().encode(encrypted);
    expect(withPdfInfo(bytes, { title: "x" })).toBe(bytes);
  });
});
