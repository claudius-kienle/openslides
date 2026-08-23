import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { DecksRoute } from './routes/DecksRoute.tsx';
import { EditRoute } from './routes/EditRoute.tsx';
import { LandingRoute } from './routes/LandingRoute.tsx';
import { PresentRoute } from './routes/PresentRoute.tsx';
import { SignInRoute } from './routes/SignInRoute.tsx';

/**
 * The pixel-parity harness is a measuring instrument, not a feature: it stacks
 * the two renderers with difference blending so `tests/parity.spec.ts` can
 * screenshot them. It is loaded only in development, so a built application
 * neither ships it nor offers a URL that opens it — the browser tests run
 * against the development server, which is where the instrument belongs.
 */
const ParityRoute: ComponentType | null = import.meta.env.DEV
  ? lazy(() => import('./routes/ParityRoute.tsx').then((m) => ({ default: m.ParityRoute })))
  : null;

/**
 * Import is a real route, but a lazy one. It pulls in a zip reader and the
 * whole measuring apparatus, and somebody opening their library to find a deck
 * should not download any of it.
 */
const ImportRoute = lazy(() =>
  import('./routes/ImportRoute.tsx').then((m) => ({ default: m.ImportRoute })),
);

/**
 * Hash routing, deliberately: a handful of routes do not justify a router
 * dependency, and hash URLs keep working when a deck is opened straight from
 * the filesystem.
 *
 * There is no navigation bar. Each route renders whatever chrome it needs — the
 * landing page its own, the editor its header, the presentation nothing at all.
 *
 * The root is the landing page, not a document. Every route below it touches a
 * deck, so every one of them requires a session and says so by redirecting —
 * see `session.ts`.
 */
const ROUTES: Record<string, ComponentType> = {
  '#/': LandingRoute,
  '#/edit': EditRoute,
  '#/present': PresentRoute,
  '#/decks': DecksRoute,
  '#/signin': SignInRoute,
  '#/import': ImportRoute,
  ...(ParityRoute ? { '#/parity': ParityRoute } : {}),
};

type RouteKey = keyof typeof ROUTES;

function currentRoute(): RouteKey {
  const hash = window.location.hash.split('?')[0] ?? '';
  // An unknown URL is not an error worth a page of its own: it is somebody with
  // a stale link, and the front door is the right place to put them.
  return hash in ROUTES ? (hash as RouteKey) : '#/';
}

export function App() {
  const [route, setRoute] = useState<RouteKey>(currentRoute);

  useEffect(() => {
    const onHashChange = (): void => setRoute(currentRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const Route = ROUTES[route] ?? LandingRoute;

  // Only the development-only harnesses are lazily loaded; everything else
  // resolves immediately and never sees the fallback.
  return (
    <Suspense fallback={null}>
      <Route />
    </Suspense>
  );
}
