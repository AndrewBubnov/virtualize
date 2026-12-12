import { FenwickTree } from '../fenwickTree';
import {
	classifySettleScroll,
	computeTargetScrollOffset,
	getFenwickTree,
	getScale,
	getViewportRange,
	resizeFenwickTree,
} from '../utils';
import {
	DEFAULT_OVERSCAN,
	SCROLL_CONVERGED_THRESHOLD,
	SETTLE_MAX_FRAMES,
	SETTLE_QUIET_FRAMES,
	SETTLE_WINDOW,
} from '../constants';

export type VirtualItem = {
	index: number;
	start: number;
	size: number;
	end: number;
};

export type ScrollAlign = 'start' | 'center' | 'end';

export type EngineOptions = {
	count: number;
	estimateSize?: (index: number) => number;
	overscan?: number;
	/** Height in px of a sticky header overlaying the top of the scroll container. Excluded from the visible window. Vertical axis only. */
	headerHeight?: number;
	/** Scroll direction. Items are laid out along this axis: 'vertical' positions rows with translateY, 'horizontal' columns with translateX. Default 'vertical'. */
	axis?: 'vertical' | 'horizontal';
};

export type VirtualizerSnapshot = {
	virtualItems: VirtualItem[];
	scrollHeight: number;
	totalSize: number;
	/** Current scroll position along the axis, in the same physical
	 * (scaled) coordinates as `VirtualItem.start`. During a
	 * `scrollToIndex` settle this is the target offset being settled to. */
	scrollOffset: number;
	/** Scroll container size along the axis (`clientHeight` or
	 * `clientWidth`), in physical px. */
	viewportSize: number;
};

type PendingTarget = {
	index: number;
	align: ScrollAlign;
};

// Axis-dependent accessors. The rest of the engine is direction-agnostic.
const scrollOffsetOf = (el: HTMLElement, horizontal: boolean) => (horizontal ? el.scrollLeft : el.scrollTop);
const writeScrollOffset = (el: HTMLElement, value: number, horizontal: boolean) => {
	if (horizontal) el.scrollLeft = value;
	else el.scrollTop = value;
};
const containerSizeOf = (el: HTMLElement, horizontal: boolean) => (horizontal ? el.clientWidth : el.clientHeight);

/**
 * Framework-free virtualization engine: owns the measurement tree, the DOM
 * listeners (scroll, ResizeObserver), the rAF loops (scroll coalescing and the
 * scrollToIndex settle loop) and an immutable snapshot that adapters publish
 * through their reactivity primitive of choice (React's useSyncExternalStore,
 * Vue/Svelte/Solid subscriptions, or direct reads in vanilla code).
 *
 * The engine never imports a framework and never detects its environment by
 * itself: `ResizeObserver` and `requestAnimationFrame` are read from the global
 * scope lazily, so headless environments (SSR, tests) work by simply not
 * providing them or by stubbing them.
 *
 * Lifecycle split, mirrored by every adapter:
 * - `attach(el)` — record the scroll element (called from a ref callback);
 * - `connect()` — subscribe DOM listeners and observe known items;
 * - `disconnect()` — unsubscribe everything, keep the measurement registry so
 *   a re-`connect()` (e.g. React StrictMode remounts, which re-run effects but
 *   do not re-fire ref callbacks) resumes observing the same rows.
 */
export class VirtualizerEngine {
	private count: number;
	private estimateSize?: (index: number) => number;
	private overscan: number;
	private headerOffset: number;
	private horizontal: boolean;
	private tree: FenwickTree;

	private scrollOffset = 0;
	private forcedRange: { start: number; end: number } | null = null;
	private pendingTarget: PendingTarget | null = null;
	private settleResolve: (() => void) | null = null;

	private element: HTMLElement | null = null;
	private scrollRaf: number | null = null;
	private tickRaf: number | null = null;
	private settleFrames = 0;
	private quietFrames = 0;
	private treeVersion = 0;
	private versionAtJump = 0;

	private itemObservers = new Map<number, { observer: ResizeObserver; element: HTMLElement }>();
	private containerObserver: ResizeObserver | null = null;
	private headerWarned = false;

	private listeners = new Set<() => void>();
	private version = 0;
	private builtVersion = -1;
	private snapshot: VirtualizerSnapshot = { virtualItems: [], scrollHeight: 0, totalSize: 0, scrollOffset: 0, viewportSize: 0 };

	constructor(options: EngineOptions) {
		this.count = options.count;
		this.estimateSize = options.estimateSize;
		this.overscan = options.overscan ?? DEFAULT_OVERSCAN;
		this.horizontal = (options.axis ?? 'vertical') === 'horizontal';
		this.headerOffset = this.horizontal ? 0 : Math.max(options.headerHeight ?? 0, 0);
		this.tree = getFenwickTree(this.count, this.estimateSize);
	}

	/** React-style subscription. `getSnapshot` rebuilds lazily, so listeners can
	 * re-render through any store-compatible primitive. */
	subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	getSnapshot = (): VirtualizerSnapshot => {
		if (this.builtVersion !== this.version) {
			this.snapshot = this.computeSnapshot(this.scrollOffset);
			this.builtVersion = this.version;
		}
		return this.snapshot;
	};

	/** Bump the snapshot version without notifying: used when options change
	 * during a render pass — the in-flight render already reads fresh state via
	 * getSnapshot, and notifying listeners mid-render would be a setState-during-
	 * render violation for adapters. */
	private invalidate() {
		this.version += 1;
	}

	private notify() {
		this.version += 1;
		for (const listener of Array.from(this.listeners)) listener();
	}

	/** Update options between renders. Partial: omitted fields keep their
	 * current value, so direct core users can call `setOptions({ count })`
	 * without repeating the rest. Count growth keeps real measurements for
	 * the overlapping range: rebuilding from estimates alone leaves rows
	 * mispositioned (overlapping) because ResizeObserver does not refire for
	 * elements whose size did not change. An axis switch discards everything:
	 * sizes measured on the old axis (heights vs widths) are meaningless on the
	 * new one — the adapter must also drop cached element refs so items are
	 * re-attached and measured afresh. */
	setOptions(next: Partial<EngineOptions>) {
		const count = next.count ?? this.count;
		const estimateSize = next.estimateSize ?? this.estimateSize;
		const overscan = next.overscan ?? this.overscan;
		const headerHeight = next.headerHeight ?? (this.horizontal ? 0 : this.headerOffset);
		const axis = next.axis ?? (this.horizontal ? 'horizontal' : 'vertical');
		const horizontal = axis === 'horizontal';
		const headerOffset = horizontal ? 0 : Math.max(headerHeight, 0);

		if (process.env.NODE_ENV !== 'production' && horizontal && headerHeight !== 0 && !this.headerWarned) {
			this.headerWarned = true;
			console.warn(
				'[clear-virtualizer] headerHeight is ignored when axis is "horizontal" (sticky overlays are vertical-only).'
			);
		}

		// No-op updates must not invalidate the snapshot: adapters re-read it
		// through useSyncExternalStore, and a fresh snapshot object on every render
		// would force a re-render every render. estimateSize is deliberately not
		// compared (its identity may change every render; like before the
		// extraction it only matters when the tree is rebuilt).
		if (
			count === this.count &&
			overscan === this.overscan &&
			headerOffset === this.headerOffset &&
			horizontal === this.horizontal
		)
			return;

		if (this.horizontal !== horizontal) {
			this.tree = getFenwickTree(count, estimateSize);
			this.itemObservers.forEach(entry => entry.observer.disconnect());
			this.itemObservers.clear();
		} else if (this.count !== count) {
			// Leaf sizes are stored in the tree, so the overlapping range
			// carries over by copy; estimateSize fills only new indices.
			// (Re-deriving leaves via prefix sums made this O(n log n) and
			// re-estimated every row on each count change.)
			this.tree = resizeFenwickTree(this.tree, count, estimateSize);
		}

		this.count = count;
		this.estimateSize = estimateSize;
		this.overscan = overscan;
		this.headerOffset = headerOffset;
		this.horizontal = horizontal;
		this.invalidate();
	}

	/** Record the scroll container (from a ref callback). Reads the current
	 * scroll offset so a re-attach resumes from where the browser is. */
	attach(element: HTMLElement | null) {
		this.element = element;
		this.scrollOffset = element ? scrollOffsetOf(element, this.horizontal) : 0;
		this.invalidate();
	}

	/** Subscribe to the DOM: the container's scroll event, its size changes, and
	 * re-observation of every registered item (a fresh connect gets new
	 * ResizeObservers — sizes may have changed while disconnected). */
	connect() {
		const el = this.element;

		if (el) {
			el.addEventListener('scroll', this.handleScroll, { passive: true });
			if (typeof ResizeObserver !== 'undefined') {
				const observer = new ResizeObserver(() => this.notify());
				observer.observe(el);
				this.containerObserver = observer;
			}
		}

		for (const [index, { element }] of Array.from(this.itemObservers)) {
			const existing = this.itemObservers.get(index);
			if (existing) {
				existing.observer.disconnect();
				this.itemObservers.delete(index);
			}
			this.freshObserve(index, element);
		}

		// A settle interrupted by disconnect() (e.g. a StrictMode remount)
		// resumes here instead of stalling with no tick scheduled.
		if (this.pendingTarget) this.scheduleTick();
	}

	/** Unsubscribe from the DOM. Registered items stay in the registry so a
	 * later connect() re-observes them. */
	disconnect() {
		if (this.scrollRaf !== null) cancelAnimationFrame(this.scrollRaf);
		if (this.tickRaf !== null) cancelAnimationFrame(this.tickRaf);
		this.scrollRaf = null;
		this.tickRaf = null;
		// Unblock anyone awaiting an in-flight jump: disconnect cancels it.
		this.resolveSettle();
		const el = this.element;
		el?.removeEventListener('scroll', this.handleScroll);
		this.containerObserver?.disconnect();
		this.containerObserver = null;
		this.itemObservers.forEach(entry => entry.observer.disconnect());
	}

	/** Start observing an item element. Called by adapters from their element
	 * ref callbacks; `releaseItem` is the counterpart for unmounts. Re-registering
	 * the same element is a no-op (the existing observer keeps watching it). */
	measureItem(index: number, element: HTMLElement) {
		if (typeof ResizeObserver === 'undefined') return;

		const existing = this.itemObservers.get(index);
		if (existing && existing.element === element) return;
		if (existing) {
			existing.observer.disconnect();
			this.itemObservers.delete(index);
		}

		this.freshObserve(index, element);
	}

	/** Create a fresh ResizeObserver for an item. Used both for new
	 * registrations and for re-connecting: a disconnect() that lands between
	 * observe() and the observer's first delivery cancels that callback, so a
	 * re-connect must re-observe (with a new observer) rather than trust the
	 * previous one. */
	private freshObserve(index: number, element: HTMLElement) {
		if (typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(([entry]) => {
			// borderBoxSize is missing on older Safari (< 15.4): fall back to
			// contentRect instead of never measuring those rows (contentRect
			// excludes padding/border, so it can slightly understate a padded
			// row there — still far closer than the raw estimate).
			const box = entry?.borderBoxSize?.[0];
			// Vertical items are measured by block size (height), horizontal ones by inline size (width).
			const measuredSize = this.horizontal
				? (box?.inlineSize ?? entry?.contentRect?.width)
				: (box?.blockSize ?? entry?.contentRect?.height);
			if (measuredSize == null || !this.tree) return;

			const tree = this.tree;
			const { scale } = getScale(tree.total());
			const logicalSize = measuredSize / scale;

			const prevSize = tree.prefixSum(index + 1) - tree.prefixSum(index);
			if (Math.abs(prevSize - logicalSize) < 0.5) return;

			tree.update(index, logicalSize - prevSize);
			this.treeVersion += 1;
			this.notify();
		});

		observer.observe(element);
		this.itemObservers.set(index, { observer, element });
	}

	releaseItem(index: number) {
		const entry = this.itemObservers.get(index);
		if (entry) {
			entry.observer.disconnect();
			this.itemObservers.delete(index);
		}
	}

	/** Imperative scroll to an item. Out-of-range indexes are a silent no-op.
	 * The returned promise resolves when the jump settles — including when a
	 * user scroll cancels it, a newer jump supersedes it, the settle times
	 * out, or the engine disconnects mid-jump — so awaiting it never hangs.
	 * Out-of-range indexes and jumps with no scroll element attached resolve
	 * immediately. */
	scrollToIndex(index: number, options?: { align?: ScrollAlign }): Promise<void> {
		if (index < 0 || index >= this.count) return Promise.resolve();
		if (!this.element) return Promise.resolve();
		return this.jumpToIndex(index, options?.align ?? 'start');
	}

	private resolveSettle() {
		const resolve = this.settleResolve;
		this.settleResolve = null;
		resolve?.();
	}

	private jumpToIndex(index: number, align: ScrollAlign): Promise<void> {
		if (this.scrollRaf !== null) {
			cancelAnimationFrame(this.scrollRaf);
			this.scrollRaf = null;
		}
		if (this.tickRaf !== null) {
			cancelAnimationFrame(this.tickRaf);
			this.tickRaf = null;
		}
		this.settleFrames = 0;
		this.quietFrames = 0;
		// A newer jump supersedes the previous one: unblock its awaiter.
		this.resolveSettle();
		const settled = new Promise<void>(resolve => {
			this.settleResolve = resolve;
		});
		this.pendingTarget = { index, align };
		this.versionAtJump = this.treeVersion;
		const rangeStart = Math.max(index - SETTLE_WINDOW, 0);
		const rangeEnd = Math.min(index + SETTLE_WINDOW + 1, this.count);
		this.forcedRange = { start: rangeStart, end: rangeEnd };
		this.notify();
		this.scheduleTick();
		return settled;
	}

	private releaseSettle(scrollOffset: number) {
		if (this.tickRaf !== null) {
			cancelAnimationFrame(this.tickRaf);
			this.tickRaf = null;
		}
		this.pendingTarget = null;
		this.forcedRange = null;
		this.scrollOffset = scrollOffset;
		this.notify();
		this.resolveSettle();
	}

	private scheduleTick() {
		if (this.tickRaf !== null) return;
		this.tickRaf = requestAnimationFrame(() => {
			this.tickRaf = null;
			const el = this.element;
			const tree = this.tree;
			const pending = this.pendingTarget;
			if (!el || !tree || !pending) {
				this.resolveSettle();
				return;
			}

			this.settleFrames += 1;
			if (this.settleFrames > SETTLE_MAX_FRAMES) {
				this.releaseSettle(scrollOffsetOf(el, this.horizontal));
				return;
			}

			const { scale } = getScale(tree.total());
			const { targetScrollOffset } = computeTargetScrollOffset(
				tree,
				pending.index,
				pending.align,
				containerSizeOf(el, this.horizontal),
				scale,
				this.count,
				this.headerOffset
			);
			const currentOffset = scrollOffsetOf(el, this.horizontal);
			const kind = classifySettleScroll(
				currentOffset,
				targetScrollOffset,
				this.treeVersion,
				this.versionAtJump
			);
			if (kind === 'user') {
				this.releaseSettle(currentOffset);
				return;
			}
			if (kind === 'stale-tree') {
				this.versionAtJump = this.treeVersion;
				this.quietFrames = 0;
				this.notify();
				this.scheduleTick();
				return;
			}
			if (this.treeVersion !== this.versionAtJump) {
				this.versionAtJump = this.treeVersion;
				this.quietFrames = 0;
			} else {
				this.quietFrames += 1;
			}
			if (this.quietFrames < SETTLE_QUIET_FRAMES) {
				this.scheduleTick();
				return;
			}
			const { startIndex, endIndex } = getViewportRange(
				tree,
				(currentOffset + this.headerOffset) / scale,
				Math.max(containerSizeOf(el, this.horizontal) - this.headerOffset, 0),
				scale,
				this.overscan,
				this.count
			);
			const targetIndex = Math.max(0, Math.min(pending.index, this.count - 1));
			if (targetIndex < startIndex || targetIndex > endIndex) {
				this.releaseSettle(currentOffset);
				return;
			}
			this.releaseSettle(currentOffset);
		});
	}

	private handleScroll = () => {
		if (this.scrollRaf !== null) cancelAnimationFrame(this.scrollRaf);

		this.scrollRaf = requestAnimationFrame(() => {
			this.scrollRaf = null;
			const el = this.element;
			const tree = this.tree;
			if (!el || !tree) return;
			const pending = this.pendingTarget;
			const currentOffset = scrollOffsetOf(el, this.horizontal);
			if (pending !== null) {
				const { scale } = getScale(tree.total());
				const { targetScrollOffset } = computeTargetScrollOffset(
					tree,
					pending.index,
					pending.align,
					containerSizeOf(el, this.horizontal),
					scale,
					this.count,
					this.headerOffset
				);
				const kind = classifySettleScroll(
					currentOffset,
					targetScrollOffset,
					this.treeVersion,
					this.versionAtJump
				);
				if (kind === 'user') {
					this.releaseSettle(currentOffset);
					return;
				}
				if (kind === 'stale-tree') this.versionAtJump = this.treeVersion;
			}
			this.scrollOffset = currentOffset;
			this.notify();
		});
	};

	private computeSnapshot(physicalScrollOffset: number): VirtualizerSnapshot {
		const el = this.element;
		const tree = this.tree;
		const count = this.count;
		if (!el || count === 0 || !tree) return { virtualItems: [], scrollHeight: 0, totalSize: 0, scrollOffset: 0, viewportSize: 0 };

		const containerSize = containerSizeOf(el, this.horizontal);
		const logicalTotal = tree.total();
		const { scale, physicalTotal } = getScale(logicalTotal);
		// Items hidden behind the sticky overlay are not visible: the window
		// starts past it. Item positions stay canvas-absolute either way.
		const visibleSize = Math.max(containerSize - this.headerOffset, 0);

		const pendingTarget = this.pendingTarget;
		let logicalScrollOffset: number;
		let effectiveScrollOffset: number;

		if (pendingTarget !== null) {
			const { targetScrollOffset, logicalScrollOffset: targetLogicalOffset } = computeTargetScrollOffset(
				tree,
				pendingTarget.index,
				pendingTarget.align,
				containerSize,
				scale,
				count,
				this.headerOffset
			);
			logicalScrollOffset = targetLogicalOffset;
			effectiveScrollOffset = targetScrollOffset;

			if (Math.abs(scrollOffsetOf(el, this.horizontal) - targetScrollOffset) > SCROLL_CONVERGED_THRESHOLD) {
				writeScrollOffset(el, targetScrollOffset, this.horizontal);
			}
		} else {
			logicalScrollOffset = (physicalScrollOffset + this.headerOffset) / scale;
			effectiveScrollOffset = physicalScrollOffset;
		}

		let startIndex: number;
		let endIndex: number;

		if (this.forcedRange) {
			startIndex = this.forcedRange.start;
			endIndex = this.forcedRange.end;
		} else {
			const { startIndex: viewportStartIndex, endIndex: viewportEndIndex } = getViewportRange(
				tree,
				logicalScrollOffset,
				pendingTarget !== null ? containerSize : visibleSize,
				scale,
				this.overscan,
				count
			);
			startIndex = viewportStartIndex;
			endIndex = viewportEndIndex;
		}

		const startOffsetLogical = tree.prefixSum(startIndex);
		const startOffsetPhysical =
			(pendingTarget !== null ? logicalScrollOffset * scale : physicalScrollOffset + this.headerOffset) +
			(startOffsetLogical - logicalScrollOffset) * scale;

		const virtualItems: VirtualItem[] = [];
		let offset = startOffsetPhysical;
		for (let i = startIndex; i < endIndex; i++) {
			const size = (tree.prefixSum(i + 1) - tree.prefixSum(i)) * scale;
			virtualItems.push({ index: i, start: offset, size, end: offset + size });
			offset += size;
		}

		return { virtualItems, scrollHeight: physicalTotal, totalSize: physicalTotal, scrollOffset: effectiveScrollOffset, viewportSize: containerSize };
	}
}
