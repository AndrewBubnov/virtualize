import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FenwickTree } from '../fenwickTree';
import { useLatest } from './useLatest';
import { classifySettleScroll, computeTargetScrollTop, getFenwickTree, getScale, getViewportRange } from '../utils';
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
	/** Height in px of a sticky header overlaying the top of the scroll container. Excluded from the visible window. */
	headerHeight?: number;
};

export type ScrollAlign = 'start' | 'center' | 'end';

type PendingTarget = {
	index: number;
	align: ScrollAlign;
};

export function useVirtualizer({ count, estimateSize, overscan = DEFAULT_OVERSCAN, headerHeight = 0 }: Options) {
	const headerOffset = Math.max(headerHeight, 0);
	const [scrollOffset, setScrollOffset] = useState<{ value: number }>({ value: 0 });
	const [forcedRange, setForcedRange] = useState<{ start: number; end: number } | null>(null);
	const scrollElementRef = useRef<HTMLElement | null>(null);
	const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
	const rafRef = useRef<number | null>(null);
	const observersRef = useRef<Map<number, { observer: ResizeObserver; element: HTMLElement }>>(new Map());
	const containerObserverRef = useRef<ResizeObserver | null>(null);
	const prevCountRef = useRef(count);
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
			if (!el || count === 0 || !tree) return { virtualItems: [], scrollHeight: 0 };

			const containerHeight = el.clientHeight;
			const logicalTotal = tree.total();
			const { scale, physicalTotal } = getScale(logicalTotal);
			// Rows hidden behind the sticky header are not visible: the window
			// starts below it. Item positions stay canvas-absolute either way.
			const visibleHeight = Math.max(containerHeight - headerOffset, 0);

			const pendingTarget = pendingTargetRef.current;
			let logicalScrollOffset: number;

			if (pendingTarget !== null) {
				const { targetScrollTop, logicalScrollOffset: targetLogicalOffset } = computeTargetScrollTop(
					tree,
					pendingTarget.index,
					pendingTarget.align,
					containerHeight,
					scale,
					count,
					headerOffset
				);
				logicalScrollOffset = targetLogicalOffset;

				if (Math.abs(el.scrollTop - targetScrollTop) > SCROLL_CONVERGED_THRESHOLD) {
					el.scrollTop = targetScrollTop;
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
					pendingTarget !== null ? containerHeight : visibleHeight,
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

			return { virtualItems, scrollHeight: physicalTotal };
		},
		[count, forcedRange, overscan, headerOffset]
	);

	const observeItem = useCallback((index: number, element: HTMLElement) => {
		if (typeof ResizeObserver === 'undefined') return;

		const observer = new ResizeObserver(([entry]) => {
			// borderBoxSize is missing on older Safari (< 15.4): do not throw inside the observer.
			const height = entry?.borderBoxSize?.[0]?.blockSize;
			if (height == null || !fenwickRef.current) return;

			const tree = fenwickRef.current;
			const { scale } = getScale(tree.total());
			const logicalHeight = height / scale;

			const prevSize = tree.prefixSum(index + 1) - tree.prefixSum(index);
			if (Math.abs(prevSize - logicalHeight) < 0.5) return;

			tree.update(index, logicalHeight - prevSize);
			treeVersionRef.current += 1;
			setScrollOffset(prevState => ({ ...prevState }));
		});

		observer.observe(element);
		observersRef.current.set(index, { observer, element });
	}, []);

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

	const releaseSettle = useCallback((scrollTop: number) => {
		if (tickRafRef.current !== null) {
			cancelAnimationFrame(tickRafRef.current);
			tickRafRef.current = null;
		}
		pendingTargetRef.current = null;
		setForcedRange(null);
		setScrollOffset({ value: scrollTop });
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
				releaseSettle(el.scrollTop);
				return;
			}

			const { scale } = getScale(tree.total());
			const { targetScrollTop } = computeTargetScrollTop(
				tree,
				pending.index,
				pending.align,
				el.clientHeight,
				scale,
				countValue,
				headerOffset
			);
			const kind = classifySettleScroll(
				el.scrollTop,
				targetScrollTop,
				treeVersionRef.current,
				versionAtJumpRef.current
			);
			if (kind === 'user') {
				releaseSettle(el.scrollTop);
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
				(el.scrollTop + headerOffset) / scale,
				Math.max(el.clientHeight - headerOffset, 0),
				scale,
				overscanValue,
				countValue
			);
			const targetIndex = Math.max(0, Math.min(pending.index, countValue - 1));
			if (targetIndex < startIndex || targetIndex > endIndex) {
				releaseSettle(el.scrollTop);
				return;
			}
			releaseSettle(el.scrollTop);
		});
	}, [releaseSettle, countRef, overscanRef, headerOffset]);

	const handleScroll = useCallback(() => {
		if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

		rafRef.current = requestAnimationFrame(() => {
			rafRef.current = null;
			const el = scrollElementRef.current;
			const tree = fenwickRef.current;
			if (!el || !tree) return;
			const pending = pendingTargetRef.current;
			if (pending !== null) {
				const { scale } = getScale(tree.total());
				const { targetScrollTop } = computeTargetScrollTop(
					tree,
					pending.index,
					pending.align,
					el.clientHeight,
					scale,
					countRef.current,
					headerOffset
				);
				const kind = classifySettleScroll(
					el.scrollTop,
					targetScrollTop,
					treeVersionRef.current,
					versionAtJumpRef.current
				);
				if (kind === 'user') {
					releaseSettle(el.scrollTop);
					return;
				}
				if (kind === 'stale-tree') versionAtJumpRef.current = treeVersionRef.current;
			}
			setScrollOffset({ value: el.scrollTop });
		});
	}, [releaseSettle, countRef, headerOffset]);

	const scrollRef = useCallback((element: HTMLElement | null) => {
		scrollElementRef.current = element;
		setScrollElement(element);
		setScrollOffset(element ? { value: element.scrollTop } : { value: 0 });
	}, []);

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

	const { virtualItems, scrollHeight } = useMemo(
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

	return { virtualItems: virtualItems ?? [], scrollHeight, scrollToIndex, scrollRef, getMeasureRef };
}
