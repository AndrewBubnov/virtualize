import { useState } from 'react';
import { VirtualizedList } from '../VirtualizedList';
import { listBodies } from '../data';
import { CountSlider, LIST_DEFAULT, LIST_MAX, LIST_MAX_MOBILE, LIST_MIN, LIST_STEP, formatCount, useIsMobile } from '../shared';

export const VerticalPage = () => {
	const isMobile = useIsMobile();
	const listMax = isMobile ? LIST_MAX_MOBILE : LIST_MAX;
	const [listCount, setListCount] = useState(LIST_DEFAULT);
	const effectiveListCount = Math.min(listCount, listMax);

	return (
		<section className="demo-panel">
			<h2>List example</h2>
			<p className="demo-desc">
				Plain virtualized list from the README: rows are positioned with <i>transform: translateY(...)</i> and
				measured through <i>getMeasureRef</i>. Texts have different lengths, so every row gets its own height.
			</p>
			<label>
				Rows: <strong>{formatCount(effectiveListCount)}</strong>
				<CountSlider
					min={LIST_MIN}
					max={listMax}
					step={LIST_STEP}
					value={effectiveListCount}
					onCommit={setListCount}
				/>
			</label>
			<VirtualizedList
				count={effectiveListCount}
				height={260}
				overscan={10}
				estimateSize={() => 44}
				renderItem={index => (
					<div className="vlist-row">
						<strong>#{index + 1}</strong> {listBodies[index % listBodies.length]}
					</div>
				)}
			/>
		</section>
	);
};
