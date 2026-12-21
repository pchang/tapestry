/**
 * The deployment's publishing repository (platform spec 3.4, Publishing a world; deployment spec 4): a Git repository on
 * GitHub, a branch of it, and a token allowed to write its contents. Each publish is one commit on the branch that
 * replaces everything in one folder and touches nothing else, made through GitHub's REST API. It is never forced: if the
 * branch moved while the commit was made, it is made again once on the branch as it is now, and otherwise refused.
 */

export interface PublishedCommit {
  /** The commit's identifier. */
  id: string;
  /** Where the commit can be seen. */
  url: string;
}

export interface PublishingRepository {
  /** The repository, as owner/name, and the branch publishes go to. */
  readonly repository: string;
  readonly branch: string;
  /** Commits the files into the folder, replacing what was there, with the message. */
  commit(folder: string, files: Record<string, string>, message: string): Promise<PublishedCommit>;
}

/** A publish the repository refused, or that could not reach it, with the reasons a person reads. */
export class PublishError extends Error {
  constructor(readonly reasons: string[]) {
    super(reasons.join('; '));
  }
}

export interface GithubRepositoryOptions {
  /** The repository, as owner/name. */
  repository: string;
  /** The branch; without one, the repository's default branch. */
  branch?: string;
  token: string;
  /** GitHub's API address; another only for GitHub Enterprise or a test. */
  api?: string;
  fetch?: typeof fetch;
}

const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const FOLDER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/**
 * Opens the publishing repository: checks that the token reaches it, may write it, and that the branch exists, so a
 * publish never fails for a setting. Throws PublishError naming which does not hold.
 */
export async function githubRepository(options: GithubRepositoryOptions): Promise<PublishingRepository> {
  if (!REPOSITORY.test(options.repository)) throw new PublishError([`The publishing repository must be given as owner/name: ${options.repository} is not`]);
  if (!options.token.trim()) throw new PublishError(['The publishing repository has no token']);
  const api = (options.api ?? 'https://api.github.com').replace(/\/$/, '');
  const fetcher = options.fetch ?? fetch;
  const base = `${api}/repos/${options.repository}`;

  const call = async <T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> => {
    let response: Response;
    try {
      response = await fetcher(`${base}${path}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${options.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'tapestry-publish',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      throw new PublishError([`GitHub could not be reached: ${error instanceof Error ? error.message : 'unknown error'}`]);
    }
    const json = (await response.json().catch(() => ({}))) as T;
    return { status: response.status, json };
  };
  const refused = (what: string, r: { status: number; json: unknown }) => {
    const message = (r.json as { message?: string })?.message;
    return new PublishError([`GitHub refused ${what} (${r.status}${message ? `: ${message}` : ''})`]);
  };

  const repo = await call<{ default_branch?: string; permissions?: { push?: boolean } }>('GET', '');
  if (repo.status === 404 || repo.status === 401 || repo.status === 403) throw new PublishError([`The token cannot reach the publishing repository ${options.repository}`]);
  if (repo.status !== 200) throw refused(`reading ${options.repository}`, repo);
  if (repo.json.permissions && repo.json.permissions.push === false) throw new PublishError([`The token may not write the publishing repository ${options.repository}`]);
  const branch = options.branch?.trim() || repo.json.default_branch;
  if (!branch) throw new PublishError([`The publishing repository ${options.repository} has no default branch: name one`]);
  const ref = `/git/ref/heads/${encodeURIComponent(branch)}`;
  const head = await call<{ object?: { sha?: string } }>('GET', ref);
  if (head.status !== 200 || !head.json.object?.sha) throw new PublishError([`The publishing repository ${options.repository} has no branch ${branch} with a commit on it`]);

  const once = async (folder: string, files: Record<string, string>, message: string): Promise<PublishedCommit | 'moved'> => {
    const at = await call<{ object?: { sha?: string } }>('GET', ref);
    if (at.status !== 200 || !at.json.object?.sha) throw refused(`reading the branch ${branch}`, at);
    const parent = at.json.object.sha;
    const parentCommit = await call<{ tree?: { sha?: string } }>('GET', `/git/commits/${parent}`);
    if (parentCommit.status !== 200 || !parentCommit.json.tree?.sha) throw refused(`reading the branch's last commit`, parentCommit);
    // The folder's tree, made new from the files alone, so whatever was in the folder before is replaced.
    const own = await call<{ sha?: string }>('POST', '/git/trees', {
      tree: Object.keys(files)
        .sort()
        .map((name) => ({ path: name, mode: '100644', type: 'blob', content: files[name] })),
    });
    if (own.status !== 201 || !own.json.sha) throw refused('the folder', own);
    const tree = await call<{ sha?: string }>('POST', '/git/trees', { base_tree: parentCommit.json.tree.sha, tree: [{ path: folder, mode: '040000', type: 'tree', sha: own.json.sha }] });
    if (tree.status !== 201 || !tree.json.sha) throw refused('the tree', tree);
    const made = await call<{ sha?: string; html_url?: string }>('POST', '/git/commits', { message, tree: tree.json.sha, parents: [parent] });
    if (made.status !== 201 || !made.json.sha) throw refused('the commit', made);
    const moved = await call('PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: made.json.sha, force: false });
    // Not a fast-forward: the branch moved while the commit was made.
    if (moved.status === 422 || moved.status === 409) return 'moved';
    if (moved.status !== 200) throw refused(`moving the branch ${branch}`, moved);
    return { id: made.json.sha, url: made.json.html_url ?? `https://github.com/${options.repository}/commit/${made.json.sha}` };
  };

  return {
    repository: options.repository,
    branch,
    async commit(folder, files, message) {
      if (!FOLDER.test(folder)) throw new PublishError([`${folder} cannot name a folder in the publishing repository`]);
      for (const name of Object.keys(files)) if (!FOLDER.test(name)) throw new PublishError([`${name} cannot name a file in the publishing repository`]);
      const first = await once(folder, files, message);
      if (first !== 'moved') return first;
      const second = await once(folder, files, message);
      if (second !== 'moved') return second;
      throw new PublishError([`The branch ${branch} kept moving while the commit was made; publish again`]);
    },
  };
}
