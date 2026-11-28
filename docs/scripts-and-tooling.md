# Scripts and Tooling

## npm Scripts

From `package.json`:

| Script                  | Command                                             | Purpose                          |
| ----------------------- | --------------------------------------------------- | -------------------------------- |
| `dev`                   | `next dev`                                          | Start local development server   |
| `build`                 | `next build`                                        | Create production build          |
| `build:e2e`             | `cp -n example.env.local .env.local && next build`  | Build with env bootstrap for E2E |
| `start`                 | `next start`                                        | Run built app                    |
| `typecheck`             | `./node_modules/.bin/tsc --project ./tsconfig.json` | Run TypeScript checking          |
| `lint`                  | `eslint && npm run typecheck`                       | Run linting and type checking    |
| `prepare`               | `is-ci \|\| husky \|\| true`                        | Set up Git hooks outside CI      |
| `release`               | `release-it`                                        | Create a release                 |
| `generate:resource`     | `hygen generate resource`                           | Legacy, see note below (broken)  |
| `postgenerate:resource` | `npm run lint -- --fix`                             | Runs after `generate:resource`   |
| `format:check`          | `prettier --check .`                                | Check formatting                 |
| `format`                | `prettier --write .`                                | Apply formatting                 |
| `sb`                    | `storybook dev -p 6006`                             | Start Storybook                  |
| `build-storybook`       | `storybook build`                                   | Build Storybook static output    |
| `test`                  | `jest --verbose`                                    | Run Jest tests                   |
| `test:cov`              | `jest --coverage --verbose`                         | Run Jest with coverage           |

## Tooling Summary

### Linting and formatting

Configured tools found:

- ESLint
- Prettier integration through ESLint plugin
- TypeScript strict mode

### Claude Code configuration audit

`node .claude/scripts/config-audit.mjs` (no install needed; `--json`, `--stamp` and `--update-state` options) checks `CLAUDE.md`, `.claude/agents`, `.claude/skills` and the Stop hook for drift. See `docs/contributing-notes.md`, "Claude Code Configuration".

### Commit hygiene

Configured tools found:

- Husky: `.husky/pre-commit` runs `npm run lint`, `npm run test:cov`, `npm run build`; `.husky/commit-msg` runs `npx commitlint --edit`
- CommitLint
- conventional commits

### Release tooling

`release-it` (config in `.release-it.json`) automates releases: `npm run release` runs it locally, and `.github/workflows/release.yml` runs it in CI (`npm run release -- --ci`) whenever a `dev` → `main` PR is merged. The `@release-it/conventional-changelog` plugin infers the version bump from conventional commits, updates `CHANGELOG.md`, and `release-it` tags the release as `v<version>` and publishes a GitHub release, which triggers the container build/deploy workflow — see [Deployment and Release](./deployment-and-release.md#operational-gaps) for the `GH_RELEASE_TOKEN` secret this depends on.

The root `README.md` also links directly to `CHANGELOG.md`, making release history part of the main repository navigation.

### Static analysis and CI

- `.github/workflows/build.yml` runs lint, coverage tests and a SonarQube scan on push/PR to `dev` (see [Deployment and Release](./deployment-and-release.md)).
- Jest coverage thresholds (`jest.config.ts`): branches, functions and lines at 80% globally.

### Dependency maintenance

- `.github/dependabot.yml` configures dependency update automation. Dependabot covers npm, GitHub Actions, and Docker ecosystems (weekly, PRs targeting `dev`), groups minor/patch npm updates, and excludes major-version bumps of `next`/`react`/`react-dom`/`node` from automated PRs.
- `package.json` records approved dependency install scripts in `allowScripts` (see [Setup and Installation](./setup-and-installation.md#dependency-install-scripts)); update it with `npm install-scripts approve <pkg>` when a dependency upgrade changes which packages have install scripts.
- `package.json` has no `overrides` or `resolutions` field; transitive versions come from the lockfile. `@commitlint/config-conventional` and `@release-it/conventional-changelog` both resolve the same `conventional-changelog-conventionalcommits` copy.

### Storybook

Storybook dependencies and scripts are present, indicating component exploration and isolated UI development support.

## Tooling Notes

- `generate:resource` is a leftover: Hygen is not in `package.json` dependencies and there is no `_templates/` directory (the project removed Hygen in March 2025). Running it will fail.
- Prettier formatting is enforced through `eslint-plugin-prettier` and can also be run directly with `npm run format` / `npm run format:check`. `npm run lint -- --fix` applies auto-fixable changes.
- ESLint enforces many custom architectural/performance restrictions such as sorted imports, `no-console` (except `warn`/`error`), test names starting with `should`, restricted MUI import paths, a ban on importing `next/link` directly (use `@/components/AppLink`), and React Hook Form performance rules.
- The `build:e2e` script bootstraps `.env.local` from `example.env.local` (using `cp -n` to avoid overwriting) before building. Useful in CI environments where `.env.local` is not committed.
