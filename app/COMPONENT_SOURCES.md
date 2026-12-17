# Component Sources

Real copy-paste component source fetched 2026-12-13 via `curl` from the public
registry/docs URLs below. Every file also carries a header comment citing its
exact source URL. **Nothing here was reconstructed** — all files are verbatim
copies of the published source, with import-path adaptations only (listed per
file). No packages were installed by this task; dependency status was checked
against the existing `package.json` / `node_modules`.

## 1. coss ui — `src/components/coss/`

Registry JSON pattern `https://coss.com/ui/r/<name>.json`; source taken from
`files[0].content` in each JSON. All requests returned **HTTP 200** (no 404s).

| File | Source URL | Status | Verbatim? | Registry-declared deps | Adaptations |
|---|---|---|---|---|---|
| `command.tsx` (269 lines) | https://coss.com/ui/r/command.json | 200 | Yes | `@base-ui/react`; registryDep `@coss/autocomplete` | `@/registry/default/lib/utils` → `../../lib/utils`; `@/registry/default/ui/autocomplete` → `./autocomplete` |
| `kbd.tsx` (37) | https://coss.com/ui/r/kbd.json | 200 | Yes | none | utils path only |
| `button.tsx` (102) | https://coss.com/ui/r/button.json | 200 | Yes | `@base-ui/react`; registryDep `@coss/spinner`; cssVars: `--destructive-foreground` (light `var(--color-red-700)`, dark `var(--color-red-400)`) | utils + `./spinner` paths |
| `spinner.tsx` (23) | https://coss.com/ui/r/spinner.json | 200 | Yes | none declared (code imports `lucide-react`) | utils path only |
| `input.tsx` (74) | https://coss.com/ui/r/input.json | 200 | Yes | `@base-ui/react` | utils path only |
| `avatar.tsx` (124) | https://coss.com/ui/r/avatar.json | 200 | Yes | `@base-ui/react` | utils path only |
| `autocomplete.tsx` (309) | https://coss.com/ui/r/autocomplete.json | 200 | Yes | `@base-ui/react`; registryDeps `@coss/input`, `@coss/scroll-area` | utils + `./input`, `./scroll-area` paths |
| `scroll-area.tsx` (84) | https://coss.com/ui/r/scroll-area.json | 200 | Yes | `@base-ui/react` | utils path only |

`autocomplete.tsx` and `scroll-area.tsx` were not in the original request list;
they were fetched because `command.tsx` imports autocomplete (its declared
registryDependency), which in turn imports input + scroll-area. Without them
`command.tsx` cannot compile.

Exports include: `CommandDialog`, `CommandDialogTrigger/Backdrop/Viewport/Popup`,
`Command`, `CommandInput`, `CommandList`, `CommandEmpty`, `CommandPanel`,
`CommandGroup`, `CommandItem`, `CommandSeparator`; `Button` + `buttonVariants`;
`Avatar`, `AvatarImage`, `AvatarFallback`, `AvatarGroup`, `AvatarGroupCount`;
`Input`; `Kbd` (+ group); `Spinner`.

### coss dependencies actually imported by the code

- `@base-ui/react` (dialog, autocomplete, input, avatar, scroll-area, merge-props, use-render) — **installed** (1.9.0)
- `lucide-react` (SearchIcon, Loader2Icon, ChevronsUpDownIcon, XIcon) — **installed** (1.91.0, in package.json)
- `class-variance-authority` (button) — **installed** (0.7.1, in package.json)
- `react` — installed. `"use client"` directives kept verbatim (harmless in Vite).

### coss CSS tokens the classes need (define in Tailwind v4 `@theme`)

shadcn-style semantic tokens: `background`, `foreground`, `popover`,
`popover-foreground`, `primary`, `primary-foreground`, `secondary`,
`secondary-foreground`, `muted`, `muted-foreground`, `accent`,
`accent-foreground`, `destructive`, `destructive-foreground` (see cssVars
above), `border`, `input`, `ring`. Used as e.g. `bg-popover`,
`text-muted-foreground/72`, `bg-input/32`, `ring-ring/24`, `border-input`.
Only animation used: `animate-spin` (built into Tailwind).

## 2. AlignUI — `src/components/alignui/`

Docs pages **do** expose the full component source in their Installation code
blocks (labelled `// AlignUI <Name> v0.0.0`), so these are verbatim copies
extracted line-by-line from the syntax-highlighted `<pre>` blocks — **not**
reconstructions. All pages returned **HTTP 200**.

| File | Source URL | Status | Verbatim? | Adaptations |
|---|---|---|---|---|
| `label.tsx` (78 lines) | https://www.alignui.com/docs/v1.2/ui/label | 200 | Yes | `@/utils/cn` → `../../lib/utils` |
| `input.tsx` (322) | https://www.alignui.com/docs/v1.2/ui/input | 200 | Yes | `@/utils/{tv,polymorphic,recursive-clone-children}` → `../../lib/alignui/...` (this file does not import cn) |
| `textarea.tsx` (199) | https://www.alignui.com/docs/v1.2/ui/textarea | 200 | Yes | `@/utils/cn` → `../../lib/utils` |
| `select.tsx` (448) | https://www.alignui.com/docs/v1.2/ui/select | 200 | Yes | `@/utils/cn` → `../../lib/utils`; `@/utils/{tv,polymorphic}` → `../../lib/alignui/...` |

Compound exports as documented: `Label.Root/Asterisk/Sub`;
`Input.Root/Wrapper/Icon/Affix` (+ `inputVariants`); `Textarea.Root` +
`CharCounter`; `Select.Root/Trigger/Value/Content/Item/...` (+ `selectVariants`).
(Import as namespace: `import * as Label from './components/alignui/label'`.)

Docs install lines seen on the pages: label → `npm install @radix-ui/react-label`;
select → `npm install @radix-ui/react-select @radix-ui/react-scroll-area @radix-ui/react-slot`.

### AlignUI support utils — `src/lib/alignui/` + `src/lib/utils.ts`

`input.tsx`/`select.tsx` import AlignUI's own utils, so those were fetched
verbatim from their docs pages too (all HTTP 200):

| File | Source URL | Notes |
|---|---|---|
| `src/lib/utils.ts` (46 lines) | https://www.alignui.com/docs/v1.2/utils/cn | The `cn()` util (clsx + tailwind-merge via `extendTailwindMerge`). AlignUI's version was used instead of a plain `twMerge(clsx(...))` because `tv.ts` imports `twMergeConfig` from it, and its extended font-size class group stops tailwind-merge dropping AlignUI typography classes (`text-label-sm` etc.) as conflicts. Also serves the coss components. |
| `src/lib/alignui/tv.ts` (13) | https://www.alignui.com/docs/v1.2/utils/tv | `createTV({ twMergeConfig })` from `tailwind-variants`; `@/utils/cn` → `../utils`. |
| `src/lib/alignui/polymorphic.ts` (42) | https://www.alignui.com/docs/v1.2/utils/polymorphic | Types only. One adaptation beyond paths: added `import type * as React from 'react'` — the docs snippet uses the `React` namespace without importing it. |
| `src/lib/alignui/recursive-clone-children.tsx` (55) | https://www.alignui.com/docs/v1.2/utils/recursive-clone-children | Verbatim, no path changes needed. |

### AlignUI dependencies actually imported by the code

- `@radix-ui/react-label` — **installed** (2.1.20)
- `@radix-ui/react-slot` — **installed** (1.5.3, in package.json)
- `@remixicon/react` (select icons) — **installed** (4.9.0)
- `tailwind-variants` (tv util) — **installed** (4.1.0, in package.json)
- `clsx`, `tailwind-merge` (cn) — **installed** (2.1.1 / 3.7.3)
- ⚠️ `@radix-ui/react-select` — **NOT installed** (needed by `alignui/select.tsx`)
- ⚠️ `@radix-ui/react-scroll-area` — **NOT installed** (needed by `alignui/select.tsx`)

### AlignUI token classes used (define CSS variables / `@theme` entries)

Colour tokens (as `text-*`, `bg-*`, `ring-*`, `divide-*`, `stroke-*` utilities):

- `text-strong-950`, `text-sub-600`, `text-soft-400`, `text-disabled-300`
  (e.g. `text-text-strong-950`, `text-text-sub-600`, `stroke-text-soft-400`)
- `bg-white-0`, `bg-weak-50`, `bg-soft-200` (e.g. `bg-bg-white-0`, `bg-bg-weak-50`)
- `stroke-soft-200`, `stroke-strong-950` (e.g. `ring-stroke-soft-200`,
  `ring-stroke-strong-950`, `divide-stroke-soft-200`)
- `primary-base` (`text-primary-base`, label asterisk)
- `error-base` (`ring-error-base`, `text-error-base`)

Typography classes (font-size/line-height/weight bundles in AlignUI's theme):
`text-label-sm`, `text-paragraph-sm`, `text-subheading-2xs`.

Shadows: `shadow-regular-xs`, `shadow-regular-md`, `shadow-button-error-focus`,
`shadow-button-important-focus` (plus built-in `shadow-none`).

Animations: `animate-in` / `animate-out` in select — provided by
`tw-animate-css` (already in node_modules; needs `@import "tw-animate-css"` in CSS).

## Failures / gaps

- None of the requested fetches failed: 6/6 coss registry JSONs, 4/4 AlignUI
  component docs pages, and 4/4 AlignUI util docs pages returned HTTP 200.
- Only missing packages: `@radix-ui/react-select` and
  `@radix-ui/react-scroll-area` (not installed, per instructions).
- CSS variables/theme tokens for both libraries still need defining in the
  app's Tailwind v4 stylesheet (listed above); components will render unstyled
  for those utilities until then.
- The app was not built, per instructions.
