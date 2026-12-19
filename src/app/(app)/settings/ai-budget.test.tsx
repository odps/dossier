import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "@/components/toast";

import { updateSettings } from "./actions";
import { AiBudget } from "./ai-budget";

vi.mock("./actions", () => ({ updateSettings: vi.fn(async () => ({ ok: true, data: null })) }));
vi.mock("@/components/toast", () => ({
  toast: vi.fn(),
  toastResult: (result: { ok: boolean; error?: string }) => {
    if (!result.ok) toast(result.error!);
    return result;
  },
}));

const initial = { aiMonthlyBudget: 5, aiPriceInput: 2.5, aiPriceOutput: 15, studyLanguage: "Spanish" };

beforeEach(() => vi.mocked(updateSettings).mockClear());

describe("(Xperia fork) Settings → AI: the monthly budget", () => {
  it("shows the month's spending in euros and says it counts everything", () => {
    render(<AiBudget initial={initial} spent={1.8} />);
    const budget = screen.getByLabelText("Monthly AI budget, in €");
    expect(budget).toHaveValue("5");
    expect(budget).toHaveAccessibleDescription(/^About €1\.80 so far this month\. It counts all AI use, what you ask for too\. What Dossier does with AI on its own .* stops at the budget/);
    expect(screen.getByLabelText("Price per million input tokens, in €")).toHaveValue("2.5");
  });

  it("saves an amount with a comma when the field is left, and refuses one that isn't", async () => {
    const user = userEvent.setup();
    render(<AiBudget initial={initial} spent={0} />);
    const budget = screen.getByLabelText("Monthly AI budget, in €");
    await user.clear(budget);
    await user.type(budget, "20,5");
    await user.tab();
    expect(updateSettings).toHaveBeenLastCalledWith({ aiMonthlyBudget: 20.5 });
    await user.clear(budget);
    await user.type(budget, "lots{Enter}");
    expect(budget).toHaveAccessibleDescription("An amount in euros, from 0 to 1,000.");
    expect(updateSettings).toHaveBeenCalledTimes(1);
  });

  it("saves the prices and the language, and nothing that didn't change", async () => {
    const user = userEvent.setup();
    render(<AiBudget initial={initial} spent={0} />);
    await user.click(screen.getByLabelText("Price per million input tokens, in €"));
    await user.tab();
    expect(updateSettings).not.toHaveBeenCalled();
    const output = screen.getByLabelText("Price per million output tokens, in €");
    await user.clear(output);
    await user.type(output, "13{Enter}");
    expect(updateSettings).toHaveBeenLastCalledWith({ aiPriceOutput: 13 });
    const language = screen.getByLabelText("Language of Dossier's notes to you");
    await user.clear(language);
    await user.type(language, "English{Enter}");
    expect(updateSettings).toHaveBeenLastCalledWith({ studyLanguage: "English" });
  });
});
