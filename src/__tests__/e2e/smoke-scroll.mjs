import { chromium } from '@playwright/test';

// Smoke scenario for the pre-push hook: real-browser check that the vertical
// sandbox list renders only a window of rows and that scrollToIndex (via the
// "Go to row" form) lands the target row inside the viewport after settling.
// The older scripts in this directory are exploratory probes tied to previous
// sandbox layouts; this one asserts and exits non-zero on failure.

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173/';
const TARGET_ROW = 50000; // 1-based row number typed into the form (index 49999)

const failures = [];
const check = (name, ok, detail) => {
	console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? ` — ${detail}` : ''}`);
	if (!ok) failures.push(name);
};

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await page.goto(BASE, { waitUntil: 'load' });
	await page.locator('.scroll-box').waitFor({ timeout: 15000 });
	// Let the initial ResizeObserver measurements land.
	await page.waitForTimeout(1000);

	const measure = () =>
		page.evaluate(() => {
			const scroller = document.querySelector('.scroll-box');
			if (!(scroller instanceof HTMLElement)) return null;
			const inner = scroller.firstElementChild;
			const kids = inner ? [...inner.children] : [];
			const parseIdx = el => {
				const m = /^#(\d+)/.exec(el.textContent ?? '');
				return m ? Number(m[1]) - 1 : -1; // rows render 1-based "#<row>"
			};
			const srect = scroller.getBoundingClientRect();
			return {
				scrollTop: scroller.scrollTop,
				scrollHeight: scroller.scrollHeight,
				clientHeight: scroller.clientHeight,
				renderedCount: kids.length,
				renderedFirst: kids.length ? parseIdx(kids[0]) : -1,
				rows: kids.map(el => {
					const r = el.getBoundingClientRect();
					return { index: parseIdx(el), top: r.top - srect.top, height: r.height };
				}),
			};
		});

	const initial = await measure();
	const llms = await page.request.get(`${BASE}llms.txt`);
	check('site serves llms.txt', llms.ok() && (await llms.text()).includes('# clear-virtualizer'));

	const themeButton = page.getByRole('button', { name: /theme/ });
	await themeButton.waitFor({ timeout: 15000 });
	const themeBefore = await page.evaluate(() => document.documentElement.dataset.theme);
	await themeButton.click();
	await page.waitForFunction(prev => document.documentElement.dataset.theme !== prev, themeBefore, { timeout: 5000 });
	const themeAfter = await page.evaluate(() => document.documentElement.dataset.theme);
	check('theme toggle flips data-theme', themeAfter === 'dark' || themeAfter === 'light', `${themeBefore} -> ${themeAfter}`);
	await themeButton.click(); // restore for the rest of the scenario
	check('scroller found', initial !== null);
	if (initial) {
		check('initial window starts at row 0', initial.renderedFirst === 0, `first=${initial.renderedFirst}`);
		// 100k rows exist, but only the visible window + overscan may be mounted.
		check('only a window is mounted', initial.renderedCount > 0 && initial.renderedCount < 200, `count=${initial.renderedCount}`);
		check('spacer reflects the full list', initial.scrollHeight > 1_000_000, `scrollHeight=${initial.scrollHeight}`);
	}

	// Jump via the form (scrollToIndex with align 'start', then settle).
	await page.locator('.goto-form input[type="number"]').fill(String(TARGET_ROW));
	await page.locator('.goto-form button[type="submit"]').click();

	const TARGET_INDEX = TARGET_ROW - 1;
	await page.waitForFunction(
		target => {
			const scroller = document.querySelector('.scroll-box');
			if (!(scroller instanceof HTMLElement) || !scroller.firstElementChild) return false;
			const srect = scroller.getBoundingClientRect();
			return [...scroller.firstElementChild.children].some(el => {
				const m = /^#(\d+)/.exec(el.textContent ?? '');
				if (!m || Number(m[1]) - 1 !== target) return false;
				const r = el.getBoundingClientRect();
				const top = r.top - srect.top;
				return top > -r.height && top < scroller.clientHeight;
			});
		},
		TARGET_INDEX,
		{ timeout: 15000 }
	);

	const after = await measure();
	await page.locator('.goto-status-wrap span').filter({ hasText: 'Jump finished' }).waitFor({ timeout: 15000 });
	const statusText = await page.locator('.goto-status-wrap span').innerText();
	check('jump promise status shown', statusText.includes('Jump finished'), statusText);
	check('scroller still found after jump', after !== null);
	if (after) {
		const target = after.rows.find(r => r.index === TARGET_INDEX);
		check('target row rendered after jump', target !== undefined);
		check(
			'target row visible inside viewport',
			target !== undefined && target.top > -target.height && target.top < after.clientHeight,
			target ? `top=${Math.round(target.top)} clientHeight=${after.clientHeight}` : 'missing'
		);
		check('scroll offset moved', after.scrollTop > 0, `scrollTop=${after.scrollTop}`);
	}
} catch (err) {
	check(`scenario completed (${err instanceof Error ? err.message.split('\n')[0] : String(err)})`, false);
} finally {
	await browser.close();
}

console.log(failures.length === 0 ? 'E2E SMOKE PASS' : `E2E SMOKE FAIL (${failures.length})`);
process.exitCode = failures.length === 0 ? 0 : 1;
