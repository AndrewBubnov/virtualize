import React from 'react';
import ReactDOM from 'react-dom/client';
import { inject } from '@vercel/analytics';
import App from './App.tsx';

// Vercel Web Analytics (free tier: 50K events/month). Requires enabling
// Analytics for this project in the Vercel dashboard; inject() is a no-op
// in development/localhost previews.
inject();

ReactDOM.createRoot(document.getElementById('root')!).render(
	<React.StrictMode>
		<App />
	</React.StrictMode>
);
