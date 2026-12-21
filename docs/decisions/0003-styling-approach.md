# ADR 0003: Styling with CSS modules over shared tokens

- Status: Accepted
- Date: 2026-12-21
- Issue: #85 (epic #74)

## Context

The site is styled three ways today, all of them plain CSS with no styling dependency:

- **Tokens** in `src/index.css`: colors, the mono font, a focus ring and a reduced-motion rule, as
  CSS custom properties on `:root`. Both pages load it.
- **The academy** in `src/academy/academy.css`: 488 lines of global class names (`.button`,
  `.unit`, `.tier`) that the pages write as strings.
- **The game** in 41 CSS module files under `src/features/`, about 5,000 lines, one beside each
  component, all reading the tokens.

beyond-the-glass, which #96 imports as the operator track, uses Tailwind and Radix. #100 puts every
track in one site shell, so the site needs one approach that the code already here and the code
coming in can both reach.

## Decision

**CSS modules over the shared tokens, with no new dependency.** A base component is a `.tsx` file
with a `.module.css` beside it; the stylesheet reads only tokens, never a raw color or size. Vite
already compiles CSS modules, and the game already writes them.

The base components live in `src/ui/` and are imported from `src/ui`. They take no `className` or
`style`, so a page cannot restyle one in place: a new look is a new variant in the component.

### The options

| Option                | Code already here                                                                                                                                            | Code coming in                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Plain CSS with tokens | Nothing to do. But the academy's global names are shared by string, and a second track's `.button` or `.card` collides with them silently.                   | Every class in an imported track is checked by hand against the global names.                                                        |
| **CSS modules**       | The game's 41 files stay as they are. The academy's pages move to the base components one at a time, and each move deletes its block of `academy.css`.       | A track keeps its own styling until #100 moves a page; a moved page imports `src/ui`. Scoped names mean nothing collides on the way. |
| Tailwind with Radix   | Two new dependencies and a build step, then 41 module files and `academy.css` rewritten as utility classes, or two systems side by side with no date to end. | beyond-the-glass keeps its markup, but its Tailwind theme still has to be redrawn on these tokens, so the import is not free either. |

Tailwind is the cheaper choice only for the incoming track, and that track is one of three bodies
of code. Radix earns its place with widgets that are hard to get right by hand (combobox, menu,
popover); none of the nine base components is one of those. The dialog is the native `<dialog>`
opened with `showModal()`, which gives the focus trap, the inert page behind it, Escape and the
return of focus without a library. If a later ticket needs a widget of the hard kind, that ticket
proposes the headless library for it under ADR 0001's rule for new runtime dependencies. That is a
smaller question than this one, because a headless library brings no styling.

### Tokens and themes

`src/index.css` stays the one token file. It gains a space scale (`--space-1` to `--space-6`), a
type scale (`--text-sm` to `--text-2xl`), radii, and three colors the components need to meet
contrast: `--border-control` for a form control's edge, and `--danger-text` and `--success-text`
for the status colors as text.

It also gains a dark theme, and **the dark theme is opt-in per page**: a page sets `data-theme` on
`<html>` to `dark`, or to `auto` to follow the operating system. A page that sets nothing looks as
it did. This is deliberate. The academy sets `color-scheme: light`, and the game has colors of its
own that are not tokens yet; turning dark on for either is part of moving that page to the base
components, not of this record.

`src/ui/tokens.test.ts` reads the token file and fails when a text color falls under 4.5:1, or a
control edge or focus ring under 3:1, on any background token in either theme.

### Accessibility rules the components hold

- WCAG 2.2 AA. Each component has a jsdom test with an axe check (`src/test/axe.ts`).
- Keyboard first: every component is reachable and usable from the keyboard, and its test drives
  it that way.
- The components ship no animation. Anything added later sits under the reduced-motion rule in
  `src/index.css`.
- Components are functions of their props (ADR 0001, convention 8). `Tabs` and `Dialog` are
  controlled: the owner holds which tab is selected and whether the dialog is open. The one effect,
  opening and closing the native dialog, is in the named hook `useModalDialog`.

## Where the components live

`src/ui/`. The layout design (`docs/design/repo-layout.md`) names no folder for them. It moves all
of `src/` to `apps/web/src/`, so they become `apps/web/src/ui/`. It also says a track imports
packages and never `apps/web`. So when a track's page first needs a base component (#100), the
folder moves to a React package beside `packages/game`, with the tokens, and that ticket makes the
move. Until then nothing outside the site imports it, and a package would be a boundary with
nothing on the other side.

## Consequences

- No dependency is added.
- The existing pages are not restyled here. Moving the academy's pages onto the base components is
  its own change, page by page, with the e2e suites as the check; `academy.css` shrinks as it goes.
- New pages (#86, #87) are built from `src/ui` and write no global CSS.
- The game's CSS modules stay. Its shared pieces move to `packages/game` in #95 with their
  stylesheets beside them.
- jsdom has no `showModal()`, so `src/test/setup.ts` stubs it. The native behavior (focus moves in,
  stays in, and returns on close) is a browser's to provide and is checked in a browser, not in
  jsdom.
