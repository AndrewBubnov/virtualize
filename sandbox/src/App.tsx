import { Router, Link, createRouter } from 'clear-react-router';
import { ThemeToggle } from './ThemeToggle';
import { VerticalPage } from './pages/VerticalPage';
import { HorizontalPage } from './pages/HorizontalPage';
import { TablePage } from './pages/TablePage';
import './styles.css';

const NotFound = () => (
	<section className="demo-panel">
		<h2>404</h2>
		<p className="demo-desc">Unknown route — use the navigation above.</p>
	</section>
);

const routes = createRouter([
	{ path: '/', element: <VerticalPage /> },
	{ path: '/horizontal', element: <HorizontalPage /> },
	{ path: '/table', element: <TablePage /> },
	{ path: '*', element: <NotFound /> },
]);

const App = () => (
	<div className="sandbox-page">
		<header className="sandbox-navbar">
			<span className="sandbox-brand">clear-virtualizer sandbox</span>
			<nav className="sandbox-nav">
				<Link to="/">Vertical</Link>
				<Link to="/horizontal">Horizontal</Link>
				<Link to="/table">Table</Link>
				<ThemeToggle />
			</nav>
		</header>
		<p>
			Live demo of the <b>useVirtualizer</b> hook: dynamic row/column heights measured automatically via
			ResizeObserver — no manual measuring, no fixed heights. Only the visible window (plus overscan) is mounted
			in the DOM.
		</p>
		<Router routes={routes} />
	</div>
);

export default App;
