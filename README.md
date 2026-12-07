# Volleyball Command Center

A mobile-first volleyball scorekeeper and single-player stat tracker. Match history, personal records, trends, and achievements are computed from the saved activity log.

## Use it

- Enter a player name in Settings or when starting your first match. Start a match with the team, opponent, date, and format.
- Record team points and player stats separately. The app ends a set at 25 points (15 in a deciding set), with a two-point lead. The last point or stat can be undone, including a match-ending point.
- Record one serve outcome per attempt. Aces and serves in count as successful serves. The season error total includes serve errors and other errors.
- Completed matches are filed by the calendar year of their match date. The tracker can keep several in-progress matches and switch between them.
- Changes are saved in the current browser. On Android, open the published site in Chrome and use **Install app** or **Add to Home screen**. The app shell is available offline after the first successful load.

## Private family sync

1. In the existing GitHub account, create a **private** repository dedicated to match data. Initialize it with a README so it has a default branch. Keep that repository private.
2. From the repository owner's GitHub settings, create a fine-grained personal access token with an expiration date. Limit it to the private data repository and grant **Contents: Read and write**. Use a separate token for each trusted device so it can be revoked independently.
3. On each device, open Settings → **Private Family Sync**, enter the same private repository and its token, and connect. The app merges local and shared activity. It checks for updates while open, when returning to the app, and after local changes.
4. Disconnect in Settings to remove a device's stored token. Disconnecting leaves the local copy of matches on that device. GitHub token settings let the owner revoke access.

The public Pages repository contains application files. Player profiles, match activity, and tokens are entered from the running app. The optional private repository stores the activity log and its Git history. Tokens remain in the browser and are sent only to the GitHub API. Anyone with access to the dedicated data repository can read its activity and history.

## Develop and publish

Serve `docs/` over local HTTP. Run `node --test tests/*.test.mjs` with Node 22 or newer. In GitHub Pages, use **Deploy from a branch**, and select `main` and `/docs`. The site uses relative URLs to work under the repository path.
