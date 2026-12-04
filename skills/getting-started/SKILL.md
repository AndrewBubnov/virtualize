---
name: clear-virtualizer
description: Setup and usage of clear-virtualizer, a React hook for virtualized lists and tables with dynamic row heights measured automatically via ResizeObserver. Read this before writing code against the library: install, API, measurement rules, scrollToIndex settle semantics, headerHeight, SSR, and pitfalls.
---

# clear-virtualizer — getting started (agent skill)

Package version: {{VERSION}}

One hook, `useVirtualizer`, for vertical virtualized lists and tables with dynamic row heights. Rows are measured automatically via `ResizeObserver` — no manual measuring, no fixed heights. Works for an unlimited number of rows.

## Install

```sh
npm i clear-virtualizer
```

React >= 16.8 is the only peer dependency. ESM and CJS builds ship in `lib/`.

## API

```ts
import { useVirtualizer, type Options, type ScrollAlign, type VirtualItem } from 'clear-virtualizer';

const { virtualItems, scrollHeight, scrollRef, getMeasureRef, scrollToIndex } = useVirtualizer({
	count: 100000,
	estimateSize: () => 44,
	overscan: 10, // default 3
	headerHeight: 0, // sticky header height excluded from the visible window, default 0
});
```

- `virtualItems: VirtualItem[]` — rows to render: `{ index, start, size, end }` in px.
- `scrollHeight: number` — total scrollable height in px; put it on the inner spacer `div` height.
- `scrollRef(el)` — callback ref for the scroll container (`overflow: auto`).
- `getMeasureRef(index)` — returns a callback ref; attach it to each rendered row for measuring.
- `scrollToIndex(index, { align })` — `align` is `'start'` (default), `'center'`, or `'end'`.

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
5. **`scrollToIndex` is not synchronous.** For far-away targets the hook jumps to the estimated position, measures rows around the target, and corrects over the following frames. A user scroll during that settle cancels it and hands control back. Do not assert on `scrollTop` in the same tick. An index outside `[0, count)` is a silent no-op.
6. **Vertical scrolling only.** No horizontal virtualization, no sticky columns; style wide tables with per-column widths and `flexShrink: 0` so the header and body stay aligned.
7. **`headerHeight` shifts the visible window** below a `position: sticky` header; item `start` values stay absolute relative to the content top either way.

## Dynamic data (growing counts, filtering, reordering)

`count` may change at any time — appending rows, streaming, filtering:

- Measured heights survive count changes: they are kept and re-applied by index, and `estimateSize` is called only for indices that did not exist before. Appending at the end is seamless.
- Measurements are bound to the **index, not the item**. After a filter or reorder, an index inherits the previous item's height for one or two frames until `ResizeObserver` re-measures; it self-corrects. Prefer stable item keys (`item.id`) over `key={item.index}` when data mutates.

## SSR

On the server the hook renders an empty container (`virtualItems: []`, `scrollHeight: 0`) without touching browser APIs. Rows appear after hydration once the scroll container is attached and `ResizeObserver` reports real heights. Initial HTML is deterministic and hydration-safe.

## Limitations

- Vertical scrolling only.
- The internal offset tree keeps one `float64` per row (~8 MB per million rows).
- Totals above 15,000,000 px are scaled down internally; positions stay consistent, but the mapping scroll position ↔ row is approximate in that regime.

## Reference files by task

| Task                                        | Source of truth                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Full API reference, list + table examples    | `README.md` in the installed package                                                                 |
| Exact types and options (the contract)       | `lib/index.d.ts` of the **installed** version — it wins over any report or summary                   |
| Behavior details (settle loop, scale, SSR)   | `src/hooks/useVirtualizer.ts` and `src/utils.ts` in the repository                                   |
| Copy-paste list and table components         | `README.md` sections "List example" and "Table example"                                              |

If the skill was not picked up, the agent contract is the package `README.md` plus the `lib/index.d.ts` of the installed version — they win over any report or summary, and automation claims ("this hook invalidates X") are verified there, not assumed.
