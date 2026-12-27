import Anthropic from '@anthropic-ai/sdk';
import { ModelFailure } from '@pablo/core/gateway/modelFailure';

/**
 * Runs a request to Claude, turning a failure into one the person can act on (platform spec 3.4, When a model fails).
 * Every request an adapter makes goes through here. Anything that is not the API's failure is thrown as it is.
 */
export async function explained<T>(request: PromiseLike<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    throw explain(error);
  }
}

/** The failure in words, by the API's status, never by its message, whose wording can change. */
export function explain(error: unknown): unknown {
  if (error instanceof Anthropic.APIConnectionError) return new ModelFailure('Claude could not be reached. Check the network connection, including any VPN or firewall.');
  if (!(error instanceof Anthropic.APIError)) return error;
  // The API's own words say what the status alone does not, such as an account with no credit left.
  const said = error.apiMessage?.trim().slice(0, 300);
  const saying = (reason: string) => new ModelFailure(said ? `${reason} Claude's API said: ${/[.!?]$/.test(said) ? said : `${said}.`}` : reason);
  const status = error.status ?? 0;
  if (status === 401) return new ModelFailure('Claude rejected the API key. It may be mistyped, incomplete or revoked.');
  if (status === 402) return saying('Claude reports a billing problem with the account the API key belongs to.');
  if (status === 403) return saying('Claude does not allow this API key to do this.');
  if (status === 404) return saying('Claude does not offer the model this API key asked for.');
  if (status === 429) return new ModelFailure('Claude is limiting requests, or the account has reached its spending limit. Try again in a minute.');
  if (status >= 500) return new ModelFailure('Claude is overloaded or having trouble. Try again in a few minutes.');
  return saying('Claude refused the request.');
}
