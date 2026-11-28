# @lune/extension

Lune's browser extension (WXT, MV3): password-protected wallet popup, "Ask Lune" chat in the side panel, select-to-save on any page.

```sh
bun run --filter @lune/extension dev     # dev build with hot reload → .output/chrome-mv3-dev (dev server on :3001)
bun run --filter @lune/extension build   # production build → .output/chrome-mv3
```

Load it: `chrome://extensions` (Arc: `arc://extensions`) → Developer mode → Load unpacked → pick `.output/chrome-mv3-dev` (dev) or `.output/chrome-mv3` (production).

Dev builds show a small flask tab on the popup's right edge: a scenario switcher (fresh install, locked, pending / manipulated approvals,
blocked attack, select-to-save playground, every QR pairing step). Dev wallet password: `lune-demo-1234`.

- Talks to the real Lune server (`${WXT_APP_URL}/api`, run `apps/web` on :3000 first) via `lib/api/client.ts` and `lib/agent/transport.ts`. Dev builds can switch to the in-browser mock in the popup's dev scenario panel; production never includes it.
- `WXT_APP_URL` (in `apps/extension/.env`) sets the server/web app origin (API, pairing links, host permission); default `http://localhost:3000`.
