import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { VirtualizerEngine, type EngineOptions, type ScrollAlign } from '../core';
import { DEFAULT_OVERSCAN } from '../constants';

// Public contract: unchanged names and shapes.
export type { EngineOptions as Options, ScrollAlign, VirtualItem } from '../core';

export function useVirtualizer({
	count,
	estimateSize,
	overscan = DEFAULT_OVERSCAN,
	headerHeight = 0,
	axis = 'vertical',
}: EngineOptions) {
	const engineRef = useRef<VirtualizerEngine | null>(null);
	if (!engineRef.current) engineRef.current = new VirtualizerEngine({ count, estimateSize, overscan, headerHeight, axis });
	const engine = engineRef.current;

	const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
	const refCacheRef = useRef<Map<number, (el: HTMLElement | null) => void>>(new Map());

	// Sizes measured on the old axis (heights vs widths) are meaningless on the
	// new one: the engine rebuilds its tree, and clearing the ref cache changes
	// the ref identities, so React re-attaches every row ref and the new axis
	// gets measured afresh.
	const prevAxisRef = useRef(axis);
	if (prevAxisRef.current !== axis) {
		refCacheRef.current.clear();
		prevAxisRef.current = axis;
	}

	// Diffed inside the engine (count keeps overlapping measurements, axis
	// resets them). No notify: the current render reads the fresh snapshot
	// through useSyncExternalStore below.
	engine.setOptions({ count, estimateSize, overscan, headerHeight, axis });

	const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);

	const measureElement = useCallback(
		(element: HTMLElement | null, index: number) => {
			if (!element) engine.releaseItem(index);
			else engine.measureItem(index, element);
		},
		[engine]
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

	const scrollRef = useCallback(
		(element: HTMLElement | null) => {
			engine.attach(element);
			setScrollElement(element);
		},
		[engine]
	);

	// Subscriptions live here (not in the ref callback) so React StrictMode
	// remounts — which re-run effects but do not re-fire ref callbacks —
	// resubscribe instead of going silent. The engine keeps its observer
	// registry across disconnect, so connect() re-observes known rows.
	useEffect(() => {
		engine.connect();
		return () => engine.disconnect();
	}, [engine, scrollElement]);

	const scrollToIndex = useCallback(
		(index: number, options?: { align?: ScrollAlign }) => engine.scrollToIndex(index, options),
		[engine]
	);

	return {
		virtualItems: snapshot.virtualItems,
		scrollHeight: snapshot.scrollHeight,
		totalSize: snapshot.totalSize,
		scrollOffset: snapshot.scrollOffset,
		viewportSize: snapshot.viewportSize,
		scrollToIndex,
		scrollRef,
		getMeasureRef,
	};
}
