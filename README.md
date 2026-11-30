# AI SonarQube Issue Fixer

A web application that analyzes SonarQube issues in GitHub Pull Requests with Anthropic Claude,
explains each issue in developer-friendly language, suggests fixes, and (after human review) posts the
analysis as PR comments.

The application **never** modifies source code, approves PRs, or merges PRs. All suggestions are
applied manually by developers. No database is used — analysis lives in memory / frontend state, and
GitHub PR comments are the external record.

## Projects

| Folder                  | What                                   | Default port             |
| ----------------------- | -------------------------------------- | ------------------------ |
| [`backend/`](backend)   | NestJS API — GitHub, SonarQube, Claude | `PORT` in `backend/.env` |
| [`frontend/`](frontend) | Next.js dashboard                      | 3001                     |

They are independent projects: each has its own `package.json`, lockfile and `node_modules`, and is
installed, built and deployed separately. See each folder's README for setup, scripts and details.

Both contain an identical `src/shared` folder with the API contract types and helpers. **When you
change an API contract, make the same change in both.**

## Quick start

```bash
# terminal 1 – backend
cd backend
npm install
cp .env.example .env          # fill in tokens; PORT=3000
npm run start:dev

# terminal 2 – frontend
cd frontend
npm install
cp .env.example .env.local    # API_URL=http://localhost:3000
npm run dev                   # http://localhost:3001
```

See [docs/architecture.md](docs/architecture.md) for how the pieces fit together.
