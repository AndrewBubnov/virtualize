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
export declare class VirtualizerEngine {
    private count;
    private estimateSize?;
    private overscan;
    private headerOffset;
    private horizontal;
    private tree;
    private scrollOffset;
    private forcedRange;
    private pendingTarget;
    private settleResolve;
    private element;
    private scrollRaf;
    private tickRaf;
    private settleFrames;
    private quietFrames;
    private treeVersion;
    private versionAtJump;
    private itemObservers;
    private containerObserver;
    private headerWarned;
    private listeners;
    private version;
    private builtVersion;
    private snapshot;
    constructor(options: EngineOptions);
    /** React-style subscription. `getSnapshot` rebuilds lazily, so listeners can
     * re-render through any store-compatible primitive. */
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => VirtualizerSnapshot;
    /** Bump the snapshot version without notifying: used when options change
     * during a render pass — the in-flight render already reads fresh state via
     * getSnapshot, and notifying listeners mid-render would be a setState-during-
     * render violation for adapters. */
    private invalidate;
    private notify;
    /** Update options between renders. Partial: omitted fields keep their
     * current value, so direct core users can call `setOptions({ count })`
     * without repeating the rest. Count growth keeps real measurements for
     * the overlapping range: rebuilding from estimates alone leaves rows
     * mispositioned (overlapping) because ResizeObserver does not refire for
     * elements whose size did not change. An axis switch discards everything:
     * sizes measured on the old axis (heights vs widths) are meaningless on the
     * new one — the adapter must also drop cached element refs so items are
     * re-attached and measured afresh. */
    setOptions(next: Partial<EngineOptions>): void;
    /** Record the scroll container (from a ref callback). Reads the current
     * scroll offset so a re-attach resumes from where the browser is. */
    attach(element: HTMLElement | null): void;
    /** Subscribe to the DOM: the container's scroll event, its size changes, and
     * re-observation of every registered item (a fresh connect gets new
     * ResizeObservers — sizes may have changed while disconnected). */
    connect(): void;
    /** Unsubscribe from the DOM. Registered items stay in the registry so a
     * later connect() re-observes them. */
    disconnect(): void;
    /** Start observing an item element. Called by adapters from their element
     * ref callbacks; `releaseItem` is the counterpart for unmounts. Re-registering
     * the same element is a no-op (the existing observer keeps watching it). */
    measureItem(index: number, element: HTMLElement): void;
    /** Create a fresh ResizeObserver for an item. Used both for new
     * registrations and for re-connecting: a disconnect() that lands between
     * observe() and the observer's first delivery cancels that callback, so a
     * re-connect must re-observe (with a new observer) rather than trust the
     * previous one. */
    private freshObserve;
    releaseItem(index: number): void;
    /** Imperative scroll to an item. Out-of-range indexes are a silent no-op.
     * The returned promise resolves when the jump settles — including when a
     * user scroll cancels it, a newer jump supersedes it, the settle times
     * out, or the engine disconnects mid-jump — so awaiting it never hangs.
     * Out-of-range indexes and jumps with no scroll element attached resolve
     * immediately. */
    scrollToIndex(index: number, options?: {
        align?: ScrollAlign;
    }): Promise<void>;
    private resolveSettle;
    private jumpToIndex;
    private releaseSettle;
    private scheduleTick;
    private handleScroll;
    private computeSnapshot;
}
