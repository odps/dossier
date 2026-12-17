import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import { MobileNav } from "./mobile-nav";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a">) => <a href={href} {...props} />,
}));
vi.mock("@/lib/auth/actions", () => ({ signOut: vi.fn() }));
// The theme switch in More asks for the system's scheme.
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));

const nav = (props: Partial<ComponentProps<typeof MobileNav>> = {}) =>
  render(<MobileNav userName="Jane Doe" version="1.0.0" desktop={false} {...props} />);

describe("MobileNav", () => {
  it("has the main sections, New application in the middle, and More", () => {
    pathname = "/";
    nav();
    const bar = screen.getByRole("navigation", { name: "Sections" });
    expect(within(bar).getAllByRole("link").map((link) => link.textContent)).toEqual(["Home", "Applications", "New application", "Positions"]);
    expect(within(bar).getByRole("link", { name: "New application" })).toHaveAttribute("href", "/new?fresh=1");
    expect(within(bar).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(within(bar).getByRole("button", { name: "More" })).toBeInTheDocument();
  });

  it("marks an application's screen as Applications, and New application while starting one", () => {
    pathname = "/applications/abc";
    const { unmount } = nav();
    expect(screen.getByRole("link", { name: "Applications" })).toHaveAttribute("aria-current", "page");
    unmount();
    pathname = "/new";
    nav();
    expect(screen.getByRole("link", { name: "New application" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Applications" })).not.toHaveAttribute("aria-current");
  });

  it("opens More with every other section, their badges, the theme and signing out", async () => {
    pathname = "/settings";
    nav({ counts: { "/inbox": 2, "/queue": 3 } });
    const more = screen.getByRole("button", { name: /^More/ });
    // The bar says something is waiting under More, and the page is one of its sections.
    expect(more).toHaveAccessibleName("More, 5 waiting");
    expect(more).toHaveAttribute("aria-current", "page");

    await userEvent.click(more);
    const sheet = screen.getByRole("dialog", { name: "More" });
    const links = within(sheet).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/queue", "/inbox", "/contacts", "/tools/form-filler", "/startups", "/agent", "/profile", "/resume", "/usage", "/settings"]);
    expect(within(sheet).getByRole("link", { name: /^Inbox/ })).toHaveTextContent(/2\s*waiting/);
    expect(within(sheet).getByRole("link", { name: /^Ready to validate/ })).toHaveTextContent(/3\s*waiting/);
    expect(within(sheet).getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    expect(within(sheet).getByRole("button", { name: /Jump to/ })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole("link", { name: "Contacts" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has nothing to sign out of in the desktop app", async () => {
    pathname = "/";
    nav({ desktop: true });
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    expect(screen.getByText(/On this computer/)).toBeInTheDocument();
  });
});
