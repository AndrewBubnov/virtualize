import { useState } from 'react';
import type { ScrollAlign } from 'clear-virtualizer';

type ScrollToFormProps = {
	count: number;
	onJump: (index: number, align: ScrollAlign) => Promise<void>;
	label?: string;
};

export const ScrollToForm = ({ count, onJump, label = 'Go to row' }: ScrollToFormProps) => {
	const [raw, setRaw] = useState('');
	const [align, setAlign] = useState<ScrollAlign>('start');
	const [status, setStatus] = useState<string | null>(null);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		const parsed = Number.parseInt(raw, 10);
		if (Number.isNaN(parsed)) return;
		// Human-friendly 1-based row number → 0-based index, clamped into range.
		const index = Math.min(Math.max(parsed - 1, 0), Math.max(count - 1, 0));
		const startedAt = performance.now();
		setStatus(`Jumping to ${label.toLowerCase()} ${parsed}…`);
		// The promise resolves once the jump has settled (or was cancelled /
		// superseded) — exactly when the target row is in place.
		await onJump(index, align);
		setStatus(`Jump finished in ${Math.round(performance.now() - startedAt)} ms`);
	};

	return (
		<form className="goto-form" onSubmit={submit}>
			<label>
				{label}
				<input
					type="number"
					min={1}
					max={count}
					step={1}
					value={raw}
					placeholder={`1 – ${count.toLocaleString('en-US').replace(/,/g, ' ')}`}
					onChange={e => setRaw(e.target.value)}
				/>
			</label>
			<label>
				Align
				<select value={align} onChange={e => setAlign(e.target.value as ScrollAlign)}>
					<option value="start">start</option>
					<option value="center">center</option>
					<option value="end">end</option>
				</select>
			</label>
			<div className="goto-status-wrap">
				<button type="submit">Scroll</button>
				{status && <span aria-live="polite">{status}</span>}
			</div>
		</form>
	);
};
