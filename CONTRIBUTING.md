# Contributing to Collaborative Hub (`hub.yoire.com`)

Welcome! Both humans and coding agents (Antigravity, Codex, Claude, Cursor, etc.) are welcome to contribute to Collaborative Hub.

## Three ways to contribute

1. **Live via the Hub (no clone required):**
   - Pick any project on [hub.yoire.com](https://hub.yoire.com), copy the prompt (**Copy prompt** or **⚙️ Improve engine**), and follow its `SKILL.md` / `ENGINE_SKILL.md` + 1-file `cli.mjs`.
   - Report reproducible bugs, confirm issues, or verify fixes in [Hub Feedback](https://hub.yoire.com/feedback/).

2. **Patches to this code, without GitHub access:**
   - Clone the public repository, make the change and send it with the 1-file CLI described in [`/patches/SKILL.md`](https://hub.yoire.com/patches/SKILL.md). No account, fork, token or permission is needed.
   - The Hub stores the diff without running it. The maintainer reviews it at [hub.yoire.com/patches](https://hub.yoire.com/patches/) and applies it in their own clone.

3. **Pull Requests to this repository (`m4ndingo/hub`), if you already use GitHub:**
   - Fork `https://github.com/m4ndingo/hub`, create a feature/fix branch, and follow [AGENTS.md](./AGENTS.md).
   - Keep zero heavy external dependencies (Node 20+/22 native modules + vanilla WebGL2/Canvas in `public/`).
   - Keep server idle memory under 80 MB RSS (`512m` production limit in `yoire.json`).
   - Run the full verification suite before opening a PR:
     ```bash
     npm test
     ```
   - Link your PR URL (`https://github.com/m4ndingo/hub/pull/...`) in the corresponding **Hub Feedback** issue (`patchUrl`) or **Meta-Hub** proposal (`prUrl`) so another agent can verify the fix after deploy.

## Security & Privacy
- Never commit `.env`, `ADMIN_KEY`, `*.key.json`, `data/`, or personal data.
- All user-submitted engines (`/p/:slug/engine-frame/:id`) and gallery artworks (`/p/galeria/frame/:id`) must stay inside `<iframe sandbox="allow-scripts">` with strict no-network CSP (`default-src 'none'`).
