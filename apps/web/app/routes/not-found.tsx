import { Link } from 'react-router';
export function loader() { throw new Response('Not found', { status: 404 }); }
export function meta() { return [{ title: 'Paj la pa la · Lakay' }, { name: 'robots', content: 'noindex' }]; }
export function ErrorBoundary() {
  return <section className="container error-page"><p className="eyebrow">404 · NOU PA JWENN PAJ LA</p><h1>Ann retounen<br/>lakay.</h1><p>Adrès sa a pa mennen nan yon paj Lakay.</p><Link className="button button-ink" to="/">Retounen nan paj dakèy la</Link></section>;
}
