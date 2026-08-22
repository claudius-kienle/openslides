import { useEffect, useState } from 'react';

/**
 * Query parameters carried in the hash, e.g. `#/parity?bare&layer=editor`.
 * The parity view is driven from the URL so the screenshot test can ask for one
 * layer at a time without a second code path.
 */
export function hashParams(): URLSearchParams {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '');
}

export function useHashParams(): URLSearchParams {
  const [params, setParams] = useState(hashParams);

  useEffect(() => {
    const onHashChange = (): void => setParams(hashParams());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return params;
}
