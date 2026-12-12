---
name: clear-virtualizer
description: Setup and usage of clear-virtualizer, a React hook for virtualized lists and tables with dynamic row heights measured automatically via ResizeObserver. Read this before writing code against the library: install, API, measurement rules, scrollToIndex settle semantics, headerHeight, SSR, and pitfalls.
metadata:
	type: library
	library: 'clear-virtualizer'
	framework: react
	sources:
		- https://github.com/AndrewBubnov/virtualize/blob/master/README.md
		- https://github.com/AndrewBubnov/virtualize/blob/master/src/hooks/useVirtualizer.ts
		- https://github.com/AndrewBubnov/virtualize/blob/master/src/utils.ts
---

# clear-virtualizer — getting started (agent skill)

Package version: {{VERSION}}

One hook, `useVirtualizer`, for vertical and horizontal virtualized lists and tables with dynamic row heights. Rows are measured automatically via `ResizeObserver` — no manual measuring, no fixed heights. Works for an unlimited number of rows.

## Install

```sh
npm i clear-virtualizer
```

React 18 or 19 (`^18.0.0 || ^19.0.0`) is the only peer dependency — the hook uses `useSyncExternalStore`, unavailable before React 18. ESM and CJS builds ship in `lib/`.

## API

```ts
import { useVirtualizer, type Options, type ScrollAlign, type VirtualItem } from 'clear-virtualizer';

const { virtualItems, totalSize, scrollRef, getMeasureRef, scrollToIndex } = useVirtualizer({
	count: 100000,
	estimateSize: () => 44,
	overscan: 10, // default 3
	headerHeight: 0, // sticky header height excluded from the visible window, default 0, vertical axis only
	axis: 'vertical', // or 'horizontal' — items are laid out along this axis
});
```

- `virtualItems: VirtualItem[]` — rows/columns to render: `{ index, start, size, end }` in px.
- `totalSize: number` — total size along the axis (height for vertical, width for horizontal); put it on the inner spacer `div` (`height` or `width`). `scrollHeight` is a legacy alias of `totalSize`.
- `scrollRef(el)` — callback ref for the scroll container (`overflow: auto`).
- `getMeasureRef(index)` — returns a callback ref; attach it to each rendered row for measuring.
- `scrollOffset` / `viewportSize` — current scroll position and container size along the axis (physical px, updated per frame). `totalSize - scrollOffset - viewportSize` is the remaining distance to the end — enough for infinite-loading triggers without an own scroll listener.
- `scrollToIndex(index, { align })` — `align` is `'start'` (default), `'center'`, or `'end'`. Returns a promise resolving when the jump settles, is cancelled by a user scroll, is superseded by a newer jump, or times out; out-of-range indexes resolve immediately.

## Required DOM structure

```tsx
<div ref={scrollRef} style={{ height: 550, overflow: 'auto' }}>
	<div style={{ position: 'relative', height: scrollHeight }}>
		{virtualItems.map(item => (
			<div
				key={item.index}
				ref={getMeasureRef(item.index)}
				style={{
					position: 'absolute',
					top: 0,
					left: 0,
					width: '100%',
					transform: `translateY(${item.start}px)`,
				}}
			>
				{renderItem(item.index)}
			</div>
		))}
	</div>
</div>
```

## Rules that must not be broken

1. **Never set a fixed `height` on rows.** Measuring relies on natural sizing; a fixed height defeats the whole point.
2. **Position rows with `transform: translateY(item.start)`,** inside a `position: relative` spacer of `height: scrollHeight`. Do not use `top` with `absolute` + margins.
3. **Call `getMeasureRef(index)` per row index** (it returns a stable callback per index). Attaching one ref to every row corrupts measurements.
4. **Pass a realistic `estimateSize`** (average row height). It is only a starting guess until real measurements arrive; underestimates overlap, overestimates leave temporary gaps.
5. **`scrollToIndex` is not synchronous.** For far-away targets the hook jumps to the estimated position, measures rows around the target, and corrects over the following frames. A user scroll during that settle cancels it and hands control back. Do not assert on `scrollTop` in the same tick — `await` the returned promise instead. An index outside `[0, count)` is a silent no-op.
6. **Axis symmetry.** `axis: 'horizontal'` virtualizes columns: sizes are measured from element widths (`inlineSize`), scrolling uses `scrollLeft`, the spacer takes `width: totalSize`, and columns are positioned with `transform: translateX(item.start)`. Never set a fixed `width` on columns. `headerHeight` applies to the vertical axis only — there are no sticky (left) columns; for a 2D grid use two hook instances (one per axis) and render the cross product. Treat the axis as fixed per mount: switching it at runtime resets all measurements (heights are not widths) and re-attaches every row ref; a dev-only `console.warn` fires if `headerHeight` is set on the horizontal axis.
7. **`headerHeight` shifts the visible window** below a `position: sticky` header; item `start` values stay absolute relative to the content top either way.

## Dynamic data (growing counts, filtering, reordering)

`count` may change at any time — appending rows, streaming, filtering:

- Measured heights survive count changes: they are kept and re-applied by index, and `estimateSize` is called only for indices that did not exist before. Appending at the end is seamless.
- Measurements are bound to the **index, not the item**. After a filter or reorder, an index inherits the previous item's height for one or two frames until `ResizeObserver` re-measures; it self-corrects. Prefer stable item keys (`item.id`) over `key={item.index}` when data mutates.

## SSR

On the server the hook renders an empty container (`virtualItems: []`, `scrollHeight: 0`) without touching browser APIs. Rows appear after hydration once the scroll container is attached and `ResizeObserver` reports real heights. Initial HTML is deterministic and hydration-safe.

## Limitations

- `headerHeight` is vertical-only; no sticky (left) columns; 2D grids need two hook instances (one per axis).
- Right-to-left containers work on the vertical axis (`scrollTop` is direction-independent) but not the horizontal one: the hook assumes non-negative `scrollLeft`, which Chrome violates in RTL.
- The internal offset tree keeps two `float64` per row — leaf sizes plus the Fenwick index (~16 MB per million rows).
- Totals above 15,000,000 px are scaled down internally; positions stay consistent, but the mapping scroll position ↔ row is approximate in that regime.
- React-only adapter. A framework-free engine ships as `clear-virtualizer/core` (`VirtualizerEngine`: measurement tree, scroll/ResizeObserver listeners, settle loop) — adapters for other frameworks do not exist yet; do not promise them.

## Scope boundaries

- **Virtualize scrollable content.** If the list fits the viewport without scrolling (~100 rows or fewer), map it plainly — virtualization adds moving parts without payback.
- **The value is dynamic measurement.** Rows with a genuinely fixed height are fine to virtualize, but if you never have variable content, any virtualizer (or plain paging) is simpler.
- **One hook instance per axis.** There is no built-in 2D mode: for a grid virtualizing both directions, use two instances (one per axis) and render the cross product of their `virtualItems`.
- **The hook owns its scroll container.** Attach `scrollRef` to the actual scrolling element; do not forward scroll events from a different element.
- **RTL on the horizontal axis is not supported** (non-negative `scrollLeft` assumed); vertical lists in RTL containers work as-is. For RTL columns, mirror the columns yourself or flip the container with a wrapper.

## Reference files by task

| Task                                        | Source of truth                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Full API reference, list + table examples    | `README.md` in the installed package                                                                 |
| Exact types and options (the contract)       | `lib/index.d.ts` of the **installed** version — it wins over any report or summary                   |
| Testing code against the hook (mock `ResizeObserver`, mock rAF, drive scroll, SSR) | `skills/getting-started/references/testing.md` in the installed package |
| Behavior details (settle loop, scale, SSR)   | `src/hooks/useVirtualizer.ts` and `src/utils.ts` in the repository                                   |
| Copy-paste list and table components         | `README.md` sections "List example", "Horizontal axis" and "Table example"                           |
| What changed between releases                | `CHANGELOG.md` in the installed package                                                              |

If the skill was not picked up, the agent contract is the package `README.md` plus the `lib/index.d.ts` of the installed version — they win over any report or summary, and automation claims ("this hook invalidates X") are verified there, not assumed.
