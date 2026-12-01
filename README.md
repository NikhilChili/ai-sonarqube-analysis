# AI SonarQube Analysis

A Next.js application that analyzes SonarQube issues in GitHub Pull Requests with Anthropic Claude,
explains each issue in developer-friendly language, suggests fixes, and (after human review) posts the
analysis as PR comments.

The application **never** modifies source code, approves PRs, or merges PRs. All suggestions are
applied manually by developers. No database is used — analysis lives in memory / frontend state, and
GitHub PR comments are the external record.

## Tech stack

| Area    | Technology                                                                         |
| ------- | ---------------------------------------------------------------------------------- |
| App     | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, shadcn/ui (Radix)    |
| API     | Next.js Route Handlers (`src/app/api`), Zod validation, Axios, `@anthropic-ai/sdk` |
| Tooling | TypeScript 6, ESLint 9 (flat config), Prettier, Jest (via `next/jest`)             |

> TypeScript is pinned to `~6.0` and ESLint to v9 because `eslint-config-next` does not yet support
> TypeScript 7 / ESLint 10.

## Project structure

```
src/
├── app/
│   ├── api/              # Route Handlers – the HTTP API (see "API" below)
│   ├── analyze/ results/ settings/ sign-in/   # Pages
│   └── layout.tsx, page.tsx
├── components/           # UI; ui/ = shadcn components
├── lib/                  # Client-side API client, hooks, utils
├── server/               # Server-only code used by the Route Handlers
│   ├── http/             # apiRoute() pipeline (auth, validation, errors), HTTP errors, logger
│   ├── auth/             # GitHub OAuth, encrypted session cookie, token verification
│   ├── github/ sonarqube/ ai/ comments/   # Integrations and business logic
│   ├── config/           # Zod-validated environment
│   └── services.ts       # Service singletons shared by all routes
└── shared/               # Types and helpers used by both client and server
test/                     # API e2e tests (call the Route Handlers in-process)
docs/architecture.md
```

## Prerequisites

- Node.js **20.9+** (developed on Node 24 — see `.nvmrc`)
- npm 10+

## Setup

```bash
npm install
cp .env.example .env      # then fill in values
```

### Environment variables

All variables live in `.env` in the project root. Next.js loads it for the server only; nothing
here is sent to the browser (none of them has the `NEXT_PUBLIC_` prefix).

| Variable                | Required from | Description                                                                                                              |
| ----------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `APP_URL`               | Sign-in       | Public URL of the app, default `http://localhost:3001`. GitHub redirects to `$APP_URL/api/auth/github/callback`.         |
| `GITHUB_CLIENT_ID`      | Sign-in       | GitHub OAuth App client ID ("Sign in with GitHub").                                                                      |
| `GITHUB_CLIENT_SECRET`  | Sign-in       | GitHub OAuth App client secret.                                                                                          |
| `SESSION_SECRET`        | Sign-in       | Encrypts the session cookie; at least 32 characters (`openssl rand -hex 32`).                                            |
| `GITHUB_ALLOWED_ORG`    | Sign-in       | Optional. Only members of this GitHub organization may sign in.                                                          |
| `ALLOWED_EMAIL_DOMAIN`  | Sign-in       | Optional. Users need a verified GitHub email in this domain.                                                             |
| `GITHUB_TOKEN`          | Phase 2       | GitHub token — required for private repos, recommended for all (see [GitHub token](#github-token)).                      |
| `SONARQUBE_URL`         | Phase 3       | SonarQube/SonarCloud base URL, e.g. `https://sonarcloud.io`. Must be `http(s)`.                                          |
| `SONARQUBE_TOKEN`       | Phase 3       | SonarQube **User token** (_My Account → Security_). Your account needs _Browse_ and _See Source Code_ on the project(s). |
| `SONARQUBE_PROJECT_KEY` | Phase 3       | Default project key (the `id=` value in the SonarQube project URL).                                                      |
| `SONARQUBE_PROJECT_MAP` | Phase 3       | Optional. Per-repo keys: `owner/repo=projectKey,owner/repo2=key2`. Takes precedence over `SONARQUBE_PROJECT_KEY`.        |
| `ANTHROPIC_API_KEY`     | Phase 4       | Claude API key from <https://console.anthropic.com>.                                                                     |
| `ANTHROPIC_MODEL`       | Phase 4       | Claude model ID. Recommended: `claude-opus-5-5`.                                                                         |

Every integration variable is optional, so the app starts without them. Values are validated
when the API first handles a request: an invalid value (e.g. a malformed `SONARQUBE_URL`) makes the API
routes return 500 and logs a clear message that never echoes secret values. `GET /api/health` reports only _whether_ each integration is configured.

## Running

```bash
npm run dev               # http://localhost:3001
```

The app runs on port **3001** because the GitHub OAuth App's callback URL is
`http://localhost:3001/api/auth/github/callback`. If you change the port, update `APP_URL` and the
OAuth App's callback URL too.

Production: `npm run build`, then `npm start`.

## Scripts

| Command             | Description                                                 |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Dev server on port 3001                                     |
| `npm run build`     | Production build                                            |
| `npm start`         | Serve the production build on port 3001                     |
| `npm run lint`      | ESLint                                                      |
| `npm run typecheck` | Generate route types and type-check                         |
| `npm test`          | Unit tests (`src/**/*.spec.ts`) and API e2e tests (`test/`) |
| `npm run format`    | Format with Prettier (`format:check` to verify)             |

Tests never use real credentials: `test/setup-env.js` removes every secret that `next/jest` loads
from `.env`.

## GitHub token

Create a **fine-grained personal access token** (GitHub → Settings → Developer settings →
Fine-grained tokens) and grant it access **only to the repositories you want to analyze**:

| Permission    | Access         | Needed for                                 |
| ------------- | -------------- | ------------------------------------------ |
| Metadata      | Read           | Always (granted automatically)             |
| Pull requests | Read           | Phase 2 — PR details, changed files, diffs |
| Contents      | Read           | Phase 2+ — private repository file access  |
| Pull requests | Read and write | Phase 5 — posting comments (upgrade later) |

For organization repositories an org owner may need to approve the token (and authorize SSO).
Without a token only **public** repositories work and GitHub allows just 60 requests/hour; the API
logs a warning at startup. The token is only ever sent from the backend in the `Authorization` header.

## Verify the health check

```bash
curl http://localhost:3001/api/health
```

Expected response:

```json
{
  "status": "ok",
  "service": "ai-sonarqube-issue-fixer-api",
  "uptime": 12,
  "timestamp": "2026-11-03T12:00:00.000Z",
  "integrations": { "github": false, "sonarqube": false, "anthropic": false }
}
```

## API

| Method | Path                                 | Description                                                                                     |
| ------ | ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                        | Liveness and which integrations are configured                                                  |
| POST   | `/api/github/pull-request`           | PR metadata + changed files with diffs (read-only)                                              |
| POST   | `/api/sonarqube/pull-request-issues` | SonarQube issues related to the PR (read-only)                                                  |
| POST   | `/api/ai/analyze-issue`              | Claude explanation + fix for one issue: `{"url", "issueKey"}`                                   |
| POST   | `/api/ai/commit-suggestion`          | Optional: exact line replacement for a one-click GitHub suggestion: `{"url", "issueKey"}`       |
| POST   | `/api/github/comments/preview`       | Where each analysis would be posted (read-only): `{"url", "issueKeys", "suggestionIssueKeys"?}` |
| POST   | `/api/github/comments`               | Post/update PR comments for analyzed issues (same body)                                         |

```bash
curl -X POST http://localhost:3001/api/github/pull-request \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://github.com/octocat/Hello-World/pull/1"}'
```

Response (abridged):

```json
{
  "pullRequest": {
    "owner": "octocat",
    "repo": "Hello-World",
    "number": 1,
    "title": "Edited README via GitHub",
    "state": "closed",
    "draft": false,
    "author": "unoju",
    "baseRef": "master",
    "headRef": "patch-1",
    "headSha": "7044a8a032e85b6ab611033b2ac8af7ce85805b2",
    "commits": 1,
    "additions": 6,
    "deletions": 1,
    "changedFiles": 1
  },
  "files": [
    {
      "filename": "README",
      "previousFilename": null,
      "status": "modified",
      "additions": 6,
      "deletions": 1,
      "patch": "@@ -1 +1,6 @@ ...",
      "patchTruncated": false
    }
  ],
  "filesTruncated": false
}
```

**URL validation** (shared by frontend and backend, `src/shared/github.ts`, also copied into the frontend): only
`https://github.com/<owner>/<repo>/pull/<number>` URLs (the `https://` prefix is optional), optionally
followed by `/files`, a query or a fragment. The body must be JSON (`Content-Type: application/json`). Credentials in the URL, other hosts/ports, and malformed owner/repo/number are rejected
with `400`.

**Limits and reliability**

- Up to **300 changed files** per PR (`filesTruncated: true` beyond that) and **20,000 characters per
  patch** (`patchTruncated: true`). GitHub itself omits patches for binary and very large files.
- 10 s timeout per GitHub request; up to 2 retries with backoff for network errors, 502/503/504, and
  secondary rate limits with a short `Retry-After`. Primary rate-limit exhaustion fails fast.
- Errors map to clear responses: `404` PR not found / no access, `429` rate limited (with reset
  time), `502` bad token, permission denied or GitHub unavailable, `504` GitHub timeout. Messages never
  contain the token or raw GitHub responses.
- The current PR is held in React state only (survives navigation between pages, cleared on refresh).
- **Recently analyzed** (Dashboard, below Backend status): the last 50 analyzed PRs are kept in the
  browser's `localStorage` only — URL, title, state, time and issue count; no code, diffs or issue
  details, and nothing is stored on the backend. Shows 3 entries, "Show more" lists all (10 visible,
  then scrolls). Click an entry to analyze it again; the trash icon clears the history.

## SonarQube integration

`POST /api/sonarqube/pull-request-issues` takes the same body as the GitHub endpoint
(`{"url": "https://github.com/owner/repo/pull/123"}`) and returns the issues related to that PR.

**Which project?** `SONARQUBE_PROJECT_MAP` entry for `owner/repo`, otherwise `SONARQUBE_PROJECT_KEY`.
If none of the PR's files exist in that project, the response includes a note suggesting a mapping.

**How issues are related to the PR** (`scope` on every issue):

| Scope           | Meaning                                                            |
| --------------- | ------------------------------------------------------------------ |
| `pull-request`  | Reported by SonarQube's analysis of this PR — introduced by the PR |
| `changed-lines` | Existing issue on lines the PR adds or removes                     |

- **PR analysis available** (SonarQube Developer Edition+, SonarCloud, or the community branch plugin)
  and SonarQube has analyzed this PR → `mode: "pull-request"`; issues come from
  `api/issues/search?pullRequest=<n>`.
- **Otherwise** (e.g. **Community Edition**) → `mode: "branch"`: open issues from the project's latest
  analysis are matched to the PR's changed files by path, and **only issues on changed lines** are
  returned (diff hunks are parsed; both base and head line numbers are checked, since the analyzed code may be either side). Issues
  elsewhere in the changed files are not shown.
  Issues _introduced_ by an open PR are not visible until it is merged and analyzed — the response
  `notes` say so explicitly.
- Each issue includes key, rule (+ name), severity, type, software qualities (maintainability /
  reliability / security, from SonarQube impacts), message, file, lines, effort, tags, a link to the
  SonarQube UI, and ±5 lines of the **analyzed** source (`api/sources/raw`) so line numbers match.

**Limits:** up to 5,000 project issues scanned (10 pages × 500), 500 issues returned, source context
for up to 50 files, 40 lines per snippet. 15 s timeout per SonarQube request with the same retry
policy as GitHub. Errors: `503` not configured, `400` no project key for the repo, `404` project not
found / no access, `502` bad token or missing permission, `504` timeout.

## Claude analysis (Phase 4)

Each SonarQube issue is analyzed **individually** (`POST /api/ai/analyze-issue`):

1. The backend looks the issue up in the SonarQube results it fetched itself (client-supplied code is
   never accepted) and builds a minimal prompt: rule + name, severity, type, message, file, lines,
   ±5 lines of analyzed source with the issue lines marked, and the PR diff hunk touching those
   lines. **Secret-looking values** (tokens, keys, passwords, private keys, credentials in URLs) are
   redacted first; the count is reported to the UI.
2. Claude (`ANTHROPIC_MODEL`, `effort: high`) answers with **structured JSON**
   (`output_config.format`) — `explanation`, `impact`, `suggestedFix`, `fixExplanation`, `risk`,
   `confidence`. The system prompt asks for idiomatic minimal resolutions (e.g. `a || b` → `a ?? b`
   when only null/undefined should fall back), forbids inventing code, requires low confidence when
   context is insufficient, never claims a fix is guaranteed, and treats repository content as
   untrusted (prompt-injection safe).
3. The response is validated with Zod (strict shape, length limits); refusals, truncation and
   invalid JSON become clear errors. Issue identity (`issueKey`, `rule`, `severity`, `filePath`,
   `lineNumber`) comes from SonarQube, not from the model.

Reliability: 120 s timeout, SDK retries (429/5xx with `retry-after`), at most 3 concurrent Claude
requests, cached system prompt, and server-side `fallbacks: "default"` (re-runs on Anthropic's
recommended model if a safety classifier declines). Analyses are kept **in memory for 1 hour** so
the reviewed result can be posted; nothing is persisted.

## GitHub PR comments (Phase 5)

1. Analyze issues ("Suggest a fix with Claude" per issue, or "Suggest fixes (N)" for all). Analyzed
   issues are ticked for posting; untick any you don't want.
2. **Post Comments to GitHub** opens a confirmation showing exactly what will be published
   (read-only preview): inline on the diff vs. general comment, new vs. update.
3. On confirm, the backend posts **only analyses it generated** (the client sends issue keys, never
   comment text):
   - **Inline review comment** (`side: RIGHT`, head commit) when the issue line is part of the PR diff,
     otherwise — or if GitHub rejects the line — a **general PR comment**.
   - Every comment starts with a hidden marker (`<!-- ai-sonar-fixer:issue=<key> -->`); re-posting
     **updates** the existing comment written by the same GitHub user instead of duplicating it.
   - Model text is sanitized for Markdown (no @mentions, raw HTML or forged markers); the fix uses a
     fence that the code cannot break out of.
   - Writes are spaced 1 s apart and only retried on explicit rate-limit waits.
   - The app **never approves, requests changes on, or merges** a PR.

### Optional: one-click "Commit suggestion"

For an analyzed issue you can click **Prepare one-click suggestion**. Nothing is prepared or
attached otherwise. The backend then:

1. checks that the issue's lines (max 30) are **all part of the PR diff** (GitHub only accepts
   suggestions there), that the **PR head version of those lines matches exactly what SonarQube
   analyzed** (otherwise the suggestion could replace the wrong code), and that they contain no
   secret-like values;
2. asks Claude for the **exact replacement of exactly those lines** (`POST /api/ai/commit-suggestion`).
   If the proper fix needs changes outside the lines (e.g. a refactor), Claude says so and no
   suggestion is offered – the reason is shown instead.

The UI shows a before/after diff and an **Attach to the GitHub comment** checkbox (on after you
prepare it; untick or discard any time). When posting, attached suggestions become a GitHub
`suggestion` block in a (multi-line) inline review comment, so reviewers get a **Commit suggestion**
button – applying it is still their decision. A suggestion is skipped (with a note) if the PR got new
commits since it was prepared, if the comment can't be inline, or if an earlier comment for the issue
is anchored to different lines.

Token permissions for posting: fine-grained _Pull requests: Read and write_, or classic `repo`.

## Adding shadcn/ui components

```bash
npx shadcn@latest add <component>
```

The current shadcn registry imports `cn` from the `cn` npm package. This project uses the classic local
helper in `src/lib/utils.ts` (`clsx` + `tailwind-merge`) instead, so after adding a component:

1. Replace `import { cn } from "cn"` with `import { cn } from "@/lib/utils"`.
2. Run `npm uninstall cn` if the CLI added it, and check that `package.json`
   still lists `next`, `react` and `react-dom` (the CLI has been seen to drop them).
3. Run `npm run format`.

## Security principles

- Secrets exist only in server environment variables, read by `src/server`; the browser only talks to same-origin `/api/*`.
- PR code is untrusted input: it is never executed, and only minimal context will be sent to Claude.
- AI output is validated before display or posting, and is never executed.
- The app never auto-applies fixes, approves, or merges PRs.

See [docs/architecture.md](docs/architecture.md) for more detail.
