[![npm version](https://img.shields.io/npm/v/clear-virtualizer.svg)](https://www.npmjs.com/package/clear-virtualizer)
[![CI](https://github.com/AndrewBubnov/virtualize/actions/workflows/ci.yml/badge.svg)](https://github.com/AndrewBubnov/virtualize/actions/workflows/ci.yml)

# clear-virtualizer

One hook for vertical and horizontal virtualized lists and tables with dynamic row heights. Rows are measured automatically via `ResizeObserver` — no manual measuring, no fixed heights. Works for an unlimited number of rows.

> 👉 TL;DR? **[Try the live playground](https://clear-virtualize-sandbox.vercel.app/)** — no setup, click around.

This library ships an agent skill: `skills/getting-started/SKILL.md` — setup, measurement rules, `scrollToIndex`/settle semantics, `headerHeight`, SSR, and reference files by task. Point your coding agent at it before writing code against this library:

```sh
npx clear-virtualizer skill           # print SKILL.md (stamped with the package version)
npx clear-virtualizer skill install   # copy it to .claude/skills/clear-virtualizer/ (--to <dir> for other agents)
```

The package root also ships `llms.txt` — a one-page map of this README, the skill, and the type contract, for agents working inside `node_modules` (the sandbox site serves the same file at `/llms.txt`). If the skill was not picked up, the agent contract is this README plus the `lib/index.d.ts` of the installed version — they win over any report or summary, and automation claims ("this hook invalidates X") are verified there, not assumed. The fastest traps:

-   **A fixed `height` on rows** breaks auto-measurement — let rows size naturally.
-   **Wrong positioning**: rows must be absolutely positioned inside a `position: relative` spacer of `height: scrollHeight` and moved with `transform: translateY(item.start)`, not `top`/margins.
-   **Reusing one `getMeasureRef(0)` for all rows** corrupts measurements — call `getMeasureRef(index)` per row.
-   **Assuming `scrollToIndex` is synchronous**: it settles over several frames after a jump, and a user scroll during the settle cancels it.
-   **Sticky overlays**: `headerHeight` works on the vertical axis only; horizontal mode virtualizes columns via `axis: 'horizontal'` (`translateX`, spacer `width: totalSize`), but there are no sticky (left) columns and 2D grids need two hook instances.

## Install

```sh
npm i clear-virtualizer
```

## Exports

```ts
import { useVirtualizer, type Options, type ScrollAlign, type VirtualItem } from 'clear-virtualizer';
```

## Headless core

The engine behind the hook is framework-free and shipped as a subpath:

```ts
import { VirtualizerEngine } from 'clear-virtualizer/core';

const engine = new VirtualizerEngine({ count: 1000, estimateSize: () => 40 });
engine.subscribe(() => rerender());
engine.attach(scrollElement); // from a ref callback
engine.connect(); // subscribe DOM listeners + ResizeObservers
engine.setOptions({ count: 1000 }); // partial update, omitted fields keep values
```

The engine owns the measurement tree, the scroll listener, `ResizeObserver`s and
the `scrollToIndex` settle loop; the React hook is a thin adapter over it
(`useSyncExternalStore` + ref wiring). Lifecycle split for every adapter:
`attach` from a ref callback, `connect`/`disconnect` from mount effects —
`disconnect` keeps the measurement registry so a re-`connect` (React StrictMode
remounts) resumes observing the same rows. Without a scroll element the snapshot
is intentionally empty (`totalSize: 0`), matching SSR behavior.

## API

```ts
const { virtualItems, scrollHeight, scrollRef, getMeasureRef, scrollToIndex } = useVirtualizer({
	count: 100000,
	estimateSize: () => 44,
	overscan: 10,
});
```

| Option         | Type                                       | Description                                                |
| -------------- | ------------------------------------------ | ---------------------------------------------------------- |
| `count`        | `number`                                   | Total number of rows                                       |
| `estimateSize` | `((index: number) => number) \| undefined` | Approximate row height in px, used until a row is measured |
| `overscan`     | `number \| undefined`                      | Extra rows rendered above/below the viewport (default: 3)  |
| `headerHeight` | `number \| undefined`                      | Sticky header height in px, excluded from the window (default: 0, vertical axis only) |
| `axis`         | `'vertical' \| 'horizontal' \| undefined`  | Scroll direction; items are laid out along this axis (default: `'vertical'`) |

| Return value    | Type                                                         | Description                                        |
| --------------- | ------------------------------------------------------------ | -------------------------------------------------- |
| `virtualItems`  | `VirtualItem[]`                                              | Rows to render: `{ index, start, size, end }` (px) |
| `totalSize`     | `number`                                                     | Total size along the virtualization axis: height for `'vertical'`, width for `'horizontal'` |
| `scrollHeight`  | `number`                                                     | Legacy alias of `totalSize` (kept for backward compatibility) |
| `scrollOffset`  | `number`                                                     | Current scroll position along the axis, in the same physical coordinates as `item.start` (during a `scrollToIndex` settle: the target offset) |
| `viewportSize`  | `number`                                                     | Scroll container size along the axis (`clientHeight`/`clientWidth`), in px |
| `scrollRef`     | `(el: HTMLElement \| null) => void`                          | Callback ref — attach to the scroll container      |
| `getMeasureRef` | `(index: number) => (el: HTMLElement \| null) => void`       | Attach the returned ref to each row for measuring  |
| `scrollToIndex` | `(index: number, options?: { align?: ScrollAlign }) => Promise<void>` | Scroll to a row; the promise resolves when the jump settles, is cancelled by a user scroll, is superseded by a newer jump, or times out (out-of-range indexes resolve immediately) |

Do not set a fixed `height` on rows — let them size naturally so `getMeasureRef` measures the real height. Position rows with `transform: translateY(...)`. On the horizontal axis mirror everything: no fixed `width` on columns, `transform: translateX(...)`, spacer `width: totalSize`.

## List example

```tsx
import { CSSProperties, ReactNode } from 'react';
import { useVirtualizer } from 'clear-virtualizer';

export type VirtualizeListProps = {
	count: number;
	renderItem: (index: number) => ReactNode;
	height: CSSProperties['height'];
	estimateSize?: (index: number) => number;
	className?: string;
	overscan?: number;
	width?: CSSProperties['width'];
	style?: CSSProperties;
};

export const VirtualizedList = ({
	count,
	renderItem,
	height,
	className,
	style,
	overscan,
	estimateSize,
	width = 'auto',
}: VirtualizeListProps) => {
	const { virtualItems, scrollHeight, scrollRef, getMeasureRef } = useVirtualizer({
		count,
		estimateSize,
		overscan,
	});

	return (
		<div
			ref={scrollRef}
			style={{ height, width, overflow: 'auto', lineHeight: 1.5, ...style }}
			className={className}
		>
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
	);
};
```

## Table example (with @tanstack/react-table and expandable rows)

Column widths must be set on both header and body cells (`header.getSize()` / `cell.column.getSize()` with `flexShrink: 0`) so columns stay aligned. The header is `position: sticky`. Expanding a row changes its height — it gets re-measured automatically.

```tsx
import { useState } from 'react';
import {
	useReactTable,
	getCoreRowModel,
	getExpandedRowModel,
	flexRender,
	createColumnHelper,
} from '@tanstack/react-table';
import { useVirtualizer } from 'clear-virtualizer';

type User = { id: number; name: string; email: string; role: string };

const data: User[] = Array.from({ length: 100_000 }, (_, i) => ({
	id: i + 1,
	name: `User ${i + 1}`,
	email: `user${i + 1}@example.com`,
	role: ['Admin', 'Editor', 'Viewer'][i % 3],
}));

const columnHelper = createColumnHelper<User>();

const columns = [
	columnHelper.display({
		id: 'expand',
		size: 40,
		cell: ({ row }) => <button onClick={() => row.toggleExpanded()}>{row.getIsExpanded() ? '▼' : '▶'}</button>,
	}),
	columnHelper.accessor('id', { header: 'ID', size: 60 }),
	columnHelper.accessor('name', { header: 'Name', size: 150 }),
	columnHelper.accessor('email', { header: 'Email', size: 200 }),
	columnHelper.accessor('role', { header: 'Role', size: 100 }),
];

export const VirtualTable = () => {
	const [expanded, setExpanded] = useState<Record<string, boolean>>({});
	const table = useReactTable({
		data,
		columns,
		state: { expanded },
		onExpandedChange: old => setExpanded(old as Record<string, boolean>),
		getExpandedRowModel: getExpandedRowModel(),
		getCoreRowModel: getCoreRowModel(),
	});
	const rows = table.getRowModel().rows;
	const { virtualItems, scrollHeight, scrollRef, getMeasureRef } = useVirtualizer({
		count: rows.length,
		estimateSize: () => 44,
		overscan: 10,
	});

	return (
		<div ref={scrollRef} style={{ height: 550, overflow: 'auto' }}>
			<div style={{ position: 'relative', height: scrollHeight }}>
				{table.getHeaderGroups().map(headerGroup => (
					<div
						key={headerGroup.id}
						style={{ position: 'sticky', top: 0, zIndex: 1, display: 'flex', background: '#f5f5f5' }}
					>
						{headerGroup.headers.map(header => (
							<div
								key={header.id}
								style={{ width: header.getSize(), padding: '8px 12px', flexShrink: 0 }}
							>
								{flexRender(header.column.columnDef.header, header.getContext())}
							</div>
						))}
					</div>
				))}
				{virtualItems.map(virtualRow => {
					const row = rows[virtualRow.index];
					return (
						<div
							key={row.id}
							ref={getMeasureRef(virtualRow.index)}
							style={{
								position: 'absolute',
								top: 0,
								left: 0,
								width: '100%',
								transform: `translateY(${virtualRow.start}px)`,
							}}
						>
							<div style={{ display: 'flex' }}>
								{row.getVisibleCells().map(cell => (
									<div
										key={cell.id}
										style={{ width: cell.column.getSize(), padding: '8px 12px', flexShrink: 0 }}
									>
										{flexRender(cell.column.columnDef.cell, cell.getContext())}
									</div>
								))}
							</div>
							{row.getIsExpanded() && (
								<div style={{ padding: '8px 16px' }}>Details for {row.original.name}</div>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
};
```

## Horizontal axis

Pass `axis: 'horizontal'` and the same hook virtualizes columns: sizes are measured from element widths (`inlineSize`), scrolling reads and writes `scrollLeft`, and the viewport is `clientWidth`. No fixed `width` on columns — let them size naturally.

```tsx
const { virtualItems, totalSize, scrollRef, getMeasureRef, scrollToIndex } = useVirtualizer({
	count: columns.length,
	estimateSize: () => 120,
	axis: 'horizontal',
});

return (
<div ref={scrollRef} style={{ overflowX: 'auto' }}>
	<div style={{ position: 'relative', width: totalSize }}>
		{virtualItems.map(item => (
			<div
				key={item.index}
				ref={getMeasureRef(item.index)}
				style={{
					position: 'absolute',
					top: 0,
					left: 0,
					height: '100%',
					transform: `translateX(${item.start}px)`,
				}}
			>
				{renderColumn(item.index)}
			</div>
		))}
	</div>
</div>
);
```

`headerHeight` applies to the vertical axis only (there is no left sticky column support). For a 2D grid, use two hook instances — one per axis — and render the cross product of their `virtualItems`.

Treat the axis as fixed per mount: switching `axis` at runtime works, but resets all measurements (sizes measured on the other axis are meaningless) and re-attaches every row ref so the new axis gets measured afresh.

## scrollToIndex

```ts
scrollToIndex(34567); // align defaults to 'start'
scrollToIndex(34567, { align: 'center' });
scrollToIndex(34567, { align: 'end' });
```

| `align`  | Positions the row...                 |
| -------- | ------------------------------------ |
| `start`  | At the top of the viewport (default) |
| `center` | In the middle of the viewport        |
| `end`    | At the bottom of the viewport        |

If the row is far away and its neighbors were never measured, the hook first jumps to the estimated position, measures the rows around the target, and corrects the position. A manual scroll during that correction cancels it and hands control back to the user. An index outside `[0, count)` is a silent no-op (no error, no clamping) — clamp it yourself if you need clamping semantics.

`scrollToIndex` returns a promise that resolves when the jump finishes settling, is cancelled by a user scroll, is superseded by a newer `scrollToIndex` call, or hits the settle timeout — it never rejects and never hangs, so `await scrollToIndex(i)` is a safe way to run code (focus, expand, measure) once the target row is actually in place. Out-of-range indexes resolve immediately.

The returned `scrollOffset` and `viewportSize` track the scroll position every frame, so end-of-list detection for infinite loading needs no extra scroll listener: `totalSize - scrollOffset - viewportSize` is the remaining distance along the axis.

## estimateSize

`estimateSize` is only a starting guess until real measurements arrive. The closer it is to reality, the less rows visually shift on fast scroll through unmeasured regions: underestimated rows overlap until measured, overestimated ones leave temporary gaps. Pass a value near your average row height.

## Dynamic data (growing counts, filtering, reordering)

`count` may change at any time — appending rows, streaming, filtering — the hook handles it:

-   **Measured heights survive count changes.** When `count` grows or shrinks, real measurements are kept and re-applied by index; `estimateSize` is called only for indices that did not exist before. Appending rows at the end is therefore seamless.
-   **Measurements are bound to the index, not to the item.** If you filter or reorder the underlying data, index `i` now holds a different item and inherits the previous item's measured height for one or two frames, until `ResizeObserver` re-measures it. This self-corrects with no overlapping rows in the settled state, but expect a brief visual shift right after a filter or sort change.
-   **Row keys.** The examples use `key={item.index}`, which is right for static data. If your data mutates (filtering, sorting, prepending), prefer a stable key from the item itself (`item.id`) — React then reuses the row's DOM node instead of remounting it on every change.

## SSR

Server-side rendering is supported: on the server the hook renders an empty container (`virtualItems: []`, `scrollHeight: 0`) without touching browser APIs. Rows appear after hydration once the scroll container is attached and `ResizeObserver` reports real heights.

## Limitations

-   `headerHeight` works on the vertical axis only — no sticky (left) columns; for 2D grids combine two hook instances (one per axis).
-   Right-to-left containers are supported on the vertical axis (`scrollTop` is direction-independent). On the horizontal axis they are not: `scrollLeft` may be negative in some browsers (Chrome), while the hook assumes non-negative scroll offsets.
-   The internal offset tree keeps two `float64` per row — leaf sizes plus the Fenwick index (~16 MB per million rows).

## License

MIT
