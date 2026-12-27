/**
 * Why a connected model gave nothing (platform spec 3.4, When a model fails): what a model adapter tells the gateway, so the
 * person reads the cause and not only that it failed. Browser-safe, like the model interfaces.
 */
export class ModelFailure extends Error {
  /** @param reason What went wrong, in whole sentences a person can act on. Never a credential, and never a stack. */
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'ModelFailure';
  }
}

/** What the gateway says when a model failed: what happened instead, then why, when the adapter said. */
export const withCause = (said: string, error: unknown): string => (error instanceof ModelFailure ? `${said} ${error.reason}` : said);
