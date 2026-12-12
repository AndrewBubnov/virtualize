import { StrictMode } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, renderHook, act } from '@testing-library/react';
import { useVirtualizer } from '../../hooks/useVirtualizer';

function createScrollElement(clientHeight: number = 600) {
	const el = document.createElement('div');
	Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
	Object.defineProperty(el, 'scrollTop', { value: 0, writable: true, configurable: true });
	return el;
}

function setup(
	count: number,
	options: { clientHeight?: number; estimateSize?: (i: number) => number; overscan?: number } = {}
) {
	const { clientHeight = 600, estimateSize = () => 40, overscan = 3 } = options;
	const el = createScrollElement(clientHeight);

	const { result } = renderHook(() => useVirtualizer({ count, estimateSize, overscan }));

	act(() => {
		result.current.scrollRef(el);
	});

	return { result, el };
}

beforeEach(() => {
	(globalThis as unknown as { requestAnimationFrame: typeof requestAnimationFrame }).requestAnimationFrame = (
		cb: FrameRequestCallback
	) => setTimeout(cb, 0);
	(globalThis as unknown as { cancelAnimationFrame: typeof cancelAnimationFrame }).cancelAnimationFrame = (
		id: number
	) => clearTimeout(id);
});

describe('useVirtualizer', () => {
	const COUNT = 100;
	const ROW_HEIGHT = 40;

	it('returns correct totalSize', () => {
		const { result } = setup(COUNT);
		expect(result.current.scrollHeight).toBe(COUNT * ROW_HEIGHT);
	});

	it('returns visible items for initial scroll position', () => {
		const { result } = setup(COUNT, { clientHeight: 200, overscan: 0 });

		const items = result.current.virtualItems;
		expect(items.length).toBeGreaterThan(0);
		expect(items[0].index).toBe(0);
		expect(items[0].start).toBe(0);
		expect(items[items.length - 1].end).toBeGreaterThanOrEqual(200);
	});

	it('applies overscan correctly', () => {
		const { result: withOverscan } = setup(COUNT, { clientHeight: 200, overscan: 5 });
		const { result: withoutOverscan } = setup(COUNT, { clientHeight: 200, overscan: 0 });

		expect(withOverscan.current.virtualItems.length).toBeGreaterThanOrEqual(
			withoutOverscan.current.virtualItems.length
		);
	});

	it('scrollToIndex sets scrollTop correctly', () => {
		const { result, el } = setup(COUNT);

		act(() => {
			result.current.scrollToIndex(10);
		});
		expect(el.scrollTop).toBe(10 * ROW_HEIGHT);
	});

	it('scrollToIndex with align center', () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		act(() => {
			result.current.scrollToIndex(10, { align: 'center' });
		});
		const expected = 10 * ROW_HEIGHT - (200 - ROW_HEIGHT) / 2;
		expect(el.scrollTop).toBe(Math.max(0, expected));
	});

	it('scrollToIndex with align end', () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		act(() => {
			result.current.scrollToIndex(10, { align: 'end' });
		});
		const expected = 10 * ROW_HEIGHT - (200 - ROW_HEIGHT);
		expect(el.scrollTop).toBe(Math.max(0, expected));
	});

	it('scrollToIndex clamps to 0 for negative values', () => {
		const { result, el } = setup(COUNT);

		act(() => {
			result.current.scrollToIndex(-5);
		});
		expect(el.scrollTop).toBe(0);
	});

	it('scrollToIndex does nothing for out of bounds index', () => {
		const { result, el } = setup(COUNT);

		el.scrollTop = 100;
		act(() => {
			result.current.scrollToIndex(999);
		});
		expect(el.scrollTop).toBe(100);
	});

	it('supports dynamic estimateSize', () => {
		const sizes = [20, 40, 60, 80, 100];
		const { result } = setup(10, {
			estimateSize: i => sizes[i % sizes.length],
		});
		expect(result.current.scrollHeight).toBe(20 + 40 + 60 + 80 + 100 + 20 + 40 + 60 + 80 + 100);
	});

	it('returns 0 totalSize for count 0', () => {
		const { result } = setup(0);
		expect(result.current.scrollHeight).toBe(0);
	});

	it('returns empty items for count 0', () => {
		const { result } = setup(0, { clientHeight: 200 });
		expect(result.current.virtualItems).toEqual([]);
	});

	it('exposes getMeasureRef in return value', () => {
		const { result } = setup(10);
		expect(typeof result.current.getMeasureRef).toBe('function');
	});

	it('getMeasureRef updates scrollHeight after ResizeObserver callback', () => {
		vi.useFakeTimers();

		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					cb([{ borderBoxSize: [{ blockSize: 80 }] } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result } = setup(5, { estimateSize: () => 40 });

		expect(result.current.scrollHeight).toBe(200);

		const el = document.createElement('div');
		Object.defineProperty(el, 'clientHeight', { value: 80, configurable: true });

		act(() => {
			result.current.getMeasureRef(0)(el);
		});

		act(() => {
			vi.advanceTimersByTime(1);
		});

		expect(result.current.scrollHeight).toBe(80 + 4 * 40);

		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('getMeasureRef with ResizeObserver updates height', () => {
		vi.useFakeTimers();

		let resizeCallback: ResizeObserverCallback | undefined;
		const mockObserve = vi.fn();
		const mockDisconnect = vi.fn();

		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					resizeCallback = cb;
				}
				observe = mockObserve;
				disconnect = mockDisconnect;
				unobserve = vi.fn();
			}
		);

		const { result } = setup(5, { estimateSize: () => 40 });
		const el = document.createElement('div');
		Object.defineProperty(el, 'clientHeight', { value: 40, configurable: true });

		act(() => {
			result.current.getMeasureRef(2)(el);
		});

		expect(mockObserve).toHaveBeenCalledWith(el);

		const prevHeight = result.current.scrollHeight;

		act(() => {
			resizeCallback!(
				[{ borderBoxSize: [{ blockSize: 100 }] } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});

		act(() => {
			vi.advanceTimersByTime(1);
		});

		expect(result.current.scrollHeight).toBe(prevHeight - 40 + 100);

		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('getMeasureRef disconnects observer on null', () => {
		const disconnect = vi.fn();
		const observers: ResizeObserver[] = [];

		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor() {
					observers.push(this as unknown as ResizeObserver);
				}
				observe = vi.fn();
				disconnect = disconnect;
				unobserve = vi.fn();
			}
		);

		const { result } = setup(5, { estimateSize: () => 40 });
		const el = document.createElement('div');
		Object.defineProperty(el, 'clientHeight', { value: 40, configurable: true });

		act(() => {
			result.current.getMeasureRef(0)(el);
		});

		expect(observers.length).toBe(2); // Container observer from scrollRef + item observer.

		act(() => {
			result.current.getMeasureRef(0)(null);
		});

		expect(disconnect).toHaveBeenCalled();

		vi.unstubAllGlobals();
	});

	it('scrollToIndex settles with target in viewport after re-measurement', async () => {
		const callbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					callbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result, el } = setup(1000, { clientHeight: 200 });

		act(() => {
			result.current.scrollToIndex(500, { align: 'start' });
		});
		expect(el.scrollTop).toBe(500 * ROW_HEIGHT);

		// Report 120px real heights vs the 40px estimate.
		act(() => {
			for (let i = 497; i <= 503; i++) {
				result.current.getMeasureRef(i)(document.createElement('div'));
			}
		});
		act(() => {
			for (const cb of callbacks) {
				cb([{ borderBoxSize: [{ blockSize: 120 }] } as unknown as ResizeObserverEntry], {} as ResizeObserver);
			}
		});

		await act(async () => {
			await new Promise(res => setTimeout(res, 300)); // Let the rAF settle chain flush.
		});

		// prefixSum(500) = 497*40 + 3*120 = 20240
		expect(el.scrollTop).toBe(20240);
		const indexes = result.current.virtualItems.map(v => v.index);
		expect(indexes).toContain(500);
		expect(result.current.virtualItems.find(v => v.index === 500)?.start).toBe(el.scrollTop);

		vi.unstubAllGlobals();
	});

	it('user scroll during settle cancels scrollToIndex', async () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		act(() => {
			result.current.scrollToIndex(50, { align: 'start' });
		});
		expect(el.scrollTop).toBe(50 * ROW_HEIGHT);

		act(() => {
			el.dispatchEvent(new Event('scroll'));
		});
		el.scrollTop = 0;
		act(() => {
			el.dispatchEvent(new Event('scroll'));
		});

		await act(async () => {
			await new Promise(res => setTimeout(res, 300)); // Let the rAF settle chain flush.
		});

		expect(el.scrollTop).toBe(0);
		expect(result.current.virtualItems[0].index).toBe(0);
		expect(result.current.virtualItems.map(v => v.index)).not.toContain(50);
	});

	it('exposes scrollOffset and viewportSize', async () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		expect(result.current.scrollOffset).toBe(0);
		expect(result.current.viewportSize).toBe(200);

		await act(async () => {
			el.scrollTop = 400;
			el.dispatchEvent(new Event('scroll'));
			await new Promise(res => setTimeout(res, 20));
		});

		expect(result.current.scrollOffset).toBe(400);
		expect(result.current.viewportSize).toBe(200);
	});

	it('scrollToIndex promise resolves after settling', async () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		let settled = false;
		act(() => {
			result.current.scrollToIndex(50).then(() => {
				settled = true;
			});
		});
		expect(settled).toBe(false);

		await act(async () => {
			await new Promise(res => setTimeout(res, 300)); // Let the rAF settle chain flush.
		});

		expect(settled).toBe(true);
		expect(el.scrollTop).toBe(50 * ROW_HEIGHT);
	});

	it('scrollToIndex promise resolves when a user scroll cancels the jump', async () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		let settled = false;
		act(() => {
			result.current.scrollToIndex(50).then(() => {
				settled = true;
			});
		});

		act(() => {
			el.dispatchEvent(new Event('scroll'));
		});
		el.scrollTop = 0;
		act(() => {
			el.dispatchEvent(new Event('scroll'));
		});

		await act(async () => {
			await new Promise(res => setTimeout(res, 300));
		});

		expect(settled).toBe(true);
		expect(el.scrollTop).toBe(0);
	});

	it('a newer scrollToIndex resolves the superseded promise', async () => {
		const { result } = setup(COUNT, { clientHeight: 200 });

		let firstSettled = false;
		let secondSettled = false;
		act(() => {
			result.current.scrollToIndex(50).then(() => {
				firstSettled = true;
			});
		});
		act(() => {
			result.current.scrollToIndex(60).then(() => {
				secondSettled = true;
			});
		});

		await act(async () => {
			await Promise.resolve();
		});
		expect(firstSettled).toBe(true);

		await act(async () => {
			await new Promise(res => setTimeout(res, 300));
		});
		expect(secondSettled).toBe(true);
	});

	it('scrollToIndex out of range resolves immediately without scrolling', async () => {
		const { result, el } = setup(COUNT, { clientHeight: 200 });

		let settled = false;
		act(() => {
			result.current.scrollToIndex(999).then(() => {
				settled = true;
			});
		});

		await act(async () => {
			await Promise.resolve();
		});
		expect(settled).toBe(true);
		expect(el.scrollTop).toBe(0);
	});

	it('returns stable ref callbacks per index', () => {
		const { result } = setup(10);

		expect(result.current.getMeasureRef(3)).toBe(result.current.getMeasureRef(3));
		expect(result.current.getMeasureRef(3)).not.toBe(result.current.getMeasureRef(4));
	});

	it('falls back to contentRect when borderBoxSize is missing (older Safari)', () => {
		const itemCallbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					itemCallbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const el = createScrollElement(200);
		const { result } = renderHook(() => useVirtualizer({ count: 5, estimateSize: () => 40, overscan: 0 }));

		act(() => {
			result.current.scrollRef(el);
		});
		// Measure row 0 (callbacks[0] is the container observer).
		const rowEl = document.createElement('div');
		act(() => {
			result.current.getMeasureRef(0)(rowEl);
		});

		// An entry with neither borderBoxSize nor contentRect must not throw
		// inside the observer, and leaves the estimate intact.
		expect(() => {
			act(() => {
				itemCallbacks[1]([{} as unknown as ResizeObserverEntry], {} as ResizeObserver);
			});
		}).not.toThrow();
		expect(result.current.scrollHeight).toBe(5 * ROW_HEIGHT);

		// Older Safari (< 15.4) has no borderBoxSize: contentRect carries the size instead.
		act(() => {
			itemCallbacks[1](
				[{ contentRect: { width: 0, height: 100 } } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});
		expect(result.current.scrollHeight).toBe(100 + 4 * ROW_HEIGHT);

		vi.unstubAllGlobals();
	});

	it('falls back to the default size when estimateSize returns 0', () => {
		const { result } = setup(5, { estimateSize: () => 0 });
		expect(result.current.scrollHeight).toBe(5 * 24); // DEFAULT_SIZE = 24
	});

	it('preserves measured row sizes when count shrinks', () => {
		const itemCallbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					itemCallbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const el = createScrollElement(200);
		const { result, rerender } = renderHook(
			({ count }: { count: number }) => useVirtualizer({ count, estimateSize: () => 40, overscan: 0 }),
			{ initialProps: { count: 5 } }
		);

		act(() => {
			result.current.scrollRef(el);
		});

		// Measure row 0 as 100px (callbacks[0] is the container observer).
		const rowEl = document.createElement('div');
		act(() => {
			result.current.getMeasureRef(0)(rowEl);
		});
		act(() => {
			itemCallbacks[1](
				[{ borderBoxSize: [{ blockSize: 100 }] } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});
		expect(result.current.scrollHeight).toBe(100 + 4 * 40);

		// Shrinking the count must keep row 0 at 100px instead of resetting it to the estimate.
		rerender({ count: 3 });
		expect(result.current.scrollHeight).toBe(100 + 2 * 40);
		expect(result.current.virtualItems[1].start).toBe(100);

		vi.unstubAllGlobals();
	});

	it('a second scrollToIndex during settle re-targets the jump', async () => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result, el } = setup(COUNT, { clientHeight: 200 });

		act(() => {
			result.current.scrollToIndex(50, { align: 'start' });
		});
		act(() => {
			result.current.scrollToIndex(10, { align: 'start' });
		});

		await act(async () => {
			await new Promise(res => setTimeout(res, 300)); // Let the rAF settle chain flush.
		});

		expect(el.scrollTop).toBe(10 * ROW_HEIGHT);
		const indexes = result.current.virtualItems.map(v => v.index);
		expect(indexes).toContain(10);
		expect(indexes).not.toContain(50);

		vi.unstubAllGlobals();
	});

	it('recalculates viewport when container resizes', () => {
		const callbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					callbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		// 200px viewport, 40px rows, no overscan: items 0..5.
		const { result, el } = setup(COUNT, { clientHeight: 200, overscan: 0 });
		expect(result.current.virtualItems.map(v => v.index)).toEqual([0, 1, 2, 3, 4, 5]);

		// Grow the container to 400px without scrolling: the last observer
		// created is the container one (item observers are only created on demand).
		Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true });
		act(() => {
			callbacks[callbacks.length - 1](
				[{ borderBoxSize: [{ blockSize: 400 }] } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});

		const items = result.current.virtualItems;
		expect(items.map(v => v.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		expect(items[items.length - 1].end).toBeGreaterThanOrEqual(400);

		vi.unstubAllGlobals();
	});
});

describe('useVirtualizer StrictMode', () => {
	const COUNT = 100;
	const ROW_HEIGHT = 40;
	const VIEWPORT = 200;

	const tick = () => new Promise(res => setTimeout(res, 20));

	function Harness() {
		const { virtualItems, scrollHeight, scrollRef } = useVirtualizer({
			count: COUNT,
			estimateSize: () => ROW_HEIGHT,
			overscan: 0,
		});
		return (
			<div ref={scrollRef} data-testid="scroller">
				<div data-testid="inner" style={{ position: 'relative', height: scrollHeight }}>
					{virtualItems.map(item => (
						<div key={item.index} data-testid={`row-${item.index}`} />
					))}
				</div>
			</div>
		);
	}

	const rowIndexes = (container: HTMLElement) =>
		Array.from(container.querySelectorAll('[data-testid^="row-"]')).map(el =>
			Number(el.getAttribute('data-testid')!.replace('row-', ''))
		);

	it('keeps the scroll subscription alive across the StrictMode remount', async () => {
		const { getByTestId } = render(
			<StrictMode>
				<Harness />
			</StrictMode>
		);
		const scroller = getByTestId('scroller') as HTMLElement;
		Object.defineProperty(scroller, 'clientHeight', { value: VIEWPORT, configurable: true });
		Object.defineProperty(scroller, 'scrollTop', { value: 0, writable: true, configurable: true });

		// Sync with the mocked viewport: first rows 0..5, full estimated height.
		await act(async () => {
			scroller.dispatchEvent(new Event('scroll'));
			await tick();
		});
		expect(getByTestId('inner').style.height).toBe(`${COUNT * ROW_HEIGHT}px`);
		expect(rowIndexes(scroller).slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5]);

		// Real user scroll must move the window — this stayed stuck at 0
		// when subscriptions were torn down by the StrictMode unmount simulation.
		await act(async () => {
			scroller.scrollTop = 400;
			scroller.dispatchEvent(new Event('scroll'));
			await tick();
		});
		const indexes = rowIndexes(scroller);
		expect(indexes.length).toBeGreaterThan(0);
		expect(indexes[0]).toBeGreaterThan(0);
		expect(indexes).toContain(10);
	});
});

describe('useVirtualizer headerHeight', () => {
	const COUNT = 100;
	const ROW_HEIGHT = 40;
	const VIEWPORT = 200;
	const HEADER = 50;

	function setupWithHeader(headerHeight: number) {
		const el = createScrollElement(VIEWPORT);
		const { result } = renderHook(() =>
			useVirtualizer({ count: COUNT, estimateSize: () => ROW_HEIGHT, overscan: 0, headerHeight })
		);

		act(() => {
			result.current.scrollRef(el);
		});

		return { result, el };
	}

	it('starts the window below the sticky header', () => {
		const { result } = setupWithHeader(HEADER);

		// Visible band is [50, 200]: first row (index 1, [40, 80]) is partially covered.
		expect(result.current.scrollHeight).toBe(COUNT * ROW_HEIGHT);
		expect(result.current.virtualItems[0].index).toBe(1);
		expect(result.current.virtualItems[0].start).toBe(ROW_HEIGHT);
	});

	it('scrollToIndex with align start lands below the header', () => {
		const { result, el } = setupWithHeader(HEADER);

		act(() => {
			result.current.scrollToIndex(10);
		});
		// Row top (400) sits exactly at the header bottom: 400 - 50 scrolled + 50 header.
		expect(el.scrollTop).toBe(10 * ROW_HEIGHT - HEADER);
	});

	it('scrollToIndex with align center centers in the visible area', () => {
		const { result, el } = setupWithHeader(HEADER);

		act(() => {
			result.current.scrollToIndex(10, { align: 'center' });
		});
		// Row center (420) at the visible center (scrollTop + 50 header + 75 half-window).
		expect(el.scrollTop).toBe(10 * ROW_HEIGHT + ROW_HEIGHT / 2 - HEADER - (VIEWPORT - HEADER) / 2);
	});

	it('scrollToIndex with align end is unaffected by the header', () => {
		const { result, el } = setupWithHeader(HEADER);

		act(() => {
			result.current.scrollToIndex(10, { align: 'end' });
		});
		expect(el.scrollTop).toBe(10 * ROW_HEIGHT - (VIEWPORT - ROW_HEIGHT));
	});
});

describe('useVirtualizer count change', () => {
	it('preserves measured row sizes when count changes', () => {
		const itemCallbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					itemCallbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const el = createScrollElement(200);
		const { result, rerender } = renderHook(
			({ count }: { count: number }) => useVirtualizer({ count, estimateSize: () => 40, overscan: 0 }),
			{ initialProps: { count: 5 } }
		);

		act(() => {
			result.current.scrollRef(el);
		});
		expect(result.current.scrollHeight).toBe(5 * 40);

		// Measure row 0 as 100px (callbacks[0] is the container observer).
		const rowEl = document.createElement('div');
		act(() => {
			result.current.getMeasureRef(0)(rowEl);
		});
		act(() => {
			itemCallbacks[1](
				[{ borderBoxSize: [{ blockSize: 100 }] } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});
		expect(result.current.scrollHeight).toBe(100 + 4 * 40);

		// Growing the count must keep row 0 at 100px instead of resetting it to the estimate.
		rerender({ count: 8 });
		expect(result.current.scrollHeight).toBe(100 + 7 * 40);
		expect(result.current.virtualItems[1].start).toBe(100);

		vi.unstubAllGlobals();
	});
});

describe('useVirtualizer horizontal axis', () => {
	const COUNT = 100;
	const COL_WIDTH = 40;
	const VIEWPORT = 200;

	function createHorizontalElement(clientWidth: number = VIEWPORT) {
		const el = document.createElement('div');
		Object.defineProperty(el, 'clientWidth', { value: clientWidth, configurable: true });
		Object.defineProperty(el, 'clientHeight', { value: 100, configurable: true });
		Object.defineProperty(el, 'scrollLeft', { value: 0, writable: true, configurable: true });
		return el;
	}

	function setupHorizontal(
		count: number,
		options: { clientWidth?: number; estimateSize?: (i: number) => number; overscan?: number } = {}
	) {
		const { clientWidth = VIEWPORT, estimateSize = () => COL_WIDTH, overscan = 3 } = options;
		const el = createHorizontalElement(clientWidth);
		const { result } = renderHook(() => useVirtualizer({ count, estimateSize, overscan, axis: 'horizontal' }));

		act(() => {
			result.current.scrollRef(el);
		});

		return { result, el };
	}

	it('lays items out along the horizontal axis', () => {
		const { result } = setupHorizontal(COUNT, { overscan: 0 });

		expect(result.current.totalSize).toBe(COUNT * COL_WIDTH);
		expect(result.current.scrollHeight).toBe(COUNT * COL_WIDTH); // legacy alias
		expect(result.current.virtualItems[0]).toMatchObject({ index: 0, start: 0, size: COL_WIDTH, end: COL_WIDTH });
		expect(result.current.virtualItems.map(v => v.index)).toEqual([0, 1, 2, 3, 4, 5]);
	});

	it('follows horizontal scrolling via scrollLeft', async () => {
		const { result, el } = setupHorizontal(COUNT, { overscan: 0 });

		await act(async () => {
			el.scrollLeft = 400;
			el.dispatchEvent(new Event('scroll'));
			await new Promise(res => setTimeout(res, 20));
		});

		// Window starts at index 10 (400 / 40), no overscan.
		expect(result.current.virtualItems[0].index).toBe(10);
		expect(result.current.virtualItems[0].start).toBe(400);
		expect(result.current.scrollOffset).toBe(400);
		expect(result.current.viewportSize).toBe(VIEWPORT);
	});

	it('scrollToIndex writes to scrollLeft', () => {
		const { result, el } = setupHorizontal(COUNT, { overscan: 0 });

		act(() => {
			result.current.scrollToIndex(10, { align: 'center' });
		});
		// Same math as the vertical axis: 10 * 40 - (200 - 40) / 2.
		expect(el.scrollLeft).toBe(10 * COL_WIDTH - (VIEWPORT - COL_WIDTH) / 2);
		expect(el.scrollTop).toBe(0); // untouched
	});

	it('measures column widths via inlineSize', () => {
		let resizeCallback: ResizeObserverCallback | undefined;
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					resizeCallback = cb;
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result } = setupHorizontal(5, { estimateSize: () => 40, overscan: 0 });
		expect(result.current.totalSize).toBe(200);

		const colEl = document.createElement('div');
		act(() => {
			result.current.getMeasureRef(0)(colEl);
		});
		act(() => {
			resizeCallback!([{ borderBoxSize: [{ inlineSize: 120, blockSize: 40 }] } as unknown as ResizeObserverEntry], {} as ResizeObserver);
		});

		// inlineSize (width) is the measured size on the horizontal axis; blockSize must be ignored.
		expect(result.current.totalSize).toBe(120 + 4 * 40);
		expect(result.current.virtualItems[1].start).toBe(120);

		vi.unstubAllGlobals();
	});

	it('scrollToIndex on the horizontal axis settles with target in viewport', async () => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(_cb: ResizeObserverCallback) {
					void _cb;
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result, el } = setupHorizontal(1000, { overscan: 0 });

		act(() => {
			result.current.scrollToIndex(500, { align: 'start' });
		});
		expect(el.scrollLeft).toBe(500 * COL_WIDTH);

		vi.unstubAllGlobals();
	});

	it('scrollToIndex settles with target in viewport after re-measurement', async () => {
		const callbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					callbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result, el } = setupHorizontal(1000, { overscan: 0 });

		act(() => {
			result.current.scrollToIndex(500, { align: 'start' });
		});
		expect(el.scrollLeft).toBe(500 * COL_WIDTH);

		// Report 120px real column widths vs the 40px estimate.
		act(() => {
			for (let i = 497; i <= 503; i++) {
				result.current.getMeasureRef(i)(document.createElement('div'));
			}
		});
		act(() => {
			for (const cb of callbacks) {
				cb(
					[{ borderBoxSize: [{ inlineSize: 120, blockSize: 40 }] } as unknown as ResizeObserverEntry],
					{} as ResizeObserver
				);
			}
		});

		await act(async () => {
			await new Promise(res => setTimeout(res, 300)); // Let the rAF settle chain flush.
		});

		// prefixSum(500) = 497*40 + 3*120 = 20240
		expect(el.scrollLeft).toBe(20240);
		expect(result.current.virtualItems.find(v => v.index === 500)?.start).toBe(el.scrollLeft);

		vi.unstubAllGlobals();
	});

	it('applies overscan on the horizontal axis', () => {
		const { result: withOverscan } = setupHorizontal(COUNT, { overscan: 5 });
		const { result: withoutOverscan } = setupHorizontal(COUNT, { overscan: 0 });

		expect(withOverscan.current.virtualItems.length).toBeGreaterThan(withoutOverscan.current.virtualItems.length);
	});

	it('recalculates the window when the container width changes', () => {
		const callbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					callbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const { result, el } = setupHorizontal(COUNT, { overscan: 0 });
		expect(result.current.virtualItems.map(v => v.index)).toEqual([0, 1, 2, 3, 4, 5]);

		// Widen the container to 400px: the only observer so far is the container one.
		Object.defineProperty(el, 'clientWidth', { value: 400, configurable: true });
		act(() => {
			callbacks[callbacks.length - 1](
				[{ borderBoxSize: [{ blockSize: 400 }] } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});

		expect(result.current.virtualItems.map(v => v.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

		vi.unstubAllGlobals();
	});

	it('warns in dev when headerHeight is set on the horizontal axis', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		renderHook(() => useVirtualizer({ count: 5, estimateSize: () => 40, headerHeight: 50, axis: 'horizontal' }));

		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0][0])).toContain('headerHeight');

		warn.mockRestore();
	});

	it('switching axis at runtime resets measurements and re-arms row refs', () => {
		const callbacks: ResizeObserverCallback[] = [];
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(cb: ResizeObserverCallback) {
					callbacks.push(cb);
				}
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);

		const el = createHorizontalElement(VIEWPORT);
		const { result, rerender } = renderHook(
			({ axis }: { axis: 'vertical' | 'horizontal' }) =>
				useVirtualizer({ count: 5, estimateSize: () => 40, overscan: 0, axis }),
			{ initialProps: { axis: 'vertical' as 'vertical' | 'horizontal' } }
		);

		act(() => {
			result.current.scrollRef(el);
		});
		const refBefore = result.current.getMeasureRef(0);

		// Measure row 0 as 100px tall on the vertical axis (callbacks[1] is the item observer).
		act(() => {
			result.current.getMeasureRef(0)(document.createElement('div'));
		});
		act(() => {
			callbacks[callbacks.length - 1](
				[{ borderBoxSize: [{ blockSize: 100 }] } as unknown as ResizeObserverEntry],
				{} as ResizeObserver
			);
		});
		expect(result.current.totalSize).toBe(100 + 4 * 40);

		rerender({ axis: 'horizontal' });

		// Heights measured on the vertical axis are meaningless as widths: back to estimates.
		expect(result.current.totalSize).toBe(5 * 40);
		// Cleared ref cache changes ref identities, so React re-attaches every row ref.
		expect(result.current.getMeasureRef(0)).not.toBe(refBefore);

		vi.unstubAllGlobals();
	});
});
