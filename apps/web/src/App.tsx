import { useEffect, useState } from 'react';
import { EditRoute } from './routes/EditRoute.tsx';
import { ParityRoute } from './routes/ParityRoute.tsx';
import { PresentRoute } from './routes/PresentRoute.tsx';

/**
 * Hash routing, deliberately: three routes do not justify a router dependency,
 * and hash URLs keep working when a deck is opened straight from the filesystem.
 *
 * There is no navigation bar. Each route renders whatever chrome it needs — the
 * editor its header, the presentation nothing at all — because a row of links
 * between "edit", "present" and a pixel-diff harness is a developer's view of
 * this project, not a user's. `#/parity` is still reachable by URL, which is all
 * `tests/parity.spec.ts` ever needed.
 */
const ROUTES = {
  '#/edit': EditRoute,
  '#/present': PresentRoute,
  '#/parity': ParityRoute,
} as const;

type RouteKey = keyof typeof ROUTES;

function currentRoute(): RouteKey {
  const hash = window.location.hash.split('?')[0] ?? '';
  return hash in ROUTES ? (hash as RouteKey) : '#/edit';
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
