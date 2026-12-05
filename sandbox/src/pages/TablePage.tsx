import { useState } from 'react';
import { VirtualTable } from '../VirtualTable';
import {
	CountSlider,
	TABLE_DEFAULT,
	TABLE_MAX,
	TABLE_MAX_MOBILE,
	TABLE_MIN,
	TABLE_STEP,
	formatCount,
	useIsMobile,
} from '../shared';

export const TablePage = () => {
	const isMobile = useIsMobile();
	const tableMax = isMobile ? TABLE_MAX_MOBILE : TABLE_MAX;
	const [tableCount, setTableCount] = useState(TABLE_DEFAULT);
	const effectiveTableCount = Math.min(tableCount, tableMax);

	return (
		<section className="demo-panel">
			<h2>Table example</h2>
			<p className="demo-desc">
				Table with <i>@tanstack/react-table</i> and expandable rows. Column widths are set on header and body
				cells so columns stay aligned, the header stays fixed above and follows horizontal scroll. Click ▶ on
				any row — expanding changes its height and it gets re-measured automatically.
			</p>
			<label>
				Rows: <strong>{formatCount(effectiveTableCount)}</strong>
				<CountSlider
					min={TABLE_MIN}
					max={tableMax}
					step={TABLE_STEP}
					value={effectiveTableCount}
					onCommit={setTableCount}
				/>
			</label>
			<VirtualTable count={effectiveTableCount} />
		</section>
	);
};
