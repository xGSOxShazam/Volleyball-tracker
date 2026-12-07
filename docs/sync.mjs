import { mergeEvents } from './model.mjs';

export function createGitHubSync({ fetcher = fetch } = {}) {
  function makeRequest(token) {
    return async (path, options = {}) => {
      const response = await fetcher(`https://api.github.com${path}`, {
        ...options,
        cache: 'no-store',
        redirect: 'error',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
      return response;
    };
  }

  async function exchange({ repo, token }, getEvents, receive) {
    if (!/^[\w-]+\/[\w.-]+$/.test(repo)) throw new Error('Enter a repository as owner/repository.');
    const request = makeRequest(token);
    const repoPath = `/repos/${repo}`;
    const metadata = await request(repoPath);
    if (!metadata.ok) throw new Error(`Repository unavailable (${metadata.status}). Check your token and repository.`);
    const { private: isPrivate, default_branch: branch } = await metadata.json();
    if (!isPrivate) throw new Error('Sync requires a private repository.');
    const path = `${repoPath}/contents/volleyball-events.json`;
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await request(`${path}?ref=${encodeURIComponent(branch)}`);
      let remote = [];
      let sha;
      if (response.ok) {
        const file = await response.json();
        if (file.type !== 'file' || file.encoding !== 'base64') throw new Error('Unexpected sync file format.');
        const bytes = Uint8Array.from(atob(file.content), character => character.charCodeAt(0));
        const data = JSON.parse(new TextDecoder().decode(bytes));
        if (data.version !== 1 || !Array.isArray(data.events) || !data.events.every(event =>
          typeof event?.id === 'string' && Number.isFinite(event.time) && typeof event.type === 'string')) {
          throw new Error('Unexpected sync data format.');
        }
        remote = data.events;
        sha = file.sha;
      } else if (response.status !== 404) {
        throw new Error(`Could not read family data (${response.status}).`);
      }
      const merged = mergeEvents(remote, getEvents());
      if (remote.length === merged.length && sha) {
        receive(merged);
        return;
      }
      const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, events: merged }));
      const content = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
      const update = await request(path, {
        method: 'PUT',
        body: JSON.stringify({ branch, sha, content, message: 'Sync volleyball activity' }),
      });
      if (update.ok) {
        receive(merged);
        return;
      }
      if (update.status !== 409 && update.status !== 422) {
        throw new Error(`Could not write family data (${update.status}). Check Contents read/write access.`);
      }
    }
    throw new Error('Family sync could not write yet. Check the repository or try again shortly.');
  }
  return { exchange };
}
