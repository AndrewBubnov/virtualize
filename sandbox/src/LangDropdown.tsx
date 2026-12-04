import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SandboxLanguage } from './i18n';

// To add a language: add its resources in i18n.ts and one entry here.
const LANGUAGES: { value: SandboxLanguage; short: string }[] = [
	{ value: 'ru', short: 'Ру' },
	{ value: 'en', short: 'En' },
];

export const LangDropdown = () => {
	const { i18n } = useTranslation();
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const current = (i18n.resolvedLanguage ?? i18n.language) as SandboxLanguage;

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	}, [open ]);

	return (
		<div ref={rootRef} className="lang-dropdown">
			<button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(value => !value)}>
				{LANGUAGES.find(language => language.value === current)?.short ?? current}
			</button>
			{open && (
				<ul role="listbox">
					{LANGUAGES.filter(language => language.value !== current).map(language => (
						<li key={language.value} role="option" aria-selected="false">
							<button
								type="button"
								onClick={() => {
									void i18n.changeLanguage(language.value);
									setOpen(false);
								}}
							>
								{language.short}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
};
