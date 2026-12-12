import { type EngineOptions, type ScrollAlign } from '../core';
export type { EngineOptions as Options, ScrollAlign, VirtualItem } from '../core';
export declare function useVirtualizer({ count, estimateSize, overscan, headerHeight, axis, }: EngineOptions): {
    virtualItems: import("../core").VirtualItem[];
    scrollHeight: number;
    totalSize: number;
    scrollOffset: number;
    viewportSize: number;
    scrollToIndex: (index: number, options?: {
        align?: ScrollAlign;
    }) => Promise<void>;
    scrollRef: (element: HTMLElement | null) => void;
    getMeasureRef: (index: number) => (el: HTMLElement | null) => void;
};
