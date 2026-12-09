import { describe, expect, it } from "vitest";

import { channelOf, contactLine, linkedinUrlSchema } from "./contacts";
import { figuresFromText, grossAnnual, NO_FIGURES } from "./offer-salary";

describe("contacts (Xperia fork)", () => {
  it("takes only LinkedIn's own addresses, made whole", () => {
    expect(linkedinUrlSchema.parse("linkedin.com/in/example")).toBe("https://linkedin.com/in/example");
    expect(linkedinUrlSchema.parse("https://es.linkedin.com/in/example")).toBe("https://es.linkedin.com/in/example");
    expect(linkedinUrlSchema.parse("")).toBe("");
    expect(linkedinUrlSchema.safeParse("https://linkedin.com.evil.example/in/x").success).toBe(false);
    expect(linkedinUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
  });

  it("says where an application came from, from what the user said or what Dossier knows", () => {
    expect(channelOf({ channel: "REFERRAL", origin: "AGENT", fromPosting: true })).toBe("REFERRAL");
    expect(channelOf({ channel: null, origin: "AGENT", fromPosting: true })).toBe("AGENT");
    expect(channelOf({ channel: null, origin: "MANUAL", fromPosting: true })).toBe("PORTAL");
    expect(channelOf({ channel: null, origin: "MANUAL", fromPosting: false })).toBeNull();
  });

  it("writes a contact's title and company in one line", () => {
    expect(contactLine({ title: "Design Lead", company: "Acme" })).toBe("Design Lead at Acme");
    expect(contactLine({ title: "", company: "Acme" })).toBe("Acme");
    expect(contactLine({ title: "", company: " " })).toBe("");
  });
});

describe("an offer's salary as figures (Xperia fork)", () => {
  it("guesses the figures from the text as they wrote it", () => {
    expect(figuresFromText("€45.000–50.000 brutos, 14 pagas")).toEqual({ salaryMin: 45000, salaryMax: 50000, salaryCurrency: "EUR", salaryPayments: 14, bonus: null });
    expect(figuresFromText("$120k")).toMatchObject({ salaryMin: 120000, salaryMax: 120000, salaryCurrency: "USD" });
    expect(figuresFromText("")).toEqual(NO_FIGURES);
  });

  it("normalises to gross a year, a payment and the total with the variable part", () => {
    expect(grossAnnual({ salaryMin: 45000, salaryMax: 50000, salaryCurrency: "EUR", salaryPayments: 14, bonus: 5000 })).toEqual({ base: 47500, perPayment: 3393, total: 52500 });
    expect(grossAnnual({ ...NO_FIGURES, salaryMax: 60000 })).toEqual({ base: 60000, perPayment: null, total: 60000 });
    expect(grossAnnual(NO_FIGURES)).toEqual({ base: null, perPayment: null, total: null });
  });
});
