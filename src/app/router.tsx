import { useEffect, useState } from 'react';

export function getHashPath(): string {
  const raw = window.location.hash;
  if (!raw || raw === '#' || raw === '#/') return '/';
  const cleaned = raw.replace(/^#/, '');
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function navigateHash(path: string): void {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  window.location.hash = `#${normalized}`;
}

export function useHashRoute(): { path: string; navigate: (to: string) => void } {
  const [path, setPath] = useState<string>(() => getHashPath());

  useEffect(() => {
    const onHashChange = () => setPath(getHashPath());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return {
    path,
    navigate: navigateHash,
  };
}

/** Matches route pattern like '/manager/team/:employeeId' against a concrete path. */
export function matchRoutePattern(
  pattern: string,
  path: string,
): Record<string, string> | null {
  const cleanPath = path.split('?')[0];
  const patParts = pattern.split('/').filter(Boolean);
  const pathParts = cleanPath.split('/').filter(Boolean);
  if (patParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patParts.length; i++) {
    if (patParts[i].startsWith(':')) {
      params[patParts[i].slice(1)] = decodeURIComponent(pathParts[i]);
    } else if (patParts[i] !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

export function getQueryParam(path: string, key: string): string | null {
  const qIndex = path.indexOf('?');
  if (qIndex === -1) return null;
  const search = new URLSearchParams(path.slice(qIndex + 1));
  return search.get(key);
}
