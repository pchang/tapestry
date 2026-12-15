import { useSyncExternalStore } from 'react';
import { NS } from '@tapestry/core/ontology/ontology';

/**
 * Hash routes, so the app works on any static host. Ontology-driven navigation (platform spec 5.1) decides
 * which routes a person sees; these are their addresses.
 */
export type Route = { name: 'todo' } | { name: 'catalog' } | { name: 'type'; type: string } | { name: 'metric'; metric: string } | { name: 'search'; query: string };

let cachedHash: string | undefined;
let cachedRoute: Route = { name: 'todo' };

/** The served world's namespace, in which short names in addresses are read (platform spec 3.1, Namespace). */
let worldNamespace: string | undefined;

/** Sets the served world, once the client has read it, before any route is read. */
export function setWorld(world: { namespace: string }) {
  worldNamespace = world.namespace;
  cachedHash = undefined;
}

/**
 * A type or metric in an address: its name alone in the world's namespace, or with a prefix for any other, such as
 * p:ChangeSet or skos:Concept for the platform's own structure (platform spec 3.7). Undefined when it cannot be read.
 */
const fromAddress = (prefix: string | undefined, name: string) => {
  const namespace = prefix ? (NS as Record<string, string>)[prefix] : worldNamespace;
  return namespace && `${namespace}${name}`;
};

export function toAddress(iri: string): string {
  if (worldNamespace && iri.startsWith(worldNamespace) && !iri.slice(worldNamespace.length).includes('/')) return iri.slice(worldNamespace.length);
  const prefixed = Object.entries(NS).find(([, ns]) => iri.startsWith(ns) && !iri.slice(ns.length).includes('/'));
  return prefixed ? `${prefixed[0]}:${iri.slice(prefixed[1].length)}` : iri.split(/[#/]/).pop()!;
}

function parse(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/$/, '');
  if (path === 'catalog') return { name: 'catalog' };
  const type = path.match(/^type\/(?:([a-z]+):)?([A-Za-z0-9]+)$/);
  const typeIri = type && fromAddress(type[1], type[2]);
  if (typeIri) return { name: 'type', type: typeIri };
  const metric = path.match(/^metric\/(?:([a-z]+):)?([A-Za-z0-9-]+)$/);
  const metricIri = metric && fromAddress(metric[1], metric[2]);
  if (metricIri) return { name: 'metric', metric: metricIri };
  const search = path.match(/^search\/(.+)$/);
  if (search) {
    try {
      return { name: 'search', query: decodeURIComponent(search[1]) };
    } catch {
      return { name: 'search', query: search[1] };
    }
  }
  return { name: 'todo' };
}

function current(): Route {
  const hash = window.location.hash || import.meta.env.VITE_DEFAULT_ROUTE || '#/';
  if (hash !== cachedHash) {
    cachedHash = hash;
    cachedRoute = parse(hash);
  }
  return cachedRoute;
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, current, current);
}

export function routeHref(route: Route): string {
  if (route.name === 'catalog') return '#/catalog';
  if (route.name === 'type') return `#/type/${toAddress(route.type)}`;
  if (route.name === 'metric') return `#/metric/${toAddress(route.metric)}`;
  if (route.name === 'search') return `#/search/${encodeURIComponent(route.query)}`;
  return '#/';
}
