/**
 * Which world the page shows, read from its own address (deployment.md, Worlds): /worlds/<name>/ for a named world, and
 * the deployment's main world at any other address.
 */
export function worldOfPage(pathname: string): string | undefined {
  return pathname.match(/^\/worlds\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\/|$)/)?.[1];
}

/** Where the page's world answers over HTTP: /worlds/<name>/api, or /api for the main world. */
export function apiBase(pathname: string): string {
  const world = worldOfPage(pathname);
  return world ? `/worlds/${world}/api` : '/api';
}
