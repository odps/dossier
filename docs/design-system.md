# Design system

Dossier's interface is calm and editorial: warm paper, ink, a serif for what a screen is about and a sans for everything you act on, with one vivid accent kept for what matters most. This page is the reference for its tokens, type, components and layout rules. The tokens live in `src/app/globals.css` (`@theme`), so each one is also a Tailwind utility (`--color-muted` → `text-muted`).

The printed documents (resume and cover letter themes in `src/components/documents`, `src/lib/themes.ts` and the print pages) have their own typography and are not part of this system.

## Principles

1. **One thing first.** Every screen has one primary action, in ink (or the accent for New application); everything else is secondary or a text button.
2. **Quiet surfaces, clear hierarchy.** Layers of warm neutrals and hairline borders instead of boxes and colour; colour is for status and the accent.
3. **Phone first.** Every screen works at 360px without sideways scrolling, with targets of 44px and the main actions within a thumb's reach.
4. **Motion that explains.** Short, eased transitions for arriving, opening and pressing, all of them gone under `prefers-reduced-motion`.
5. **Accessible by default.** WCAG 2.2 AA contrast in both schemes, a visible focus ring on everything, landmarks, and focus that goes where you expect.

## Colour

Every colour is a `light-dark()` pair, following the system's scheme unless the theme switch chose one (`data-theme` on `<html>`).

| Role | Tokens | Use |
| --- | --- | --- |
| Shell | `paper`, `sidebar` | Behind the screen's panel; the sidebar |
| Panel | `surface` | The panel each screen sits in |
| Raised | `card`, `input` | Cards, menus, fields |
| Behind documents | `canvas` | Document previews |
| Text | `ink`, `document`, `muted`, `faint` | Body, postings, secondary (4.5:1 everywhere), decorative only |
| Primary | `primary`, `primary-hover`, `on-primary` | Primary buttons: near-black, near-white in the dark scheme |
| Accent | `accent`, `accent-hover`, `on-accent`, `accent-text`, `accent-soft`, `accent-line` | Cobalt: New application, the current section, links, focus rings, switches, selection |
| Lines | `line`, `line-card`, `line-field`, `line-input`, `line-control`, `line-strong` | Dividers to field borders (3:1) |
| Feedback | `danger*`, `error*`, `warning*`, `success`, `flash`, `change*` | States |
| Status | `status-*` | Application statuses: dots, bars, lanes |

The accent is used sparingly: if two accented things compete on a screen, one of them should be ink.

## Type

Geist (UI) and Newsreader (titles) are bundled in `src/fonts`, as static faces at 400–700 (see its README for why not variable fonts). Caveat is only for the dashboard's daily note.

| Token | Size | Use |
| --- | --- | --- |
| `text-display` | 36 → 64px, fluid | The dashboard's greeting (serif) |
| `text-title` | 28 → 42px, fluid | Page titles (serif) |
| `text-section` | 20 → 24px, fluid | Section titles (serif) |
| `text-lead` | 15px | A page's introduction |
| `text-field` | 14.5px | Field text, settings rows |
| `text-sm` | 14px | Body |
| `text-control` | 13.5px | Chips, compact rows |
| `text-meta` | 13px | Secondary lines |
| `text-label` | 12.5px | Field labels, hints |
| `text-eyebrow` | 11.5px, tracked, semibold | Small uppercase labels above a group |

Fluid sizes use `clamp()` between a phone's 390px and a desktop's 1440px. Headings are balanced (`text-wrap: balance`); figures use `tabular-nums`.

## Space, radius and depth

- **Gutter**: `px-page` / `mx-page`, 16px on a phone growing to 40px (`--gutter`). Screens use it instead of a fixed `px-10`.
- **Rhythm**: 4px steps; 12–20px between related items, 28–40px between sections.
- **Radii**: `rounded-control` 9px, `rounded-card` 14px, `rounded-panel` 16px, `rounded-dialog` 20px, `rounded-sheet` 24px.
- **Depth**: hairline borders first; `shadow-card` (cards), `shadow-card-hover` (a card under the pointer), `shadow-menu` (menus, dialogs), `shadow-bar` (the tab bar), `shadow-accent` (the accent button).

## Layout

| Width | Shell |
| --- | --- |
| < 1024px (`max-lg`) | Full-bleed panel, a sticky compact page bar at the top, the tab bar at the bottom (`mobile-nav.tsx`): Home, Applications, New application, Positions and More, a sheet with every other section, Jump to, the theme and Sign out |
| ≥ 1024px (`lg`) | The collapsible sidebar, the screen inset in its panel |

- `--chrome-bottom` is what the shell takes at the bottom (the tab bar and the home indicator on a phone, 9px on a desktop); `h-panel` and `pb-chrome` use it.
- Safe-area insets (`--safe-top`, `--safe-bottom`) keep the installed app clear of the notch and the home indicator.
- Components that live in columns of different widths use container queries (`@container`, `@min-[…]:`), not the window's breakpoints.
- An application's page under 780px (`@container/page`) is one column that scrolls: the page bar with the title and the tabs (a strip that scrolls sideways, the current tab kept in view), the fit as a row that opens in place ("How you fit", "Your interview", "The offer"), then the tab's content. With the tab bar there (the `dock` variant, defined in `globals.css`), the status, the next step and ⋯ are docked above the tab bar (`--dock-height`), and the composer is a round AI button over the document that opens it above the dock.
- Document previews (`document-preview.tsx`) scale the page to the column with container units and shrink the canvas's margins with it; in a column under 640px, Actual size shows the page at full size to read closely, scrolling sideways inside the canvas. Only the framing is the app's: the page itself is the printed document's.
- Charts that need room have a narrow form, by container query: the dashboard's funnel is a Sankey diagram from 600px and a list of stages with bars below.
- Tables turn into cards in containers under 760px (`table-cards` in `globals.css`: the first cell on top, the row's menu in the corner, the other cells named by their `data-label`; `table-cards-sortable` keeps the column heads as a strip of sort buttons, `table-cards-plain` has no menu). The board scrolls sideways a lane at a time (scroll snap).
- Strips that would wrap into several rows on a phone (status tabs, filter chips, page bar actions, underline tabs) keep to one row and scroll sideways.
- Nothing may overflow sideways at 360px: long words break, tables and strips scroll inside themselves.

## Components

- **Button** (`ui/button.tsx`): `primary` (ink), `accent` (cobalt, for the one big action), `secondary`, `text`, `danger*`; sizes `lg` 40px, `md` 34px, `sm` 30px, all 44px tall to the touch on a phone. Every button gives a little under the finger (`pressable`).
- **Fields** (`ui/field.tsx` and friends): label above, hint below, error in `error` with `role="alert"`; borders at 3:1; the focus ring in the accent.
- **Cards** (`ui/card.tsx`): `bg-card`, a hairline, `shadow-card`.
- **Tabs** (`ui/tabs.tsx`): underline, segmented and pills; underline tabs scroll sideways on a phone instead of wrapping.
- **Dialogs**: Radix; centred on wider screens, and bottom sheets on a phone (the `sheet` class), with a grabber, room for the home indicator and focus returned to what opened them.
- **Toasts** (`toast.tsx`): one at a time, above the tab bar on a phone.
- **Menus** (`ui/dropdown-menu.tsx`): Radix, growing from where they open (`animate-menu-in`), 44px items to the touch.
- **Empty states** (`empty-state.tsx`): an icon in an accent tile, what will be here, how it gets filled, and the one action that starts it.
- **Skeletons** (`screen-skeleton.tsx`): the screen's shape with a slow shimmer, shown after a short pause.
- **Jump to** (`jump/jump-to.tsx`): Ctrl K or ⌘K, or More → Jump to on a phone.

## Motion

| Token | Use |
| --- | --- |
| `animate-page-in` | A screen arriving (`(app)/template.tsx`) |
| `animate-rise-in` + `stagger` | A list's items, one after another (capped at 12) |
| `animate-sheet-up` | Sheets |
| `animate-fade-in` | Overlays |
| `animate-menu-in` | Menus |
| `bar-raise` | The phone's page bar gains a hairline and shadow as the page scrolls under it (scroll-driven) |
| `animate-shimmer` | Skeletons |
| `pressable` | Press feedback |

Durations stay between 150 and 420ms with an ease-out curve (`--ease-out`). Use `motion-safe:` for anything that moves; `globals.css` also stops every animation and transition under `prefers-reduced-motion`. Changing the scheme cross-fades with the View Transitions API where the browser has it.

## Accessibility checklist

- Text 4.5:1, large text and UI parts 3:1, in both schemes (checked for every token above).
- Focus visible on every control; dialogs trap focus and return it.
- Targets at least 44 × 44px on touch screens (`pointer: coarse`).
- Landmarks: the sidebar (`aside`), `nav` for Main and Sections, `main#main` with a skip link.
- Never colour alone: statuses have names, counts have words for screen readers.
