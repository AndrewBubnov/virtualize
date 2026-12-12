import { FenwickTree } from './fenwickTree';
type SettleScroll = 'converged' | 'stale-tree' | 'user';
export declare const getScale: (logicalTotal: number) => {
    scale: number;
    physicalTotal: number;
};
export declare const getFenwickTree: (count: number, estimateSize?: ((index: number) => number) | undefined) => FenwickTree;
/** Resize a tree to a new count, preserving measured sizes for the
 * overlapping range: `estimateSize` runs only for indices that did not
 * exist before. O(count) — an array copy plus the BIT build. */
export declare const resizeFenwickTree: (tree: FenwickTree, count: number, estimateSize?: ((index: number) => number) | undefined) => FenwickTree;
export declare const classifySettleScroll: (scrollOffset: number, targetScrollOffset: number, version: number, baseVersion: number) => SettleScroll;
export declare const getViewportRange: (tree: FenwickTree, logicalScrollOffset: number, containerSize: number, scale: number, overscanValue: number, countValue: number) => {
    startIndex: number;
    endIndex: number;
    viewportStart: number;
    viewportEnd: number;
};
export declare const computeTargetScrollOffset: (tree: FenwickTree, index: number, align: 'start' | 'center' | 'end', containerSize: number, scale: number, count: number, headerSize?: number) => {
    targetScrollOffset: number;
    logicalScrollOffset: number;
};
export {};
