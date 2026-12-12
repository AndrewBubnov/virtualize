export declare class FenwickTree {
    private tree;
    private sizes;
    private n;
    private logn;
    constructor(sizes: Float64Array);
    /** New tree at a different count: overlapping leaf sizes carry over
     * unchanged, indices beyond the previous count are filled by `fill`. */
    withCount(count: number, fill: (index: number) => number): FenwickTree;
    update(i: number, delta: number): void;
    prefixSum(i: number): number;
    total(): number;
    findByPrefixSum(target: number): number;
}
