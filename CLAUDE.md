# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start dev server (Turbopack, default bundler)
npm run build        # Production build (Turbopack, default bundler)
npm run lint         # ESLint + TypeScript check
npm run typecheck    # TypeScript only
npm run test         # Jest (all tests)
npm run test:cov     # Jest with coverage (80% branch/function/line thresholds)
npm run sb           # Storybook on port 6006
npx playwright test  # E2E tests (requires: npx playwright install)
node .claude/scripts/config-audit.mjs  # audit CLAUDE.md, agents, skills and hooks for drift (no install needed)
```

Run a single Jest test file:

```bash
npx jest src/redux/parseError.test.ts --verbose
```

Run Jest tests matching a name pattern:

```bash
npx jest --testNamePattern="should parse error"
```

**Pre-commit hook** (runs automatically on every commit): `lint` → `test:cov` → `build`. All three must pass. Expect 1–2 minutes per commit.

## Architecture

The app is a Next.js 16 App Router frontend with four distinct layers:

```
src/app/          → thin route entry points (page.tsx files)
src/features/     → page-level components with all business logic
src/components/   → reusable UI primitives (no business logic)
src/redux/        → RTK Query API slices + login slice + store
src/hooks/        → custom hooks (no auth hook — see Authentication)
src/services/     → non-UI engines: resumableUpload/ (browser), runs-on-server-side/ (server only)
src/models/       → TypeScript interfaces for API shapes
src/utils/utils.ts → pure transform/display helpers
```

**Route → Feature mapping:**

- `/` → proxy redirects to `/videos`
- `/upload-video` → `UploadVideo` (staff only: the navbar entry is gated on `selectIsStaff`; resumable chunked uploads go through the BFF proxy)
- `/login` → `LoginPage`
- `/videos` → `VideosListingPage`
- `/videos/results` → `SearchResultsPage`
- `/videos/[videoId]` → `VideoDetail` (uses slug, not numeric ID)

## Authentication

Auth has no `useAuth` hook. It is split across four places:

1. **`src/proxy.ts`** — Node.js runtime (Next 16 proxy), runs on every request. Reads the `access` HttpOnly cookie, validates JWT expiry locally (no network call), and redirects unauthenticated requests to `/login?redirect_to=<path>`.
2. **`src/app/login/actions.ts`** — Next.js server action `loginAndSetCookie`. POSTs Google `access_token` to `POST /api/v1/users/login`, sets the HttpOnly cookie, returns data. The client then dispatches `loginActions.login(data)` to update Redux.
3. **`src/redux/customBaseQuery.ts`** — sends all API calls to the BFF proxy `src/app/bff/[...path]/route.ts`, which reads the HttpOnly cookie and attaches the `Bearer` token server-side. The token never reaches client JS, Redux or `localStorage`. Any `401` response dispatches `logout()` (from `src/redux/login/actions.ts`), resetting Redux login state.
4. **`src/features/AuthSession`** — client component mounted in `src/app/layout.tsx` (renders nothing). On load and on every navigation to a non-public route it calls `GET /users/me` through the BFF (`useLazyGetMeQuery`, always a fresh request) to validate the Bearer token with the backend. On success the user lands in `login.currentUser` (`selectCurrentUser`, `selectIsAuthenticated`, `selectUserRole`) and `session.user_info` is synced; on `401` it redirects to `/login?redirect_to=<path>`; other failures keep the session.

The proxy fails closed: every route needs auth unless listed in `PUBLIC_ROUTES` (`src/constants/constants.ts`, checked with `isPublicRoute`).

`MainLayoutContainer` does NOT enforce auth — it is purely layout.

## RTK Query Infinite Scroll Cache

`getEvents` and `recommendation` both use a custom accumulation strategy that lets infinite scroll work without pagination-keyed cache entries:

- **`serializeQueryArgs`**: excludes `page` from the cache key — all pages of the same filter share one cache entry
- **`merge`**: if `page === 1`, resets `results` to `[]`; otherwise appends results deduped by `id`
- **`forceRefetch`**: uses `lodash/isEqual` to deep-compare args

This means when a filter changes, setting page back to 1 (via `setPage(1)` in `useVideoQueryManager`) causes `merge` to clear and repopulate the cache correctly.

## Feature Flags

Feature flags in `src/constants/featureFlags.ts` can be overridden via URL query params during development:

```
/videos?darkModeSwitcher=true
```

`useFeatureFlags` reads `useSearchParams()` and applies: URL param > config > version check (`package.json` version `>= minVersion`, compared numerically by a local `isVersionAtLeast`; no `semver` dependency). The `darkModeSwitcher` flag is `enabled: false`; the upload-video menu item is gated by the user's `is_staff` flag, not a feature flag.

## Key ESLint Rules That Will Catch You

- **Imports**: must be sorted in groups (builtin → external → internal `@/` → parent/sibling). `import/order` is enforced as an error.
- **Test names**: `it()` and `test()` names must start with `"should"` — use `it("should …")` or `test("should …")`. (`it.each`/`test.each` names are not linted; keep them `"should …"` by convention.)
- **React Hook Form**: `watch()`, `formState` destructuring, and `control` property access are all `no-restricted-syntax` errors. Use `useWatch`, `useFormState`, and pass `control` as a prop.
- **`React.use*`**: accessing hooks via `React.useX` is restricted; import the hook directly.
- **Links**: `next/link` is a `no-restricted-imports` error everywhere except `src/components/AppLink/**`. Use `import Link from "@/components/AppLink"`; it always sets `prefetch={false}` and has no `prefetch` prop.
- **`no-console`**: only `console.warn` and `console.error` are allowed.
- **Max line length**: 130 characters.
- **Double quotes** enforced by Prettier via ESLint.

## Google Analytics Tracking

Custom GA events are pushed to the GTM `dataLayer` via `trackEvent`/`GA_EVENTS`/`ANALYTICS_CATEGORY` in `src/utils/analytics.ts` — see that file for the full event catalog and naming convention (event names are `lower_snake_case`, grouped into categories).

**Any task that adds or changes a frontend feature, page, component, or user-facing interaction (buttons, links, forms, filters, navigation, player controls, etc.) must invoke the `ga-event-tracker` agent (`.claude/agents/ga-event-tracker.md`) before being considered done**, so the new interaction gets instrumented consistently and the coverage gate stays green. Do this automatically — don't wait for the user to ask for tracking.

## Notification System

`notificationManager` (exported from `src/components/Notification/notification.tsx`) is a singleton accessible outside React. `customBaseQuery` uses it directly to show API error toasts. Inside components use the `useNotification()` hook instead.

## Architecture Guardian

**Any task that adds or changes code, config, dependencies, CI or Docker files must invoke the `architecture-guardian` agent (`.claude/agents/architecture-guardian.md`) before being considered done** (and before `ga-event-tracker`). It enforces the layering, auth/token, security-header, dependency, testing and accessibility rules from the architecture advisory. Do this automatically.

## UI Design Guidelines

**Any task that adds or changes rendered UI (a page, feature component, shared component, `styled.tsx`, theme/colors, or any color, typography, spacing, radius or shadow) must invoke the `ui-design-guidelines` agent (`.claude/agents/ui-design-guidelines.md`) before being considered done**, after `architecture-guardian` and before `ga-event-tracker`. It audits the changed UI against the project's visual rules (MUI theme tokens, flat colors, one focal element per page, restrained borders/radius, contextual data) and fixes violations in place. Skip it for changes with no rendered UI surface. Do this automatically — don't wait for the user to ask for a design review.

## SonarQube Fixer

CI scans every push to `dev`/`main` and every PR to `dev` with SonarQube. When the user asks to fix Sonar issues or a failed quality gate, invoke the `sonarqube-fixer` agent (`.claude/agents/sonarqube-fixer.md`). It reads the open issues for the branch or PR from the Sonar Web API (needs `SONAR_HOST_URL` and `SONAR_TOKEN` in the environment, or an exported issue list), fixes them in place, and verifies with lint and tests. It does not run on every task, never suppresses issues to get green, and never writes to the Sonar server. Run `architecture-guardian` on the resulting diff.

## Documentation Pipeline

**Any task that adds or changes code, config, dependencies, CI or Docker files must run the documentation skills, in order, after `architecture-guardian` and `ga-event-tracker` and before being considered done:**

1. `update-project-docs` — sync the docs with the diff
2. `documentation-generator` — create docs that are still missing (new modules, hooks, endpoints)
3. `documentation-reviewer` — docs-to-code consistency check and repair

The doc map and rules shared by the three skills live in `.claude/references/documentation-pipeline.md`. Do this automatically. If the docs already match the code, say "Documentation is already synchronized". The `Stop` hook in `.claude/settings.json` (`.claude/hooks/docs-sync-check.mjs`) backs this up: when `src/`, config, dependency, Docker or CI files changed but no documentation did, it blocks the stop once and asks for the pipeline. Each of these skills (and `code-review`) verifies its own paths and tables at the start of a run and patches its `SKILL.md` when it finds drift. `CHANGELOG.md` is generated by `release-it`; never hand-edit it.

## Claude Config Maintenance

**Any task that adds or changes code, config, dependencies, CI or Docker files must finish by invoking the `claude-config-maintainer` agent (`.claude/agents/claude-config-maintainer.md`)**, after the documentation pipeline. It runs `node .claude/scripts/config-audit.mjs`, checks whether the finished change means an agent, skill or rule should be updated, researches official documentation only when a tracked dependency moved (ledger in `.claude/maintenance/state.json`), patches drift, and records a review stamp. Most runs change nothing. Do this automatically.

Each topic has one owner file (the map is in the agent); other files link to it instead of restating it. Shared protocols live in `.claude/references/` (`self-healing.md`, `documentation-pipeline.md`). The `Stop` hook blocks once when the audit finds errors or when a code change has not been reviewed.

## Branching and CI

- All PRs target `dev`. Never commit directly to `main`.
- Merging `dev` → `main` triggers automated release via `release-it`.
- Lint CI runs on push/PR to `dev`.
- Conventional commits are enforced by `commitlint` via the commit-msg hook.

## Path Alias

`@/` maps to `src/`. Use it for all non-relative imports within the project.
