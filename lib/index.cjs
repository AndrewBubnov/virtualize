"use strict";
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => {
  __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  return value;
};
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
const react = require("react");
class FenwickTree {
  constructor(sizes) {
    __publicField(this, "tree");
    // Leaf sizes, kept in sync by update(): they make a count resize an O(n)
    // copy of the overlapping range instead of re-deriving every leaf from
    // the old tree with O(log n) prefix sums.
    __publicField(this, "sizes");
    __publicField(this, "n");
    __publicField(this, "logn");
    this.sizes = sizes;
    this.n = sizes.length;
    this.tree = new Float64Array(this.n + 1);
    for (let i = 0; i < this.n; i++)
      this.tree[i + 1] = sizes[i];
    for (let x = 1; x <= this.n; x++) {
      const parent = x + (x & -x);
      if (parent <= this.n)
        this.tree[parent] += this.tree[x];
    }
    this.logn = this.n > 0 ? Math.floor(Math.log2(this.n)) : 0;
  }
  /** New tree at a different count: overlapping leaf sizes carry over
   * unchanged, indices beyond the previous count are filled by `fill`. */
  withCount(count, fill) {
    const keep = Math.min(count, this.n);
    const sizes = new Float64Array(count);
    sizes.set(this.sizes.subarray(0, keep));
    for (let i = keep; i < count; i++)
      sizes[i] = fill(i);
    return new FenwickTree(sizes);
  }
  update(i, delta) {
    this.sizes[i] += delta;
    for (let x = i + 1; x <= this.n; x += x & -x)
      this.tree[x] += delta;
  }
  prefixSum(i) {
    let sum = 0;
    for (let x = i; x > 0; x -= x & -x)
      sum += this.tree[x];
    return sum;
  }
  total() {
    return this.prefixSum(this.n);
  }
  findByPrefixSum(target) {
    let pos = 0;
    let remaining = target;
    const EPS = 1e-6;
    for (let pw = 1 << this.logn; pw > 0; pw >>= 1) {
      const next = pos + pw;
      if (next <= this.n && this.tree[next] <= remaining + EPS) {
        pos = next;
        remaining -= this.tree[next];
      }
    }
    return pos;
  }
}
const DEFAULT_OVERSCAN = 3;
const SCROLL_CONVERGED_THRESHOLD = 0.5;
const SETTLE_QUIET_FRAMES = 3;
const SETTLE_MAX_FRAMES = 180;
const SETTLE_WINDOW = 40;
const DEFAULT_SIZE = 24;
const SAFE_MAX_HEIGHT = 15e6;
const getScale = (logicalTotal) => {
  if (logicalTotal <= SAFE_MAX_HEIGHT)
    return { scale: 1, physicalTotal: logicalTotal };
  return { scale: SAFE_MAX_HEIGHT / logicalTotal, physicalTotal: SAFE_MAX_HEIGHT };
};
const getFenwickTree = (count, estimateSize) => {
  const sizes = new Float64Array(count);
  for (let i = 0; i < count; i++)
    sizes[i] = estimateSize?.(i) || DEFAULT_SIZE;
  return new FenwickTree(sizes);
};
const resizeFenwickTree = (tree, count, estimateSize) => tree.withCount(count, (i) => estimateSize?.(i) || DEFAULT_SIZE);
const classifySettleScroll = (scrollOffset, targetScrollOffset, version, baseVersion) => {
  if (Math.abs(scrollOffset - targetScrollOffset) <= SCROLL_CONVERGED_THRESHOLD)
    return "converged";
  return version !== baseVersion ? "stale-tree" : "user";
};
const getViewportRange = (tree, logicalScrollOffset, containerSize, scale, overscanValue, countValue) => {
  const viewportStart = tree.findByPrefixSum(logicalScrollOffset);
  const viewportEnd = tree.findByPrefixSum(logicalScrollOffset + containerSize / scale);
  return {
    startIndex: Math.max(viewportStart - overscanValue, 0),
    endIndex: Math.min(viewportEnd + overscanValue + 1, countValue),
    viewportStart,
    viewportEnd
  };
};
const computeTargetScrollOffset = (tree, index, align, containerSize, scale, count, headerSize = 0) => {
  const targetIndex = Math.max(0, Math.min(index, count - 1));
  const targetOffset = tree.prefixSum(targetIndex);
  const itemLogicalSize = tree.prefixSum(targetIndex + 1) - targetOffset;
  const visibleSize = Math.max(containerSize - headerSize, 0);
  let logicalScrollOffset;
  switch (align) {
    case "center":
      logicalScrollOffset = targetOffset + (itemLogicalSize - visibleSize / scale) / 2;
      break;
    case "end":
      logicalScrollOffset = targetOffset + itemLogicalSize - visibleSize / scale;
      break;
    default:
      logicalScrollOffset = targetOffset;
  }
  return {
    targetScrollOffset: Math.round(Math.max(0, logicalScrollOffset * scale - headerSize)),
    logicalScrollOffset
  };
};
const scrollOffsetOf = (el, horizontal) => horizontal ? el.scrollLeft : el.scrollTop;
const writeScrollOffset = (el, value, horizontal) => {
  if (horizontal)
    el.scrollLeft = value;
  else
    el.scrollTop = value;
};
const containerSizeOf = (el, horizontal) => horizontal ? el.clientWidth : el.clientHeight;
class VirtualizerEngine {
  constructor(options) {
    __publicField(this, "count");
    __publicField(this, "estimateSize");
    __publicField(this, "overscan");
    __publicField(this, "headerOffset");
    __publicField(this, "horizontal");
    __publicField(this, "tree");
    __publicField(this, "scrollOffset", 0);
    __publicField(this, "forcedRange", null);
    __publicField(this, "pendingTarget", null);
    __publicField(this, "settleResolve", null);
    __publicField(this, "element", null);
    __publicField(this, "scrollRaf", null);
    __publicField(this, "tickRaf", null);
    __publicField(this, "settleFrames", 0);
    __publicField(this, "quietFrames", 0);
    __publicField(this, "treeVersion", 0);
    __publicField(this, "versionAtJump", 0);
    __publicField(this, "itemObservers", /* @__PURE__ */ new Map());
    __publicField(this, "containerObserver", null);
    __publicField(this, "headerWarned", false);
    __publicField(this, "listeners", /* @__PURE__ */ new Set());
    __publicField(this, "version", 0);
    __publicField(this, "builtVersion", -1);
    __publicField(this, "snapshot", { virtualItems: [], scrollHeight: 0, totalSize: 0, scrollOffset: 0, viewportSize: 0 });
    /** React-style subscription. `getSnapshot` rebuilds lazily, so listeners can
     * re-render through any store-compatible primitive. */
    __publicField(this, "subscribe", (listener) => {
      this.listeners.add(listener);
      return () => {
        this.listeners.delete(listener);
      };
    });
    __publicField(this, "getSnapshot", () => {
      if (this.builtVersion !== this.version) {
        this.snapshot = this.computeSnapshot(this.scrollOffset);
        this.builtVersion = this.version;
      }
      return this.snapshot;
    });
    __publicField(this, "handleScroll", () => {
      if (this.scrollRaf !== null)
        cancelAnimationFrame(this.scrollRaf);
      this.scrollRaf = requestAnimationFrame(() => {
        this.scrollRaf = null;
        const el = this.element;
        const tree = this.tree;
        if (!el || !tree)
          return;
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
          if (kind === "user") {
            this.releaseSettle(currentOffset);
            return;
          }
          if (kind === "stale-tree")
            this.versionAtJump = this.treeVersion;
        }
        this.scrollOffset = currentOffset;
        this.notify();
      });
    });
    this.count = options.count;
    this.estimateSize = options.estimateSize;
    this.overscan = options.overscan ?? DEFAULT_OVERSCAN;
    this.horizontal = (options.axis ?? "vertical") === "horizontal";
    this.headerOffset = this.horizontal ? 0 : Math.max(options.headerHeight ?? 0, 0);
    this.tree = getFenwickTree(this.count, this.estimateSize);
  }
  /** Bump the snapshot version without notifying: used when options change
   * during a render pass — the in-flight render already reads fresh state via
   * getSnapshot, and notifying listeners mid-render would be a setState-during-
   * render violation for adapters. */
  invalidate() {
    this.version += 1;
  }
  notify() {
    this.version += 1;
    for (const listener of Array.from(this.listeners))
      listener();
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
  setOptions(next) {
    const count = next.count ?? this.count;
    const estimateSize = next.estimateSize ?? this.estimateSize;
    const overscan = next.overscan ?? this.overscan;
    const headerHeight = next.headerHeight ?? (this.horizontal ? 0 : this.headerOffset);
    const axis = next.axis ?? (this.horizontal ? "horizontal" : "vertical");
    const horizontal = axis === "horizontal";
    const headerOffset = horizontal ? 0 : Math.max(headerHeight, 0);
    if (count === this.count && overscan === this.overscan && headerOffset === this.headerOffset && horizontal === this.horizontal)
      return;
    if (this.horizontal !== horizontal) {
      this.tree = getFenwickTree(count, estimateSize);
      this.itemObservers.forEach((entry) => entry.observer.disconnect());
      this.itemObservers.clear();
    } else if (this.count !== count) {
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
  attach(element) {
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
      el.addEventListener("scroll", this.handleScroll, { passive: true });
      if (typeof ResizeObserver !== "undefined") {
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
    if (this.pendingTarget)
      this.scheduleTick();
  }
  /** Unsubscribe from the DOM. Registered items stay in the registry so a
   * later connect() re-observes them. */
  disconnect() {
    if (this.scrollRaf !== null)
      cancelAnimationFrame(this.scrollRaf);
    if (this.tickRaf !== null)
      cancelAnimationFrame(this.tickRaf);
    this.scrollRaf = null;
    this.tickRaf = null;
    this.resolveSettle();
    const el = this.element;
    el?.removeEventListener("scroll", this.handleScroll);
    this.containerObserver?.disconnect();
    this.containerObserver = null;
    this.itemObservers.forEach((entry) => entry.observer.disconnect());
  }
  /** Start observing an item element. Called by adapters from their element
   * ref callbacks; `releaseItem` is the counterpart for unmounts. Re-registering
   * the same element is a no-op (the existing observer keeps watching it). */
  measureItem(index, element) {
    if (typeof ResizeObserver === "undefined")
      return;
    const existing = this.itemObservers.get(index);
    if (existing && existing.element === element)
      return;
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
  freshObserve(index, element) {
    if (typeof ResizeObserver === "undefined")
      return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.borderBoxSize?.[0];
      const measuredSize = this.horizontal ? box?.inlineSize ?? entry?.contentRect?.width : box?.blockSize ?? entry?.contentRect?.height;
      if (measuredSize == null || !this.tree)
        return;
      const tree = this.tree;
      const { scale } = getScale(tree.total());
      const logicalSize = measuredSize / scale;
      const prevSize = tree.prefixSum(index + 1) - tree.prefixSum(index);
      if (Math.abs(prevSize - logicalSize) < 0.5)
        return;
      tree.update(index, logicalSize - prevSize);
      this.treeVersion += 1;
      this.notify();
    });
    observer.observe(element);
    this.itemObservers.set(index, { observer, element });
  }
  releaseItem(index) {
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
  scrollToIndex(index, options) {
    if (index < 0 || index >= this.count)
      return Promise.resolve();
    if (!this.element)
      return Promise.resolve();
    return this.jumpToIndex(index, options?.align ?? "start");
  }
  resolveSettle() {
    const resolve = this.settleResolve;
    this.settleResolve = null;
    resolve?.();
  }
  jumpToIndex(index, align) {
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
    this.resolveSettle();
    const settled = new Promise((resolve) => {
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
  releaseSettle(scrollOffset) {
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
  scheduleTick() {
    if (this.tickRaf !== null)
      return;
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
      if (kind === "user") {
        this.releaseSettle(currentOffset);
        return;
      }
      if (kind === "stale-tree") {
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
  computeSnapshot(physicalScrollOffset) {
    const el = this.element;
    const tree = this.tree;
    const count = this.count;
    if (!el || count === 0 || !tree)
      return { virtualItems: [], scrollHeight: 0, totalSize: 0, scrollOffset: 0, viewportSize: 0 };
    const containerSize = containerSizeOf(el, this.horizontal);
    const logicalTotal = tree.total();
    const { scale, physicalTotal } = getScale(logicalTotal);
    const visibleSize = Math.max(containerSize - this.headerOffset, 0);
    const pendingTarget = this.pendingTarget;
    let logicalScrollOffset;
    let effectiveScrollOffset;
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
    let startIndex;
    let endIndex;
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
    const startOffsetPhysical = (pendingTarget !== null ? logicalScrollOffset * scale : physicalScrollOffset + this.headerOffset) + (startOffsetLogical - logicalScrollOffset) * scale;
    const virtualItems = [];
    let offset = startOffsetPhysical;
    for (let i = startIndex; i < endIndex; i++) {
      const size = (tree.prefixSum(i + 1) - tree.prefixSum(i)) * scale;
      virtualItems.push({ index: i, start: offset, size, end: offset + size });
      offset += size;
    }
    return { virtualItems, scrollHeight: physicalTotal, totalSize: physicalTotal, scrollOffset: effectiveScrollOffset, viewportSize: containerSize };
  }
}
function useVirtualizer({
  count,
  estimateSize,
  overscan = DEFAULT_OVERSCAN,
  headerHeight = 0,
  axis = "vertical"
}) {
  const engineRef = react.useRef(null);
  if (!engineRef.current)
    engineRef.current = new VirtualizerEngine({ count, estimateSize, overscan, headerHeight, axis });
  const engine = engineRef.current;
  const [scrollElement, setScrollElement] = react.useState(null);
  const refCacheRef = react.useRef(/* @__PURE__ */ new Map());
  const prevAxisRef = react.useRef(axis);
  if (prevAxisRef.current !== axis) {
    refCacheRef.current.clear();
    prevAxisRef.current = axis;
  }
  engine.setOptions({ count, estimateSize, overscan, headerHeight, axis });
  const snapshot = react.useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  const measureElement = react.useCallback(
    (element, index) => {
      if (!element)
        engine.releaseItem(index);
      else
        engine.measureItem(index, element);
    },
    [engine]
  );
  const getMeasureRef = react.useCallback(
    (index) => {
      let fn = refCacheRef.current.get(index);
      if (!fn) {
        fn = (el) => {
          measureElement(el, index);
          if (el === null)
            refCacheRef.current.delete(index);
        };
        refCacheRef.current.set(index, fn);
      }
      return fn;
    },
    [measureElement]
  );
  const scrollRef = react.useCallback(
    (element) => {
      engine.attach(element);
      setScrollElement(element);
    },
    [engine]
  );
  react.useEffect(() => {
    engine.connect();
    return () => engine.disconnect();
  }, [engine, scrollElement]);
  const scrollToIndex = react.useCallback(
    (index, options) => engine.scrollToIndex(index, options),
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
    getMeasureRef
  };
}
exports.useVirtualizer = useVirtualizer;
