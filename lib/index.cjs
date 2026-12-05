"use strict";
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => {
  __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
  return value;
};
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
const react = require("react");
const useLatest = (value) => {
  const ref = react.useRef(value);
  react.useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
};
class FenwickTree {
  constructor(sizes) {
    __publicField(this, "tree");
    __publicField(this, "n");
    __publicField(this, "logn");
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
  update(i, delta) {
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
function useVirtualizer({
  count,
  estimateSize,
  overscan = DEFAULT_OVERSCAN,
  headerHeight = 0,
  axis = "vertical"
}) {
  const horizontal = axis === "horizontal";
  const headerOffset = horizontal ? 0 : Math.max(headerHeight, 0);
  react.useRef(false);
  const [scrollOffset, setScrollOffset] = react.useState({ value: 0 });
  const [forcedRange, setForcedRange] = react.useState(null);
  const scrollElementRef = react.useRef(null);
  const [scrollElement, setScrollElement] = react.useState(null);
  const rafRef = react.useRef(null);
  const observersRef = react.useRef(/* @__PURE__ */ new Map());
  const containerObserverRef = react.useRef(null);
  const prevCountRef = react.useRef(count);
  const prevAxisRef = react.useRef(axis);
  const fenwickRef = react.useRef(null);
  const refCacheRef = react.useRef(/* @__PURE__ */ new Map());
  const countRef = useLatest(count);
  const overscanRef = useLatest(overscan);
  const pendingTargetRef = react.useRef(null);
  const tickRafRef = react.useRef(null);
  const settleFramesRef = react.useRef(0);
  const quietFramesRef = react.useRef(0);
  const treeVersionRef = react.useRef(0);
  const versionAtJumpRef = react.useRef(0);
  if (fenwickRef.current === null || !fenwickRef.current.total())
    fenwickRef.current = getFenwickTree(count, estimateSize);
  if (prevAxisRef.current !== axis) {
    fenwickRef.current = getFenwickTree(count, estimateSize);
    prevCountRef.current = count;
    refCacheRef.current.clear();
    observersRef.current.forEach((entry) => entry.observer.disconnect());
    observersRef.current.clear();
    prevAxisRef.current = axis;
  }
  if (prevCountRef.current !== count) {
    const prevTree = fenwickRef.current;
    const prevCount = prevCountRef.current;
    const nextTree = getFenwickTree(count, estimateSize);
    if (prevTree && prevCount > 0) {
      const keep = Math.min(prevCount, count);
      for (let i = 0; i < keep; i++) {
        const delta = prevTree.prefixSum(i + 1) - prevTree.prefixSum(i) - (nextTree.prefixSum(i + 1) - nextTree.prefixSum(i));
        if (delta !== 0)
          nextTree.update(i, delta);
      }
    }
    fenwickRef.current = nextTree;
    prevCountRef.current = count;
  }
  const computeItems = react.useCallback(
    (physicalScrollOffset) => {
      const el = scrollElementRef.current;
      const tree = fenwickRef.current;
      if (!el || count === 0 || !tree)
        return { virtualItems: [], scrollHeight: 0, totalSize: 0 };
      const containerSize = containerSizeOf(el, horizontal);
      const logicalTotal = tree.total();
      const { scale, physicalTotal } = getScale(logicalTotal);
      const visibleSize = Math.max(containerSize - headerOffset, 0);
      const pendingTarget = pendingTargetRef.current;
      let logicalScrollOffset;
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
      let startIndex;
      let endIndex;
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
      const startOffsetPhysical = (pendingTarget !== null ? logicalScrollOffset * scale : physicalScrollOffset + headerOffset) + (startOffsetLogical - logicalScrollOffset) * scale;
      const virtualItems2 = [];
      let offset = startOffsetPhysical;
      for (let i = startIndex; i < endIndex; i++) {
        const size = (tree.prefixSum(i + 1) - tree.prefixSum(i)) * scale;
        virtualItems2.push({ index: i, start: offset, size, end: offset + size });
        offset += size;
      }
      return { virtualItems: virtualItems2, scrollHeight: physicalTotal, totalSize: physicalTotal };
    },
    [count, forcedRange, overscan, headerOffset, horizontal]
  );
  const observeItem = react.useCallback((index, element) => {
    if (typeof ResizeObserver === "undefined")
      return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.borderBoxSize?.[0];
      const measuredSize = horizontal ? box?.inlineSize : box?.blockSize;
      if (measuredSize == null || !fenwickRef.current)
        return;
      const tree = fenwickRef.current;
      const { scale } = getScale(tree.total());
      const logicalSize = measuredSize / scale;
      const prevSize = tree.prefixSum(index + 1) - tree.prefixSum(index);
      if (Math.abs(prevSize - logicalSize) < 0.5)
        return;
      tree.update(index, logicalSize - prevSize);
      treeVersionRef.current += 1;
      setScrollOffset((prevState) => ({ ...prevState }));
    });
    observer.observe(element);
    observersRef.current.set(index, { observer, element });
  }, [horizontal]);
  const measureElement = react.useCallback(
    (element, index) => {
      if (!element) {
        const entry = observersRef.current.get(index);
        if (entry) {
          entry.observer.disconnect();
          observersRef.current.delete(index);
        }
        return;
      }
      const existing = observersRef.current.get(index);
      if (existing && existing.element === element)
        return;
      if (existing) {
        existing.observer.disconnect();
        observersRef.current.delete(index);
      }
      observeItem(index, element);
    },
    [observeItem]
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
  const releaseSettle = react.useCallback((scrollOffset2) => {
    if (tickRafRef.current !== null) {
      cancelAnimationFrame(tickRafRef.current);
      tickRafRef.current = null;
    }
    pendingTargetRef.current = null;
    setForcedRange(null);
    setScrollOffset({ value: scrollOffset2 });
  }, []);
  const scheduleTick = react.useCallback(() => {
    if (tickRafRef.current !== null)
      return;
    tickRafRef.current = requestAnimationFrame(() => {
      tickRafRef.current = null;
      const el = scrollElementRef.current;
      const tree = fenwickRef.current;
      const pending = pendingTargetRef.current;
      if (!el || !tree || !pending)
        return;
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
      if (kind === "user") {
        releaseSettle(currentOffset);
        return;
      }
      if (kind === "stale-tree") {
        versionAtJumpRef.current = treeVersionRef.current;
        quietFramesRef.current = 0;
        setScrollOffset((prevState) => ({ ...prevState }));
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
  const handleScroll = react.useCallback(() => {
    if (rafRef.current !== null)
      cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = scrollElementRef.current;
      const tree = fenwickRef.current;
      if (!el || !tree)
        return;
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
        if (kind === "user") {
          releaseSettle(currentOffset);
          return;
        }
        if (kind === "stale-tree")
          versionAtJumpRef.current = treeVersionRef.current;
      }
      setScrollOffset({ value: currentOffset });
    });
  }, [releaseSettle, countRef, headerOffset, horizontal]);
  const scrollRef = react.useCallback((element) => {
    scrollElementRef.current = element;
    setScrollElement(element);
    setScrollOffset(element ? { value: scrollOffsetOf(element, horizontal) } : { value: 0 });
  }, [horizontal]);
  react.useEffect(() => {
    const el = scrollElement;
    const itemObservers = observersRef.current;
    if (el) {
      el.addEventListener("scroll", handleScroll, { passive: true });
      if (typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(() => {
          setScrollOffset((prevState) => ({ ...prevState }));
        });
        observer.observe(el);
        containerObserverRef.current = observer;
      }
    }
    for (const [index, { element }] of Array.from(itemObservers))
      observeItem(index, element);
    return () => {
      if (rafRef.current !== null)
        cancelAnimationFrame(rafRef.current);
      if (tickRafRef.current !== null)
        cancelAnimationFrame(tickRafRef.current);
      el?.removeEventListener("scroll", handleScroll);
      containerObserverRef.current?.disconnect();
      containerObserverRef.current = null;
      itemObservers.forEach((entry) => entry.observer.disconnect());
    };
  }, [scrollElement, handleScroll, observeItem]);
  const { virtualItems, scrollHeight, totalSize } = react.useMemo(
    () => computeItems(scrollOffset.value),
    [computeItems, scrollOffset]
  );
  const jumpToIndex = react.useCallback(
    (index, align) => {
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
      setScrollOffset((prevState) => ({ ...prevState }));
      scheduleTick();
    },
    [count, scheduleTick]
  );
  const scrollToIndex = react.useCallback(
    (index, options) => {
      if (index < 0 || index >= count)
        return;
      jumpToIndex(index, options?.align ?? "start");
    },
    [count, jumpToIndex]
  );
  return { virtualItems: virtualItems ?? [], scrollHeight, totalSize, scrollToIndex, scrollRef, getMeasureRef };
}
exports.useVirtualizer = useVirtualizer;
