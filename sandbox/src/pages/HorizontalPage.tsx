import { useState } from 'react';
import { useVirtualizer } from 'clear-virtualizer';
import { listBodies } from '../data';
import { ScrollToForm } from '../ScrollToForm';
import {
	CountSlider,
	HORIZONTAL_DEFAULT,
	HORIZONTAL_MAX,
	HORIZONTAL_MAX_MOBILE,
	HORIZONTAL_MIN,
	HORIZONTAL_STEP,
	formatCount,
	useIsMobile,
} from '../shared';

export const HorizontalPage = () => {
	const isMobile = useIsMobile();
	const horizontalMax = isMobile ? HORIZONTAL_MAX_MOBILE : HORIZONTAL_MAX;
	const [count, setCount] = useState(HORIZONTAL_DEFAULT);
	const effectiveCount = Math.min(count, horizontalMax);

	const { virtualItems, totalSize, scrollOffset, viewportSize, scrollRef, getMeasureRef, scrollToIndex } = useVirtualizer({
		count: effectiveCount,
		estimateSize: () => 260,
		overscan: 5,
		axis: 'horizontal',
	});

	return (
		<section className="demo-panel">
			<h2>Horizontal example</h2>
			<p className="demo-desc">
				The same hook with <i>axis: 'horizontal'</i>: columns are measured by their natural width
				(ResizeObserver, <i>inlineSize</i>), positioned with <i>transform: translateX(...)</i>, and the spacer
				takes <i>width: totalSize</i>. No fixed column widths anywhere; <i>scrollToIndex</i> writes to{' '}
				<i>scrollLeft</i>. Texts have different lengths, so every column gets its own width — the estimate
				(260px) is intentionally off to show the measurement kick in.
			</p>
			<label>
				Columns: <strong>{formatCount(effectiveCount)}</strong>
				<CountSlider
					min={HORIZONTAL_MIN}
					max={horizontalMax}
					step={HORIZONTAL_STEP}
					value={effectiveCount}
					onCommit={setCount}
				/>
			</label>
			<div ref={scrollRef} className="scroll-box scroll-box-horizontal" style={{ height: 260 }}>
				<div className="scroll-box-inner" style={{ width: totalSize, height: '100%' }}>
					{virtualItems.map(item => (
						<div
							key={item.index}
							ref={getMeasureRef(item.index)}
							style={{
								position: 'absolute',
								top: 0,
								left: 0,
								height: '100%',
								transform: `translateX(${item.start}px)`,
							}}
						>
							<div className="vcols-col">
								<strong>#{item.index + 1}</strong> {listBodies[item.index % listBodies.length]}
							</div>
						</div>
					))}
				</div>
			</div>
			<div className="scroll-readout">
				scrollOffset: {Math.round(scrollOffset)}px · viewport: {viewportSize}px · to end:{' '}
				{Math.max(0, Math.round(totalSize - scrollOffset - viewportSize))}px
			</div>
			<ScrollToForm
				label="Go to column"
				count={effectiveCount}
				onJump={(index, align) => scrollToIndex(index, { align })}
			/>
		</section>
	);
};
