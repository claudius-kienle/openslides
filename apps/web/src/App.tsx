import { useEffect, useState } from 'react';
import { DecksRoute } from './routes/DecksRoute.tsx';
import { EditRoute } from './routes/EditRoute.tsx';
import { LandingRoute } from './routes/LandingRoute.tsx';
import { ParityRoute } from './routes/ParityRoute.tsx';
import { PresentRoute } from './routes/PresentRoute.tsx';
import { SignInRoute } from './routes/SignInRoute.tsx';

/**
 * Hash routing, deliberately: a handful of routes do not justify a router
 * dependency, and hash URLs keep working when a deck is opened straight from
 * the filesystem.
 *
 * There is no navigation bar. Each route renders whatever chrome it needs — the
 * landing page its own, the editor its header, the presentation nothing at all
 * — because a row of links between "edit", "present" and a pixel-diff harness is
 * a developer's view of this project, not a user's. `#/parity` is still
 * reachable by URL, which is all `tests/parity.spec.ts` ever needed.
 *
 * The root is the landing page, not a document. Every route that touches a deck
 * requires a session and says so by redirecting (see `session.ts`); the one
 * exception is `#/parity`, which mounts a fixture directly and belongs to the
 * test suite rather than to anybody's account.
 */
const ROUTES = {
  '#/': LandingRoute,
  '#/edit': EditRoute,
  '#/present': PresentRoute,
  '#/decks': DecksRoute,
  '#/signin': SignInRoute,
  '#/parity': ParityRoute,
} as const;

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

  const Route = ROUTES[route];

  return <Route />;
}
