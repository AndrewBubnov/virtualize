import { useEffect, useState } from 'react';

export const LIST_MIN = 1000;
export const LIST_MAX = 500_000;
export const LIST_MAX_MOBILE = 100_000;
export const LIST_STEP = 1000;
export const LIST_DEFAULT = 100_000;

export const HORIZONTAL_MIN = 1000;
export const HORIZONTAL_MAX = 100_000;
export const HORIZONTAL_MAX_MOBILE = 20_000;
export const HORIZONTAL_STEP = 1000;
export const HORIZONTAL_DEFAULT = 10_000;

export const TABLE_MIN = 1000;
export const TABLE_MAX = 100_000;
export const TABLE_MAX_MOBILE = 20_000;
export const TABLE_STEP = 1000;
export const TABLE_DEFAULT = 20_000;

const MOBILE_QUERY = '(max-width: 900px)';

export const formatCount = (value: number) => value.toLocaleString('en-US').replace(/,/g, ' ');

export const useIsMobile = () => {
	const [isMobile, setIsMobile] = useState(
		() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches
	);
	useEffect(() => {
		const query = window.matchMedia(MOBILE_QUERY);
		const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
		query.addEventListener('change', onChange);
		return () => query.removeEventListener('change', onChange);
	}, []);
	return isMobile;
};

type CountSliderProps = {
	min: number;
	max: number;
	step: number;
	value: number;
	onCommit: (value: number) => void;
};

export const CountSlider = ({ min, max, step, value, onCommit }: CountSliderProps) => {
	const [draft, setDraft] = useState(value);
	useEffect(() => {
		setDraft(Math.min(value, max));
	}, [value, max]);
	const commit = () => {
		const next = Math.min(draft, max);
		if (next !== value) onCommit(next);
		else setDraft(next);
	};
	return (
		<div className="slider-row">
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={Math.min(draft, max)}
				onChange={e => setDraft(Number(e.target.value))}
				onPointerUp={commit}
				onKeyUp={commit}
				onBlur={commit}
			/>
			<strong>{formatCount(Math.min(draft, max))}</strong>
		</div>
	);
};
