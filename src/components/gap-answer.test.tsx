import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GapAnswers } from "./gap-answer";

const actions = vi.hoisted(() => ({ answerGap: vi.fn() }));
vi.mock("@/lib/scoring/gap-actions", () => actions);
vi.mock("@/lib/questions/types", () => ({ skillFactText: (skill: string, level: string, detail: string) => [`${skill}: ${level}.`, detail].filter(Boolean).join(" ") }));

const gaps = [{ text: "Docker in production", skill: "Docker" }, { text: "A degree", skill: null }];

beforeEach(() => {
  actions.answerGap.mockReset().mockResolvedValue({ ok: true, data: null });
});

describe("answering what the profile doesn't mention (Xperia fork)", () => {
  it("shows the fact it will save before saving it, then marks it as answered", async () => {
    const user = userEvent.setup();
    render(<GapAnswers gaps={gaps} profileId="p1" />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Answer about Docker" }));

    // Nothing is chosen for the user.
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.answerGap).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "Own project" }));
    await user.type(screen.getByRole("textbox"), "A bot");
    expect(screen.getByText("Docker: personal. A bot")).toBeInTheDocument();
    // As in the queue: ticked for a job or a project of their own, not for a proof of concept.
    expect(screen.getByRole("checkbox", { name: "Add Docker to the profile's skills too" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Only a proof of concept" }));
    expect(screen.getByRole("checkbox", { name: "Add Docker to the profile's skills too" })).not.toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Own project" }));
    expect(screen.getByRole("textbox", { name: /^Where, and what for\?/ })).toHaveValue("A bot");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.answerGap).toHaveBeenCalledWith({ profileId: "p1", skill: "Docker", level: "personal", detail: "A bot", addSkill: true });
    expect(await screen.findByText("Answered")).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("asks once about a skill several lines name, on the first of them", async () => {
    const user = userEvent.setup();
    render(<GapAnswers gaps={[{ text: "Hands-on Kubernetes", skill: "Kubernetes" }, { text: "Kubernetes operators in production", skill: "kubernetes" }]} profileId="p1" />);
    expect(screen.getAllByRole("button", { name: "Answer about Kubernetes" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Answer about Kubernetes" }));
    await user.click(screen.getByRole("radio", { name: "In a job" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findAllByText("Answered")).toHaveLength(1);
  });

  it("never adds a skill the user says they don't have, and asks for no details", async () => {
    const user = userEvent.setup();
    render(<GapAnswers gaps={gaps} profileId={null} />);
    await user.click(screen.getByRole("button", { name: "Answer about Docker" }));
    await user.click(screen.getByRole("radio", { name: "In a job" }));
    // Which profile's skills isn't known here.
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "No" }));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.answerGap).toHaveBeenCalledWith({ profileId: null, skill: "Docker", level: "none", detail: "", addSkill: false });
  });

  it("stays open with what was written when it fails, and closes with Escape", async () => {
    actions.answerGap.mockResolvedValue({ ok: false, error: "That's 50 facts already." });
    const user = userEvent.setup();
    render(<GapAnswers gaps={gaps} profileId="p1" />);
    await user.click(screen.getByRole("button", { name: "Answer about Docker" }));
    await user.click(screen.getByRole("radio", { name: "In a job" }));
    await user.type(screen.getByRole("textbox"), "At work");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("textbox")).toHaveValue("At work");
    await user.type(screen.getByRole("textbox"), "{Escape}");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
});
