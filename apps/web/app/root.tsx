import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router';
import type { Route } from './+types/root';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/bricolage-grotesque/latin-800.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import './styles.css';

export function links() {
  return [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }];
}

export function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ht"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="theme-color" content="#F5F3EE"/><Meta/><Links/></head><body>{children}<ScrollRestoration/><Scripts/></body></html>;
}

export default function App() { return <Outlet/>; }

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return <main className="container error-page"><p className="eyebrow">LAKAY</p><h1>{missing ? 'Paj sa a pa la.' : 'Paj la pa ka chaje kounye a.'}</h1><p>{missing ? 'Adrès la ka chanje. Ann retounen lakay.' : 'Tanpri eseye ankò nan yon ti moman.'}</p><a className="button button-ink" href="/">Retounen lakay</a></main>;
}
