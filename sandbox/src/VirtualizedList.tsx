import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useVirtualizer } from 'clear-virtualizer';
import type { ScrollAlign } from 'clear-virtualizer';
import { ScrollToForm } from './ScrollToForm';

export type VirtualizedListProps = {
	count: number;
	renderItem: (index: number) => ReactNode;
	height: CSSProperties['height'];
	estimateSize?: (index: number) => number;
	overscan?: number;
};

export const VirtualizedList = ({ count, renderItem, height, overscan, estimateSize }: VirtualizedListProps) => {
	const { virtualItems, scrollHeight, scrollOffset, viewportSize, scrollRef, getMeasureRef, scrollToIndex } =
		useVirtualizer({
			count,
			estimateSize,
			overscan,
		});
	const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);

	// Await the jump promise, keep the target row highlighted for a moment.
	const jump = async (index: number, align: ScrollAlign) => {
		setHighlightedIndex(index);
		await scrollToIndex(index, { align });
		window.setTimeout(() => {
			setHighlightedIndex(current => (current === index ? null : current));
		}, 1500);
	};

	const distanceToEnd = Math.max(0, Math.round(scrollHeight - scrollOffset - viewportSize));

	return (
		<>
			<div ref={scrollRef} className="scroll-box" style={{ height, lineHeight: 1.5 }}>
				<div className="scroll-box-inner" style={{ height: scrollHeight }}>
					{virtualItems.map(item => (
						<div
							key={item.index}
							ref={getMeasureRef(item.index)}
							style={{
								position: 'absolute',
								top: 0,
								left: 0,
								width: '100%',
								transform: `translateY(${item.start}px)`,
								backgroundColor: item.index === highlightedIndex ? 'rgba(99, 102, 241, 0.18)' : undefined,
							}}
						>
							{renderItem(item.index)}
						</div>
					))}
				</div>
			</div>
			<div className="scroll-readout">
				scrollOffset: {Math.round(scrollOffset)}px · viewport: {viewportSize}px · to end: {distanceToEnd}px
			</div>
			<ScrollToForm count={count} onJump={jump} />
		</>
	);
};
