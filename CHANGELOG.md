# Changelog

All notable changes to Session Studio are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.2] - 2026-12-25

### Fixed

- Removed `@opencode/plugin` from runtime imports and package dependencies: `src/index.ts` exports a plain plugin definition and `src/rpc.ts` exports a plain RPC definition with the same local reserved-error-name check. `npm audit` and `npm audit --omit=dev` now report **0 vulnerabilities** (previously 16 vulnerabilities including high `tar`, all from `@opencode/plugin`). `@opencode/plugin` is no longer needed at all; only `typescript` and `@types/node` remain dev dependencies.
- Expanded `tests/server.test.mjs` to call the real `plugin.setup`: verifies skill/tool/RPC registration and disposal, root-session rename validation and subagent skipping, `session.renamed` title polishing, a valid model suggestion, and local RPC fallback using the fixed `palette` icon rule (56 tests).

### Added

- README **Manual hub check** recorded against OpenCode Desktop **1.1.1** with bundled server CLI `2.6.7`: pin/unpin, hide/restore, and confirmed deletion of a root with subagent child, using throwaway sessions that were cleaned up afterward.
- CI runs `npm audit --omit=dev` alongside typecheck, tests, and pack dry-run.

## [0.1.1] - 2026-12-25

### Fixed

- Local suggestion fallback icon rules now use bundled picker icons: UI/design/theme prompts map to `palette` and game/play prompts map to `puzzle` (previously `pen-tool` and `gamepad-2` were not in `PICK_ICONS`, so they never matched). All 25 local icon rules now resolve to valid icons.
- Strict TypeScript errors: typed the server RPC `kind` as `SuggestKind`, typed the naming helpers, and added a guarded `checked.error` branch in suggestion parsing.

### Added

- `tsconfig.json` and `npm run typecheck` (strict `tsc --noEmit`), wired into CI and both publish workflows.
- Server contract tests importing `src/index.ts` and `src/rpc.ts` to verify plugin and RPC ids, schemas and icon enums.
- Root `"type": "module"` with a `gui/package.json` CommonJS override, removing Node's module-type warnings while keeping the Desktop GUI files CommonJS.

## [0.1.0] - 2026-12-25

Initial release of Session Studio for OpenCode Desktop.

### Added

- **Status and error tooltips:** hovering failed/interrupted/working status icons shows the reason (failed sessions read the newest error `message` and HTTP status from the session's recent messages), and pinned, hidden, archived-project and hidden-project markers explain themselves. The session metadata line also includes the status explanation in its tooltip.
- **Session Studio hub:** an `x-large` dialog with a projects -> root sessions -> subagents tree, showing live working state, session/agent labels, dates and times, subagent counts, and collapsible project and subagent branches (subagent branches start collapsed once, while user expansions survive reloads).
- **Search and filters:** search across session title, agent, working directory, project name, project path and project ID; All, Pinned, Archived and Hidden filters; project selection; refresh button.
- **Session actions:** rename, custom icon and color, pin/unpin (native `★` badge and pinned filter), archive/restore, hide/show from the native sidebar list, and delete with a destructive confirmation dialog that warns when subagents will be deleted too.
- **Project actions:** rename (display name only), custom icon and color written natively as a 64x64 SVG badge via `icon.override` plus `color`, and hide/show in the hub project list. No project deletion.
- **Icon pack:** 64 curated Lucide icons from `lucide-static@1.96.0`, normalized to 24x24 `currentColor` SVGs at 1.9 stroke; icon picker with 52 labelled identity icons and 20 accent colors; session colour uses a full colour tile with white glyph; generated `gui/icon-data.js` for project badge data URLs; hub matches native `icon.override` badges back to icon names so server project icons display even without local prefs.
- **Entry points:** always-visible titlebar **Studio** button, `Session Studio: Open hub` command (`Mod+Shift+M`, slash `/studio`), `Session Studio: Rename current session` and `Session Studio: Pin or unpin current session` commands, and native session-row right-click menu items for open hub, rename, pin, hide, archive and delete.
- **Session naming tool:** server plugin tool `name_session` that validates and applies 2-7 word, at most 60-character descriptive titles to root sessions and skips subagent sessions.
- **Automatic title polish:** listens for `session.renamed` and replaces empty or clearly generic titles (`handoff`, `new session`, `untitled`, etc.) with a title derived from the first user prompt.
- **Session naming skill:** bundled `session-naming` skill (`skill/SKILL.md`) describing when and how the assistant should call `name_session`; the server plugin registers it automatically, and local install also copies it to `~/.config/opencode/skills/session-naming/SKILL.md`.
- **Local install script:** `scripts/install.mjs` copies the plugin (including `skill/`) into `~/.config/opencode/plugins/session-studio` and copies the skill into `~/.config/opencode/skills/session-naming`.
- **Icon tooling:** `scripts/fetch-icons.mjs` pins the Lucide version and fetches/normalizes the icon subset plus license; `scripts/build-icons.mjs` regenerates `gui/icon-data.js`.
- **Tests:** unit tests covering title sanitization/validation, generic-title polish from real message shapes, state normalization, native ownership specs, tree flattening/filtering/search, branch auto-collapse, icon art and badge data URLs.
- **Collapse all / Expand all** button in the hub header: collapses or opens every project and every subagent branch; works in normal, search and filter views (search/filter use temporary overrides that reset when the query or filter changes).
- **Project sorting:** compact **Last used** (default), **Created** and **A–Z** cycling sort control on the **PROJECTS** heading reorders the single project list (no sub-grouping by renamed/custom icon), right project cards and root sessions inside each project; Last used uses only session update timestamps so renaming or changing icons does not move a project.
- **Sidebar cleanup:** removed the no-op **All projects** row and per-project trailing session counts; **PROJECTS · N** shows total project records, the scope toggle shows the current scope and count, and **Show all projects** appears only while a project is selected.
- **Icon pack v2 / colours:** curated 64-icon Lucide set (52 identity icons) within OpenCode Desktop's 64-custom-icon limit, 1.9 stroke, labelled picker buttons with large preview, 20 accent colours, and full-colour session tiles when a colour is set.
- **Native project icons:** project icons are saved as a 64x64 SVG badge (`icon.override`) with color via `PATCH /api/project/:id`; `gui/init.js` overlays native `icon.override` badges onto hub project rows so server project icons render even when local Store prefs are missing or stale.
- **Suggest name and icon** button (sparkles) on project and session rows: calls the `session-studio` / `suggest` RPC, which asks a free `opencode` model for a name + icon from the identity pack, validates it, and applies it. Project suggestions PATCH both `name` and native `icon.override`; session suggestions PATCH `title` and store the hub icon. When free models are quota-limited or unavailable, a deterministic local fallback produces a name from the first prompt/title and a keyword-matched icon (`source: "local"`).
- **Active project scope:** hub default lists active projects that have root sessions, with an **Active (N) / All (N)** scope toggle; archived, empty and temp-path projects carry badges and remain available under All.
- **Subagent run readability:** expanded branches cap at 20 child rows with a `Show 50 more subagents` step; root rows show top agent counts, failed/interrupted/working rollups and per-child status icons using session `outcome` and busy/idle timestamps.
- **Server RPC contract:** `src/rpc.ts` (`@opencode/plugin/rpc`) registers `suggest`; `src/suggest.ts` holds the shared 52-icon list, free-model list, prompt builder, JSON parser, local fallback and error helpers; package export `./rpc` added.
- **Docs and metadata:** README, MIT LICENSE, THIRD_PARTY_NOTICES and this changelog; source at [github.com/NobleChicken97/opencode-session-studio](https://github.com/NobleChicken97/opencode-session-studio) and published on npm as [`opencode-session-studio`](https://www.npmjs.com/package/opencode-session-studio).
- **CI and automated npm releases:** GitHub Actions CI runs tests and `npm pack --dry-run`; pushing a `v*` tag verifies the tag matches `package.json` and publishes with provenance through npm Trusted Publishing (OIDC), with no npm token stored in the repository. A second workflow mirrors each release to GitHub Packages as `@noblechicken97/opencode-session-studio` using `GITHUB_TOKEN` (`packages: write`).

### Changed

- The **All**, **Pinned**, **Archived** and **Hidden** filter buttons share a compact fixed height and tighter padding, so the active **All** button no longer looks oversized next to the search box.
- The sidebar project-scope toggle shows the **current** scope and its count in a smaller label (`Active (N)` while active projects are shown, `All (N)` while all projects are shown) instead of the target scope; clicking switches between them.
- The hub header counts root sessions explicitly (`N root sessions · M projects`) so it no longer looks like a session/project mismatch.

### Fixed

- Custom icon fallback to the folder glyph on pin, rename, palette, sparkles, trash and other actions: OpenCode Desktop registers at most 64 custom SVG icons per plugin (`MAX_ICONS_PER_PLUGIN = 64`). The pack is now a curated 64-file Lucide set (52 picker identity choices) covering all action icons and project icons; `fetch-icons.mjs` rejects >64 icons and prunes stale SVGs, `install.mjs` mirrors removed icons out of the installed copy, and tests assert the 64-file limit.
- Delete confirmation now checks the full session tree, so it warns about subagent deletion even when filters hide the child rows; saved preferences and collapsed state are cleared for the deleted session and all descendants.
- Project rows now show raw root-session and subagent totals from the full session list instead of counts derived from visible rows.
- The icon picker returns to the Session Studio hub after applying an icon or closing when it was opened from the hub.
- Automatic title polish now handles the real session message shape returned by the session context API (role in `type`, text in `text`/`parts`/`content`), so generic titles are polished on live sessions.
- The server plugin registers the bundled `session-naming` skill automatically from `skill/SKILL.md`, so published installs need no separate global skill copy.
- The synthetic **Ungrouped** project row no longer offers project-only actions (rename, icon, hide) that cannot apply to sessions without a real project.
- The **Hidden** filter now shows hidden projects even when they have no hidden sessions, so they can be restored; filter views auto-expand branches to reveal hidden or pinned subagents. Hiding a project shows a toast pointing to the Hidden filter.
- Collapse/expand buttons on projects and subagent branches now work while searching or while a non-All filter is active; those views use temporary collapse overrides that reset when the query or filter changes.
- Colour swatches in the icon picker now apply immediately (project `PATCH /api/project/:id` with a recoloured SVG badge, or session Store update) and keep the picker open; a coloured tile with a white check shows the active colour. Previously a colour click only staged the colour until an icon was clicked.
- Coloured sessions now also append an approximate coloured-dot marker to their native Desktop row badge (`Sessions.SetOwner` badge); true tab/sidebar row background colours are not exposed by the plugin API.

### Security

- The GUI plugin requests only the `server-write` capability, needed for local session/project PATCH and session DELETE requests.
- Deletion of a session always requires explicit confirmation; nothing is deleted on a single click or by the naming tool.
- Plugin preferences are stored locally in the GUI plugin Store (`state`); the plugin makes no external network calls and has no telemetry.
