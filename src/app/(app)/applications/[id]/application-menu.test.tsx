import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { deleteApplication, setArchived } from "@/lib/application-actions";

import { toast } from "@/components/toast";
import { prepareToSend } from "@/lib/preparation/actions";

import { ApplicationMenu } from "./application-menu";

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => null }));
vi.mock("@/lib/application-actions", () => ({
  setArchived: vi.fn(async () => ({ ok: true, data: null })),
  deleteApplication: vi.fn(async () => ({ ok: true, data: null })),
}));
vi.mock("@/lib/preparation/actions", () => ({ prepareToSend: vi.fn(async () => ({ ok: true, data: { jobId: "job-1" }, toast: "Preparing it." })) }));
vi.mock("@/components/toast", () => ({ toast: vi.fn(), toastResult: (result: unknown) => result }));

describe("the application's menu (E9-5)", () => {
  it("archives or unarchives", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ApplicationMenu id="app-1" archived={false} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Archive" }));
    expect(setArchived).toHaveBeenLastCalledWith({ id: "app-1", archived: true });

    rerender(<ApplicationMenu id="app-1" archived />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Unarchive" }));
    expect(setArchived).toHaveBeenLastCalledWith({ id: "app-1", archived: false });
  });

  it("prepares it to send, or says why it can't be (Xperia fork)", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ApplicationMenu id="app-1" archived={false} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Prepare to send" }));
    expect(prepareToSend).toHaveBeenCalledWith({ id: "app-1" });
    expect(toast).toHaveBeenLastCalledWith("Preparing it.", { action: { label: "Open", onClick: expect.any(Function) } });

    vi.mocked(prepareToSend).mockResolvedValueOnce({ ok: false, error: "It was sent." });
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Prepare to send" }));
    expect(toast).toHaveBeenLastCalledWith("It was sent.");

    rerender(<ApplicationMenu id="app-1" archived />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.queryByRole("menuitem", { name: "Prepare to send" })).not.toBeInTheDocument();
  });

  it("deletes after asking, then goes back to the list", async () => {
    const user = userEvent.setup();
    render(<ApplicationMenu id="app-1" archived={false} />);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete…" }));
    await user.click(screen.getByRole("button", { name: "Delete application" }));
    expect(deleteApplication).toHaveBeenCalledWith({ id: "app-1" });
    expect(router.push).toHaveBeenCalledWith("/applications");
  });
});
