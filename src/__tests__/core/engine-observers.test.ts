import { afterEach, describe, expect, it, vi } from 'vitest';
import { VirtualizerEngine } from '../../core';

// Regression test for the reconnect path: a disconnect() that lands between
// observe() and the observer's first delivery cancels that callback — the
// next connect() must re-observe with a FRESH observer, or measurements die
// silently (observers registered, no callback ever fires).

class ManualResizeObserver {
	static instances: ManualResizeObserver[] = [];
	private cb: ResizeObserverCallback;
	observed: Element | null = null;
	disconnected = false;

	constructor(cb: ResizeObserverCallback) {
		this.cb = cb;
		ManualResizeObserver.instances.push(this);
	}
	observe(el: Element) {
		this.observed = el;
	}
	disconnect() {
		this.disconnected = true;
	}
	unobserve() {}
	fire(size: number) {
		this.cb([{ borderBoxSize: [{ blockSize: size }] } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
	}
}

const fakeElement = {} as HTMLElement;

afterEach(() => {
	vi.unstubAllGlobals();
	ManualResizeObserver.instances = [];
});

describe('VirtualizerEngine observer lifecycle', () => {
	it('re-observes with a fresh observer on connect after disconnect', () => {
		vi.stubGlobal('ResizeObserver', ManualResizeObserver);
		const engine = new VirtualizerEngine({ count: 10, estimateSize: () => 20 });

		engine.measureItem(0, fakeElement);
		// Observer #1: created by the ref callback, never delivered — the effect
		// cycle disconnects before the browser delivers the initial callback.
		expect(ManualResizeObserver.instances).toHaveLength(1);

		engine.connect();
		// Observer #2: a fresh one created by connect.
		expect(ManualResizeObserver.instances).toHaveLength(2);
		expect(ManualResizeObserver.instances[0].disconnected).toBe(true);
		expect(ManualResizeObserver.instances[1].disconnected).toBe(false);

		engine.disconnect();
		engine.connect();
		// Observer #3: the second connect re-observes again.
		expect(ManualResizeObserver.instances).toHaveLength(3);

		// The latest observer fires with the real row height: the measurement
		// must reach the tree despite the two reconnects.
		ManualResizeObserver.instances[2].fire(200);
		const tree = (engine as unknown as { tree: { total: () => number } }).tree;
		expect(tree.total()).toBe(380); // 200 + 9 * 20
	});

	it('re-registering the same element keeps the existing observer', () => {
		vi.stubGlobal('ResizeObserver', ManualResizeObserver);
		const engine = new VirtualizerEngine({ count: 10, estimateSize: () => 20 });

		engine.measureItem(0, fakeElement);
		engine.measureItem(0, fakeElement);
		expect(ManualResizeObserver.instances).toHaveLength(1);

		// A different element for the same index replaces the observer.
		engine.measureItem(0, { ...fakeElement });
		expect(ManualResizeObserver.instances).toHaveLength(2);
		expect(ManualResizeObserver.instances[0].disconnected).toBe(true);
	});
});
