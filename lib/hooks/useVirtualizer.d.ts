export type VirtualItem = {
    index: number;
    start: number;
    size: number;
    end: number;
};
export type Options = {
    count: number;
    estimateSize?: (index: number) => number;
    overscan?: number;
    /** Height in px of a sticky header overlaying the top of the scroll container. Excluded from the visible window. Vertical axis only. */
    headerHeight?: number;
    /** Scroll direction. Items are laid out along this axis: 'vertical' positions rows with translateY, 'horizontal' columns with translateX. Default 'vertical'. */
    axis?: 'vertical' | 'horizontal';
};
export type ScrollAlign = 'start' | 'center' | 'end';
export declare function useVirtualizer({ count, estimateSize, overscan, headerHeight, axis, }: Options): {
    virtualItems: VirtualItem[];
    scrollHeight: number;
    totalSize: number;
    scrollToIndex: (index: number, options?: {
        align?: ScrollAlign;
    }) => void;
    scrollRef: (element: HTMLElement | null) => void;
    getMeasureRef: (index: number) => (el: HTMLElement | null) => void;
};
