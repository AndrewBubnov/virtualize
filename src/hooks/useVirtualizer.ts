import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FenwickTree } from '../fenwickTree';
import { useLatest } from './useLatest';
import { classifySettleScroll, computeTargetScrollOffset, getFenwickTree, getScale, getViewportRange } from '../utils';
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

export type Options = {
	count: number;
	estimateSize?: (index: number) => number;
	overscan?: number;
	/** Height in px of a sticky header overlaying the top of the scroll container. Excluded from the visible window. Vertical axis only. */
	headerHeight?: number;
	/** Scroll direction. Items are laid out along this axis: 'vertical' positions rows with translateY, 'horizontal' columns with translateX. Default 'vertical'. */
	axis?: 'vertical' | 'horizontal';
};

export type ScrollAlign = 'start' | 'center' | 'end';

type PendingTarget = {
	index: number;
	align: ScrollAlign;
};

// Axis-dependent accessors. The rest of the hook is direction-agnostic.
const scrollOffsetOf = (el: HTMLElement, horizontal: boolean) => (horizontal ? el.scrollLeft : el.scrollTop);
const writeScrollOffset = (el: HTMLElement, value: number, horizontal: boolean) => {
	if (horizontal) el.scrollLeft = value;
	else el.scrollTop = value;
};
const containerSizeOf = (el: HTMLElement, horizontal: boolean) => (horizontal ? el.clientWidth : el.clientHeight);

export function useVirtualizer({
	count,
	estimateSize,
	overscan = DEFAULT_OVERSCAN,
	headerHeight = 0,
	axis = 'vertical',
}: Options) {
	const horizontal = axis === 'horizontal';
	// A sticky overlay only exists on the vertical axis; there is no left sticky column support.
	const headerOffset = horizontal ? 0 : Math.max(headerHeight, 0);
	const headerWarnedRef = useRef(false);

	if (process.env.NODE_ENV !== 'production' && horizontal && headerHeight !== 0 && !headerWarnedRef.current) {
		headerWarnedRef.current = true;
		console.warn(
			'[clear-virtualizer] headerHeight is ignored when axis is "horizontal" (sticky overlays are vertical-only).'
		);
	}
	const [scrollOffset, setScrollOffset] = useState<{ value: number }>({ value: 0 });
	const [forcedRange, setForcedRange] = useState<{ start: number; end: number } | null>(null);
	const scrollElementRef = useRef<HTMLElement | null>(null);
	const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
	const rafRef = useRef<number | null>(null);
	const observersRef = useRef<Map<number, { observer: ResizeObserver; element: HTMLElement }>>(new Map());
	const containerObserverRef = useRef<ResizeObserver | null>(null);
	const prevCountRef = useRef(count);
	const prevAxisRef = useRef(axis);
	const fenwickRef = useRef<FenwickTree | null>(null);
	const refCacheRef = useRef<Map<number, (el: HTMLElement | null) => void>>(new Map());
	const countRef = useLatest(count);
	const overscanRef = useLatest(overscan);
	const pendingTargetRef = useRef<PendingTarget | null>(null);
	const tickRafRef = useRef<number | null>(null);
	const settleFramesRef = useRef(0);
	const quietFramesRef = useRef(0);
	const treeVersionRef = useRef(0);
	const versionAtJumpRef = useRef(0);

	if (fenwickRef.current === null || !fenwickRef.current.total())
		fenwickRef.current = getFenwickTree(count, estimateSize);

	if (prevAxisRef.current !== axis) {
		// Sizes measured on the old axis (heights vs widths) are meaningless on the
		// new one: start over. Clearing the ref cache changes the ref identities, so
		// React re-attaches every row ref and the new axis gets measured afresh.
		fenwickRef.current = getFenwickTree(count, estimateSize);
		prevCountRef.current = count;
		refCacheRef.current.clear();
		observersRef.current.forEach(entry => entry.observer.disconnect());
		observersRef.current.clear();
		prevAxisRef.current = axis;
	}

	if (prevCountRef.current !== count) {
		const prevTree = fenwickRef.current;
		const prevCount = prevCountRef.current;
		const nextTree = getFenwickTree(count, estimateSize);
		// Keep real measurements for the overlapping range: rebuilding from
		// estimates alone leaves rows mispositioned (overlapping) because
		// ResizeObserver does not refire for elements whose size did not change.
		if (prevTree && prevCount > 0) {
			const keep = Math.min(prevCount, count);
			for (let i = 0; i < keep; i++) {
				const delta =
					prevTree.prefixSum(i + 1) - prevTree.prefixSum(i) - (nextTree.prefixSum(i + 1) - nextTree.prefixSum(i));
				if (delta !== 0) nextTree.update(i, delta);
			}
		}
		fenwickRef.current = nextTree;
		prevCountRef.current = count;
	}

	const computeItems = useCallback(
		(physicalScrollOffset: number) => {
			const el = scrollElementRef.current;
			const tree = fenwickRef.current;
			if (!el || count === 0 || !tree) return { virtualItems: [], scrollHeight: 0, totalSize: 0 };

			const containerSize = containerSizeOf(el, horizontal);
			const logicalTotal = tree.total();
			const { scale, physicalTotal } = getScale(logicalTotal);
			// Items hidden behind the sticky overlay are not visible: the window
			// starts past it. Item positions stay canvas-absolute either way.
			const visibleSize = Math.max(containerSize - headerOffset, 0);

			const pendingTarget = pendingTargetRef.current;
			let logicalScrollOffset: number;

			if (pendingTarget !== null) {
				const { targetScrollOffset, logicalScrollOffset: targetLogicalOffset } = computeTargetScrollOffset(
					tree,
					pendingTarget.index,
					pendingTarget.align,
					containerSize,
					scale,
					count,
					headerOffset
				);
				logicalScrollOffset = targetLogicalOffset;

				if (Math.abs(scrollOffsetOf(el, horizontal) - targetScrollOffset) > SCROLL_CONVERGED_THRESHOLD) {
					writeScrollOffset(el, targetScrollOffset, horizontal);
				}
			} else {
				logicalScrollOffset = (physicalScrollOffset + headerOffset) / scale;
			}

			let startIndex: number;
			let endIndex: number;

			if (forcedRange) {
				startIndex = forcedRange.start;
				endIndex = forcedRange.end;
			} else {
				const { startIndex: viewportStartIndex, endIndex: viewportEndIndex } = getViewportRange(
					tree,
					logicalScrollOffset,
					pendingTarget !== null ? containerSize : visibleSize,
					scale,
					overscan,
					count
				);
				startIndex = viewportStartIndex;
				endIndex = viewportEndIndex;
			}

			const startOffsetLogical = tree.prefixSum(startIndex);
			const startOffsetPhysical =
				(pendingTarget !== null ? logicalScrollOffset * scale : physicalScrollOffset + headerOffset) +
				(startOffsetLogical - logicalScrollOffset) * scale;

			const virtualItems: VirtualItem[] = [];
			let offset = startOffsetPhysical;
			for (let i = startIndex; i < endIndex; i++) {
				const size = (tree.prefixSum(i + 1) - tree.prefixSum(i)) * scale;
				virtualItems.push({ index: i, start: offset, size, end: offset + size });
				offset += size;
			}

			return { virtualItems, scrollHeight: physicalTotal, totalSize: physicalTotal };
		},
		[count, forcedRange, overscan, headerOffset, horizontal]
	);

	const observeItem = useCallback((index: number, element: HTMLElement) => {
		if (typeof ResizeObserver === 'undefined') return;

		const observer = new ResizeObserver(([entry]) => {
			// borderBoxSize is missing on older Safari (< 15.4): do not throw inside the observer.
			const box = entry?.borderBoxSize?.[0];
			// Vertical items are measured by block size (height), horizontal ones by inline size (width).
			const measuredSize = horizontal ? box?.inlineSize : box?.blockSize;
			if (measuredSize == null || !fenwickRef.current) return;

			const tree = fenwickRef.current;
			const { scale } = getScale(tree.total());
			const logicalSize = measuredSize / scale;

			const prevSize = tree.prefixSum(index + 1) - tree.prefixSum(index);
			if (Math.abs(prevSize - logicalSize) < 0.5) return;

			tree.update(index, logicalSize - prevSize);
			treeVersionRef.current += 1;
			setScrollOffset(prevState => ({ ...prevState }));
		});

		observer.observe(element);
		observersRef.current.set(index, { observer, element });
	}, [horizontal]);

	const measureElement = useCallback(
		(element: HTMLElement | null, index: number) => {
			if (!element) {
				const entry = observersRef.current.get(index);
				if (entry) {
					entry.observer.disconnect();
					observersRef.current.delete(index);
				}
				return;
			}

			const existing = observersRef.current.get(index);
			if (existing && existing.element === element) return;
			if (existing) {
				existing.observer.disconnect();
				observersRef.current.delete(index);
			}

			observeItem(index, element);
		},
		[observeItem]
	);

	const getMeasureRef = useCallback(
		(index: number) => {
			let fn = refCacheRef.current.get(index);
			if (!fn) {
				fn = (el: HTMLElement | null) => {
					measureElement(el, index);
					if (el === null) refCacheRef.current.delete(index);
				};
				refCacheRef.current.set(index, fn);
			}
			return fn;
		},
		[measureElement]
	);

	const releaseSettle = useCallback((scrollOffset: number) => {
		if (tickRafRef.current !== null) {
			cancelAnimationFrame(tickRafRef.current);
			tickRafRef.current = null;
		}
		pendingTargetRef.current = null;
		setForcedRange(null);
		setScrollOffset({ value: scrollOffset });
	}, []);

	const scheduleTick = useCallback(() => {
		if (tickRafRef.current !== null) return;
		tickRafRef.current = requestAnimationFrame(() => {
			tickRafRef.current = null;
			const el = scrollElementRef.current;
			const tree = fenwickRef.current;
			const pending = pendingTargetRef.current;
			if (!el || !tree || !pending) return;

			const countValue = countRef.current;
			const overscanValue = overscanRef.current;
			settleFramesRef.current += 1;
			if (settleFramesRef.current > SETTLE_MAX_FRAMES) {
				releaseSettle(scrollOffsetOf(el, horizontal));
				return;
			}

			const { scale } = getScale(tree.total());
			const { targetScrollOffset } = computeTargetScrollOffset(
				tree,
				pending.index,
				pending.align,
				containerSizeOf(el, horizontal),
				scale,
				countValue,
				headerOffset
			);
			const currentOffset = scrollOffsetOf(el, horizontal);
			const kind = classifySettleScroll(
				currentOffset,
				targetScrollOffset,
				treeVersionRef.current,
				versionAtJumpRef.current
			);
			if (kind === 'user') {
				releaseSettle(currentOffset);
				return;
			}
			if (kind === 'stale-tree') {
				versionAtJumpRef.current = treeVersionRef.current;
				quietFramesRef.current = 0;
				setScrollOffset(prevState => ({ ...prevState }));
				scheduleTick();
				return;
			}
			if (treeVersionRef.current !== versionAtJumpRef.current) {
				versionAtJumpRef.current = treeVersionRef.current;
				quietFramesRef.current = 0;
			} else {
				quietFramesRef.current += 1;
			}
			if (quietFramesRef.current < SETTLE_QUIET_FRAMES) {
				scheduleTick();
				return;
			}
			const { startIndex, endIndex } = getViewportRange(
				tree,
				(currentOffset + headerOffset) / scale,
				Math.max(containerSizeOf(el, horizontal) - headerOffset, 0),
				scale,
				overscanValue,
				countValue
			);
			const targetIndex = Math.max(0, Math.min(pending.index, countValue - 1));
			if (targetIndex < startIndex || targetIndex > endIndex) {
				releaseSettle(currentOffset);
				return;
			}
			releaseSettle(currentOffset);
		});
	}, [releaseSettle, countRef, overscanRef, headerOffset, horizontal]);

	const handleScroll = useCallback(() => {
		if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

		rafRef.current = requestAnimationFrame(() => {
			rafRef.current = null;
			const el = scrollElementRef.current;
			const tree = fenwickRef.current;
			if (!el || !tree) return;
			const pending = pendingTargetRef.current;
			const currentOffset = scrollOffsetOf(el, horizontal);
			if (pending !== null) {
				const { scale } = getScale(tree.total());
				const { targetScrollOffset } = computeTargetScrollOffset(
					tree,
					pending.index,
					pending.align,
					containerSizeOf(el, horizontal),
					scale,
					countRef.current,
					headerOffset
				);
				const kind = classifySettleScroll(
					currentOffset,
					targetScrollOffset,
					treeVersionRef.current,
					versionAtJumpRef.current
				);
				if (kind === 'user') {
					releaseSettle(currentOffset);
					return;
				}
				if (kind === 'stale-tree') versionAtJumpRef.current = treeVersionRef.current;
			}
			setScrollOffset({ value: currentOffset });
		});
	}, [releaseSettle, countRef, headerOffset, horizontal]);

	const scrollRef = useCallback((element: HTMLElement | null) => {
		scrollElementRef.current = element;
		setScrollElement(element);
		setScrollOffset(element ? { value: scrollOffsetOf(element, horizontal) } : { value: 0 });
	}, [horizontal]);

	// Subscriptions live here (not in the ref callback) so React StrictMode
	// remounts — which re-run effects but do not re-fire ref callbacks —
	// resubscribe instead of going silent. Entries are kept across the
	// simulated unmount so setup can re-observe known rows.
	useEffect(() => {
		const el = scrollElement;
		const itemObservers = observersRef.current;

		if (el) {
			el.addEventListener('scroll', handleScroll, { passive: true });
			if (typeof ResizeObserver !== 'undefined') {
				const observer = new ResizeObserver(() => {
					setScrollOffset(prevState => ({ ...prevState }));
				});
				observer.observe(el);
				containerObserverRef.current = observer;
			}
		}

		for (const [index, { element }] of Array.from(itemObservers)) observeItem(index, element);

		return () => {
			if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
			if (tickRafRef.current !== null) cancelAnimationFrame(tickRafRef.current);
			el?.removeEventListener('scroll', handleScroll);
			containerObserverRef.current?.disconnect();
			containerObserverRef.current = null;
			itemObservers.forEach(entry => entry.observer.disconnect());
		};
	}, [scrollElement, handleScroll, observeItem]);

	const { virtualItems, scrollHeight, totalSize } = useMemo(
		() => computeItems(scrollOffset.value),
		[computeItems, scrollOffset]
	);

	const jumpToIndex = useCallback(
		(index: number, align: ScrollAlign) => {
			if (rafRef.current !== null) {
				cancelAnimationFrame(rafRef.current);
				rafRef.current = null;
			}
			if (tickRafRef.current !== null) {
				cancelAnimationFrame(tickRafRef.current);
				tickRafRef.current = null;
			}
			settleFramesRef.current = 0;
			quietFramesRef.current = 0;
			pendingTargetRef.current = { index, align };
			versionAtJumpRef.current = treeVersionRef.current;
			const rangeStart = Math.max(index - SETTLE_WINDOW, 0);
			const rangeEnd = Math.min(index + SETTLE_WINDOW + 1, count);
			setForcedRange({ start: rangeStart, end: rangeEnd });
			setScrollOffset(prevState => ({ ...prevState }));
			scheduleTick();
		},
		[count, scheduleTick]
	);

	const scrollToIndex = useCallback(
		(index: number, options?: { align?: ScrollAlign }) => {
			if (index < 0 || index >= count) return;
			jumpToIndex(index, options?.align ?? 'start');
		},
		[count, jumpToIndex]
	);

	return { virtualItems: virtualItems ?? [], scrollHeight, totalSize, scrollToIndex, scrollRef, getMeasureRef };
}
