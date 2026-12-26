import type * as oxigraph from 'oxigraph';
import { defaultGraph, namedNode } from 'oxigraph';
import { NS, select } from '../ontology/ontology';
import { sha256 } from './drafting';

/**
 * A change waiting for its signatures (platform spec 3.3, The notary practice, Several signers make one commit): what a
 * signing request holds, and the fingerprint of what is signed. The gateway runs the methods; this only reads.
 */

export interface SigningRequest {
  request: string;
  identifier: string;
  waiting: boolean;
  method: string;
  target: string;
  startedBy: string;
  startedByName: string;
  /** The practice version it started under, which it keeps. */
  version: string;
  since: string;
  /** The role of the next signer, while it waits. */
  role?: string;
  /** What the first signer gave for each input, as they gave it. */
  inputs: { input: string; name: string; label: string; value: string }[];
  /** The other objects the change touches, besides the target and what it contains. */
  also: string[];
  fingerprint: string;
}

/** A signature given on a request. */
export interface GivenSignature {
  signature: string;
  signer: string;
  signerName: string;
  signedAt: string;
  meaning: string;
}

export function signingRequest(store: oxigraph.Store, request: string): SigningRequest {
  const r = select(store, `SELECT ?id ?status ?method ?target ?by ?name ?version ?since ?role ?print WHERE { <${request}> p:identifier ?id ; p:signingStatus ?status ; p:signingMethod ?method ;
      p:signingTarget ?target ; p:startedBy ?by ; p:signedUnder ?version ; p:waitingSince ?since ; p:signedFingerprint ?print . ?by rdfs:label ?name OPTIONAL { <${request}> p:waitsForRole ?role } }`)[0];
  return {
    request,
    identifier: r.id,
    waiting: r.status === `${NS.p}SigningStatus-waiting`,
    method: r.method,
    target: r.target,
    startedBy: r.by,
    startedByName: r.name,
    version: r.version,
    since: r.since,
    ...(r.role ? { role: r.role } : {}),
    inputs: select(store, `SELECT ?input ?name ?label ?value WHERE { <${request}> p:inputValue ?iv . ?iv p:forInput ?input ; rdf:value ?value . ?input p:inputName ?name ; rdfs:label ?label ; p:order ?order } ORDER BY ?order`) as SigningRequest['inputs'],
    also: select(store, `SELECT ?o WHERE { <${request}> p:alsoSigned ?o } ORDER BY ?o`).map((x) => x.o),
    fingerprint: r.print,
  };
}

/** The signatures given on a request, in the order they were given. */
export function signaturesOn(store: oxigraph.Store, request: string): GivenSignature[] {
  return (select(store, `SELECT ?signature ?signer ?signerName ?signedAt ?meaning WHERE { <${request}> p:signature ?signature . ?signature p:signedBy ?signer ; p:signedAt ?signedAt ; p:meaning ?meaning ; p:order ?order .
      ?signer rdfs:label ?signerName } ORDER BY ?order`)) as unknown as GivenSignature[];
}

/** The requests that wait: all of them, or those for one method on one object. */
export function waitingRequests(store: oxigraph.Store, on?: { method: string; target: string }): string[] {
  const match = on ? `; p:signingMethod <${on.method}> ; p:signingTarget <${on.target}>` : '';
  return select(store, `SELECT ?r WHERE { ?r p:signingStatus p:SigningStatus-waiting ${match} } ORDER BY ?r`).map((x) => x.r);
}

/** An object with everything it contains, and what those contain in turn. */
function withParts(store: oxigraph.Store, object: string): string[] {
  const found = new Set([object]);
  for (const o of found) {
    for (const { part } of select(store, `SELECT DISTINCT ?part WHERE { { ?part ?rel <${o}> . ?rel p:partOf true } UNION { <${o}> ?rel ?part . ?rel p:hasPart true } FILTER(isIRI(?part)) }`)) found.add(part);
  }
  return [...found];
}

/** One node's statements, in an order of their own. A blank node is written as what it says, as its name does not last. */
function statementsOf(store: oxigraph.Store, node: oxigraph.NamedNode | oxigraph.BlankNode, within: string[] = []): string {
  const lines = (store.match(node, null, null, defaultGraph()) as oxigraph.Quad[]).map((q) => {
    const o = q.object;
    const value = o.termType !== 'BlankNode' ? o.toString() : within.includes(o.value) ? '[again]' : `[${statementsOf(store, o, [...within, o.value])}]`;
    return `${q.predicate.value} ${value}`;
  });
  return lines.sort().join('\n');
}

/** The fingerprint of what is signed: the method, its inputs, and every object it covers as it stands in this store. */
export function fingerprintOf(store: oxigraph.Store, signed: { method: string; target: string; inputs: { input: string; value: string }[]; also: string[] }): Promise<string> {
  const objects = [...new Set([...withParts(store, signed.target), ...signed.also])].sort();
  const inputs = signed.inputs.map(({ input, value }) => [input, value]).sort(([a], [b]) => (a < b ? -1 : 1));
  return sha256(JSON.stringify([signed.method, signed.target, inputs, objects.map((o) => [o, statementsOf(store, namedNode(o))])]));
}
