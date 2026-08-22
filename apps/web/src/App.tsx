import { useEffect, useState } from 'react';
import { useHashParams } from './hash.ts';
import { EditRoute } from './routes/EditRoute.tsx';
import { ParityRoute } from './routes/ParityRoute.tsx';
import { PresentRoute } from './routes/PresentRoute.tsx';

/**
 * Hash routing, deliberately: three routes do not justify a router dependency,
 * and hash URLs keep working when a deck is opened straight from the filesystem.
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
  const bare = useHashParams().has('bare');

  return (
    <div className="flex h-full flex-col">
      {!bare && (
        <nav className="flex flex-none items-center gap-4 border-b border-[#1e2430] px-4 py-2 text-sm">
          <strong className="text-slate-200">openslides</strong>
          {(Object.keys(ROUTES) as RouteKey[]).map((key) => (
            <a
              key={key}
              href={key}
              className={key === route ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'}
            >
              {key.replace('#/', '')}
            </a>
          ))}
        </nav>
      )}
      <main className="min-h-0 flex-1">
        <Route />
      </main>
    </div>
  );
}
