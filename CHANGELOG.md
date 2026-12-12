# Changelog

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.2.0] — unreleased

### Added

- `scrollOffset` and `viewportSize` in the return value — current scroll position and scroll-container size along the virtualization axis (physical px, updated every frame). Together with `totalSize` they give the remaining distance to the end (`totalSize - scrollOffset - viewportSize`) for infinite-loading triggers, without attaching an own scroll listener.
- `scrollToIndex` now returns `Promise<void>`: it resolves when the jump settles, is cancelled by a user scroll, is superseded by a newer jump, or hits the settle timeout; out-of-range indexes resolve immediately. Awaiting it replaces fixed-timeout guessing when code must run once the target row is in place (focus, expand).
- Agent-facing docs: `llms.txt` at the package root is now split into package-relative and repository-absolute sections, and the sandbox site serves the same file at `/llms.txt`.
- CI workflow (`.github/workflows/ci.yml`): lint, unit tests, library build (with a committed-`lib` drift check), sandbox build, and the Playwright e2e smoke on every push and pull request.

### Fixed

- Count changes are now linear instead of `O(count · log count)`: the tree stores leaf sizes, so measured heights carry over by copy and `estimateSize` runs only for newly appearing indices (previously it ran for every index and leaves were re-derived via prefix sums — ~160 ms at 1M rows per count change). Internal state is now two `float64` per row (~16 MB per million rows).
- Browsers without `entry.borderBoxSize` (Safari < 15.4) now measure rows via `contentRect` instead of silently keeping estimates forever; entries carrying neither field are still ignored without throwing.
- Peer dependencies corrected to `react`/`react-dom` `^18.0.0 || ^19.0.0`: the hook uses `useSyncExternalStore` (React 18+), so the previously declared `>=16.8.0` range never actually worked on React 16/17.

## [1.1.0] — 2026-12-07

### Added

- Headless core: the engine behind the hook is now framework-free and exported as a subpath — `import { VirtualizerEngine } from 'clear-virtualizer/core'`. The engine owns the measurement tree, scroll/`ResizeObserver` listeners, the rAF loops and the `scrollToIndex` settle logic; the React hook is a thin `useSyncExternalStore` adapter over it. `setOptions` is a partial update (omitted fields keep their values). Intended for adapters in other frameworks and direct (vanilla/web components) use. The root entry's public API is unchanged.

## [1.0.0] — 2026-12-05

First stable release. The public contract — `useVirtualizer` options and return values — is frozen: breaking changes now require a 2.0.0. The agent contract remains the package `README.md` plus `lib/index.d.ts` of the installed version.

### Added

- Horizontal virtualization via the new `axis: 'vertical' | 'horizontal'` option (default `vertical`): columns are measured by natural width (`inlineSize`), positioned with `transform: translateX(...)`, the spacer takes `width: totalSize`, and `scrollToIndex` writes to `scrollLeft`. Switching `axis` at runtime resets measurements and re-attaches every row ref so the new axis is measured afresh.
- `totalSize` in the return value — the total size along the virtualization axis (height for `vertical`, width for `horizontal`).
- Dev-only `console.warn` when `headerHeight` is set while `axis: 'horizontal'` (sticky overlays are vertical-only and the option is ignored there).
- Agent skill: `skills/getting-started/SKILL.md` — setup, measurement rules, `scrollToIndex`/settle semantics, pitfalls, reference files by task. Printable and installable with `npx clear-virtualizer skill [install [--to <dir>]]`.
- `llms.txt` and `CHANGELOG.md` shipped in the package.
- Sandbox: routed demos (vertical list / horizontal columns / table) served by `npm run dev`.

### Fixed

- No longer throws inside the item `ResizeObserver` callback on browsers without `entry.borderBoxSize` (Safari < 15.4); a missing box size is ignored instead of crashing the observer.

### Documented

- Dynamic `count` semantics: measured heights persist across count changes (kept by index; `estimateSize` runs for new indices only).
- Measurements are bound to the index, not the item: after filtering/reordering expect one or two frames of stale heights; stable item keys are preferred for mutating data.
- `scrollToIndex` with an index outside `[0, count)` is a silent no-op.
- Right-to-left containers are not supported (non-negative scroll offsets are assumed).

## [0.2.0] — 2026-12-04

### Added

- `llms.txt`, agent skill (`skills/getting-started/SKILL.md`) and the `clear-virtualizer` CLI (`npx clear-virtualizer skill [install]`) for coding agents.

### Fixed

- The package no longer depends on itself (`clear-virtualizer` was listed in `dependencies`), which pulled a stale published copy into installs.
- The sandbox (`npm run dev` in the repository) now runs against the current library source instead of a stale published copy.

## [0.1.0 – 0.1.8] — 2026-09-21 → 2026-12-04

Initial development releases of the React hook:

- Virtualized lists and tables with dynamic row heights measured automatically via `ResizeObserver`; no fixed heights, no manual measuring.
- Fenwick-tree offset index (O(log n) prefix sums and lookups), `float64` per row.
- `scrollToIndex(index, { align })` with jump-then-settle correction and user-scroll cancellation.
- `headerHeight` option for sticky headers; container resize handling; `overscan`.
- SSR support: empty deterministic output on the server, no browser API access.
- Unbounded row count with internal scaling above 15,000,000 px of logical height.
- Integration and SSR test suites, e2e scripts, live sandbox.
