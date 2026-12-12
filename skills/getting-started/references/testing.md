# Testing code that uses `useVirtualizer`

Recipes verified against the hook's own test suite. Everything below runs in jsdom under Vitest; the same ideas translate to Jest + jsdom.

## Mock `requestAnimationFrame`

The hook throttles scroll handling and runs its settle loop in rAF frames. Map rAF onto timers so fake timers or awaited timeouts drive it:

```ts
beforeEach(() => {
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(cb, 0));
	vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});
```

## Mock `ResizeObserver`

Capture the callback in the constructor, fire it manually to report a measured size. Vertical items are measured by `blockSize` (height), horizontal ones by `inlineSize` (width).

```ts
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

// Fire a measurement of 80px for one observed element:
callbacks[callbacks.length - 1](
	[{ borderBoxSize: [{ blockSize: 80 }] } as unknown as ResizeObserverEntry],
	{} as ResizeObserver
);
```

Notes:

- The first observer created is the **container** observer (after `scrollRef(el)`); item observers appear as row refs attach.
- Entries without `borderBoxSize` (older Safari < 15.4) fall back to `contentRect` (`height`/`width`); entries with neither field are ignored safely — fire `[{ borderBoxSize: [{ inlineSize: w, blockSize: h }] }]` to cover both axes at once.
- A sub-pixel change (< 0.5px) is ignored by design; report different sizes.

## Set up the scroll element

The hook reads `clientHeight` (or `clientWidth` for `axis: 'horizontal'`) and `scrollTop`/`scrollLeft`. Plain `document.createElement('div')` needs them defined:

```ts
const el = document.createElement('div');
Object.defineProperty(el, 'clientHeight', { value: 600, configurable: true });
Object.defineProperty(el, 'scrollTop', { value: 0, writable: true, configurable: true });

const { result } = renderHook(() => useVirtualizer({ count: 100, estimateSize: () => 40 }));
act(() => {
	result.current.scrollRef(el);
});
```

## Drive scrolling

Dispatch a real scroll event, then let the rAF mock flush:

```ts
await act(async () => {
	el.scrollTop = 400;
	el.dispatchEvent(new Event('scroll'));
	await new Promise(res => setTimeout(res, 20));
});
expect(result.current.virtualItems[0].index).toBe(10);
```

## `scrollToIndex` is asynchronous

The jump lands immediately, but the settle loop corrects the position over several frames after re-measurement. Await ~300ms before asserting, and remember: dispatching a user scroll event during the settle cancels it — that is documented behavior, useful to test explicitly.

## SSR

Run the test file in a Node environment and assert the empty deterministic output:

```ts
/**
 * @vitest-environment node
 */
import { renderToString } from 'react-dom/server';

expect(typeof ResizeObserver).toBe('undefined');
const html = renderToString(<Probe count={100000} />);
expect(html).toContain('data-scroll-height="0"');
expect(html).toContain('data-item-count="0"');
```

## Housekeeping

There is no global state to reset between tests — all hook state lives in the component instance. Just `vi.unstubAllGlobals()` / `vi.useRealTimers()` in `afterEach` and unmount renders; the hook disconnects its observers on unmount.
