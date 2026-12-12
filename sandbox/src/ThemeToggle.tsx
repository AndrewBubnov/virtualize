import { useEffect, useState } from 'react';

const STORAGE_KEY = 'clear-virtualizer-color-scheme';

type Scheme = 'light' | 'dark';

const systemScheme = (): Scheme => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const storedScheme = (): Scheme | null => {
	const stored = window.localStorage.getItem(STORAGE_KEY);
	return stored === 'light' || stored === 'dark' ? stored : null;
};

const initialScheme = (): Scheme => {
	// index.html applies the theme pre-paint via data-theme; reuse it so the
	// icon matches the first rendered frame.
	const applied = document.documentElement.dataset.theme;
	if (applied === 'light' || applied === 'dark') return applied;
	return storedScheme() ?? systemScheme();
};

// Inline SVG icons (Feather-style paths): no icon dependency for two glyphs.
const MoonIcon = () => (
	<svg
		width="19"
		height="19"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
		aria-hidden="true"
	>
		<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
	</svg>
);

const SunIcon = () => (
	<svg
		width="19"
		height="19"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		strokeLinecap="round"
		strokeLinejoin="round"
		aria-hidden="true"
	>
		<circle cx="12" cy="12" r="4" />
		<path d="M12 2v2" />
		<path d="M12 20v2" />
		<path d="m4.93 4.93 1.41 1.41" />
		<path d="m17.66 17.66 1.41 1.41" />
		<path d="M2 12h2" />
		<path d="M20 12h2" />
		<path d="m6.34 17.66-1.41 1.41" />
		<path d="m19.07 4.93-1.41 1.41" />
	</svg>
);

export const ThemeToggle = () => {
	const [scheme, setScheme] = useState<Scheme>(initialScheme);
	const dark = scheme === 'dark';

	useEffect(() => {
		document.documentElement.dataset.theme = scheme;
	}, [scheme]);

	// Follow the OS scheme until the user makes an explicit choice.
	useEffect(() => {
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const onChange = (event: MediaQueryListEvent) => {
			if (storedScheme()) return;
			setScheme(event.matches ? 'dark' : 'light');
		};
		media.addEventListener('change', onChange);
		return () => media.removeEventListener('change', onChange);
	}, []);

	const label = `Switch to ${dark ? 'light' : 'dark'} theme`;

	return (
		<button
			type="button"
			className="sandbox-theme-toggle"
			onClick={() => {
				const next: Scheme = dark ? 'light' : 'dark';
				window.localStorage.setItem(STORAGE_KEY, next);
				setScheme(next);
			}}
			aria-label={label}
			title={label}
		>
			{dark ? <SunIcon /> : <MoonIcon />}
		</button>
	);
};
