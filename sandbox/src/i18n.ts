import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const resources = {
	en: {
		translation: {
			language: 'Language',
			intro1:
				'Live demo of the <b>useVirtualizer</b> hook: vertical virtualization with dynamic row heights. Rows are measured automatically via <code>ResizeObserver</code> — no manual measuring, no fixed heights. Only the visible window (plus overscan) is mounted in the DOM.',
			intro2:
				'Use the sliders to change how many rows are virtualized (applied on release). The list renders items on demand from the index, so it stays light even at {{listMax}}. The table builds real row objects (and runs them through TanStack Table), so its slider is capped at {{tableMax}} — generating more mock rows is what makes the browser crawl, not the virtualizer itself.',
			rowsCount_one: '{{n}} row',
			rowsCount_other: '{{n}} rows',
			mobileNote:
				'On small screens the caps are lower ({{listMax}} / {{tableMax}}) to stay within mobile memory limits.',
			listTitle: 'List example',
			listDesc:
				'Plain virtualized list from the README: rows are positioned with <code>transform: translateY(...)</code> and measured through <code>getMeasureRef</code>. Texts have different lengths, so every row gets its own height.',
			tableTitle: 'Table example',
			tableDesc:
				'Table with <code>@tanstack/react-table</code> and expandable rows. Column widths are set on header and body cells so columns stay aligned, the header stays fixed above and follows horizontal scroll. Click ▶ on any row — expanding changes its height and it gets re-measured automatically.',
			rows: 'Rows:',
			gotoRow: 'Go to row',
			gotoPlaceholder: '1 – {{max}}',
			align: 'Align',
			scroll: 'Scroll',
			details: 'Details:',
			colName: 'Name',
			colRole: 'Role',
			colBio: 'Bio',
		},
	},
	ru: {
		translation: {
			language: 'Язык',
			intro1:
				'Живое демо хука <b>useVirtualizer</b>: вертикальная виртуализация с динамической высотой строк. Строки замеряются автоматически через <code>ResizeObserver</code> — без ручных замеров и фиксированных высот. В DOM монтируется только видимое окно (плюс overscan).',
			intro2:
				'Слайдеры меняют количество виртуализированных строк (применяется при отпускании). Список рендерит элементы по индексу по требованию, поэтому остаётся лёгким даже при {{listMax}}. Таблица строит реальные объекты строк (и прогоняет их через TanStack Table), поэтому её слайдер ограничен {{tableMax}} — тормозит генерация моков, а не сам виртуализатор.',
			rowsCount_one: '{{n}} строка',
			rowsCount_few: '{{n}} строки',
			rowsCount_many: '{{n}} строк',
			mobileNote:
				'На маленьких экранах лимиты ниже ({{listMax}} / {{tableMax}}), чтобы укладываться в память мобильных устройств.',
			listTitle: 'Пример списка',
			listDesc:
				'Обычный виртуализированный список из README: строки позиционируются через <code>transform: translateY(...)</code> и замеряются через <code>getMeasureRef</code>. Тексты разной длины, поэтому у каждой строки своя высота.',
			tableTitle: 'Пример таблицы',
			tableDesc:
				'Таблица на <code>@tanstack/react-table</code> с раскрывающимися строками. Ширины колонок заданы и в шапке, и в теле, чтобы колонки не разъезжались; шапка зафиксирована сверху и следует за горизонтальным скроллом. Нажмите ▶ на любой строке — высота изменится и строка перемерится автоматически.',
			rows: 'Строк:',
			gotoRow: 'К строке',
			gotoPlaceholder: '1 – {{max}}',
			align: 'Выравнивание',
			scroll: 'Перейти',
			details: 'Детали:',
			colName: 'Имя',
			colRole: 'Роль',
			colBio: 'О себе',
		},
	},
} as const;

export type SandboxLanguage = keyof typeof resources;

void i18n
	.use(LanguageDetector)
	.use(initReactI18next)
	.init({
		resources,
		fallbackLng: 'en',
		supportedLngs: ['en', 'ru'],
		// 'ru-RU' → 'ru', so i18n.language is always exactly 'en' | 'ru'.
		load: 'languageOnly',
		detection: {
			// Saved choice first, system language second, English fallback last.
			order: ['localStorage', 'navigator'],
			caches: ['localStorage'],
		},
		interpolation: { escapeValue: false },
	});

export default i18n;
