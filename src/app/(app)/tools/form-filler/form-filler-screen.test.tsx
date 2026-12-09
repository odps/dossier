import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NO_SAVED_ANSWERS } from "@/lib/form-filler/saved";

import { FormFillerScreen } from "./form-filler-screen";

// (Xperia fork) Form filler: the bookmarklet's link and the saved answers.

const actions = vi.hoisted(() => ({ renewBookmarklet: vi.fn(), saveFormAnswers: vi.fn() }));
vi.mock("./actions", () => actions);
vi.mock("next/link", () => ({ default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} /> }));

beforeEach(() => {
  actions.saveFormAnswers.mockResolvedValue({ ok: true, data: null, toast: "Saved your answers." });
  actions.renewBookmarklet.mockResolvedValue({ ok: true, data: "new-key" });
});

describe("FormFillerScreen", () => {
  it("offers the bookmarklet as a javascript: link for this Dossier, with the install's key", () => {
    render(<FormFillerScreen bookmarkletKey="key-1" saved={NO_SAVED_ANSWERS} />);
    const link = screen.getByText("Fill with Dossier").closest("a")!;
    const href = link.getAttribute("href")!;
    expect(href.startsWith("javascript:")).toBe(true);
    expect(decodeURIComponent(href)).toContain(`{"origin":"${location.origin}","key":"key-1"}`);
  });

  it("saves the answers, and makes a new bookmarklet after asking", async () => {
    render(<FormFillerScreen bookmarkletKey="key-1" saved={NO_SAVED_ANSWERS} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Gender" }), "Decline to self-identify");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Will you need visa sponsorship?" }), "no");
    await userEvent.click(screen.getByRole("button", { name: "Save answers" }));
    expect(actions.saveFormAnswers).toHaveBeenCalledWith({ ...NO_SAVED_ANSWERS, gender: "Decline to self-identify", sponsorship: "no" });

    await userEvent.click(screen.getByRole("button", { name: "Make a new bookmarklet" }));
    await userEvent.click(screen.getByRole("button", { name: "Make a new one" }));
    await waitFor(() => expect(decodeURIComponent(screen.getByText("Fill with Dossier").closest("a")!.getAttribute("href")!)).toContain(`"key":"new-key"`));
  });
});
