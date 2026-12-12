import { describe, expect, it, vi } from 'vitest';
import { VirtualizerEngine } from '../../core';

// The engine is framework-free: these tests exercise it headlessly (no DOM,
// no React) through its public barrel surface — the same one the
// `clear-virtualizer/core` subpath exports.
//
// Note: without a scroll element the snapshot is intentionally empty
// (totalSize 0), mirroring the React hook's SSR behavior.

type Internals = { tree: { update: (i: number, d: number) => void; total: () => number } };
const treeOf = (engine: VirtualizerEngine) => (engine as unknown as Internals).tree;

describe('VirtualizerEngine (headless)', () => {
	it('returns an empty snapshot without a scroll element and subscribes', () => {
		const engine = new VirtualizerEngine({ count: 100, estimateSize: () => 40 });

		const listener = vi.fn();
		const unsubscribe = engine.subscribe(listener);

		const snapshot = engine.getSnapshot();
		expect(snapshot.virtualItems).toEqual([]);
		expect(snapshot.totalSize).toBe(0);

		unsubscribe();
	});

	it('keeps overlapping measurements when the count shrinks and grows', () => {
		const engine = new VirtualizerEngine({ count: 10, estimateSize: () => 20 });
		// Simulate a measurement: index 0 grows from 20 to 620.
		treeOf(engine).update(0, 600);
		expect(treeOf(engine).total()).toBe(800);

		engine.setOptions({ count: 5 });
		// Measurement for index 0 survives the shrink.
		expect(treeOf(engine).total()).toBe(700);

		engine.setOptions({ count: 8 });
		// ...and the growth back: indices 0-4 keep measurements, 5-7 fall back to estimates.
		expect(treeOf(engine).total()).toBe(760);
	});

	it('calls estimateSize only for new indices when count changes', () => {
		const calls: number[] = [];
		const estimateSize = (i: number) => {
			calls.push(i);
			return 20;
		};
		const engine = new VirtualizerEngine({ count: 5, estimateSize });
		expect(calls).toEqual([0, 1, 2, 3, 4]);

		calls.length = 0;
		engine.setOptions({ count: 8 });
		expect(calls).toEqual([5, 6, 7]);

		calls.length = 0;
		engine.setOptions({ count: 3 });
		expect(calls).toEqual([]);

		engine.setOptions({ count: 6 });
		expect(calls).toEqual([3, 4, 5]);
	});

	it('resets measurements on an axis switch', () => {
		const engine = new VirtualizerEngine({ count: 10, estimateSize: () => 20 });
		treeOf(engine).update(0, 600);

		engine.setOptions({ count: 10, axis: 'horizontal' });
		// Sizes measured on the old axis are meaningless: everything is re-estimated.
		expect(treeOf(engine).total()).toBe(200);
	});

	it('scrollToIndex is a silent no-op out of range and headless', async () => {
		const engine = new VirtualizerEngine({ count: 5, estimateSize: () => 20 });
		expect(() => engine.scrollToIndex(99)).not.toThrow();
		expect(() => engine.scrollToIndex(-1)).not.toThrow();
		// No element attached: nothing to scroll, no throw, promise resolves.
		await expect(engine.scrollToIndex(2)).resolves.toBeUndefined();
		await expect(engine.scrollToIndex(99)).resolves.toBeUndefined();
		// Headless snapshot reports zeroed scroll fields.
		expect(engine.getSnapshot()).toMatchObject({ scrollOffset: 0, viewportSize: 0, totalSize: 0 });
	});
});
