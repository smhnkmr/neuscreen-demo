# Contributing to neuscreen

Thanks for taking an interest. Issues and pull requests are both welcome.

## Before you start

For anything beyond a small fix, open an issue first. It's cheaper to disagree about an approach in a paragraph than in a diff.

## Developer Certificate of Origin

Every commit must be signed off. Add `-s` to your commit:

```bash
git commit -s -m "fix: handle empty transcript"
```

That appends a line to your commit message:

```
Signed-off-by: Your Name <your.email@example.com>
```

This is the [Developer Certificate of Origin](https://developercertificate.org/) — a one-line statement that you wrote the code, or otherwise have the right to submit it under this project's license. It is not a copyright assignment. You keep ownership of your work.

A CI check enforces this. If you forget, `git commit --amend -s` fixes the last commit, or `git rebase --signoff HEAD~N` fixes the last N.

## Development setup

See the [README](README.md). Each app under `apps/` installs independently — there's no root workspace.

## Testing

`apps/server` and `apps/mcp` have Vitest suites under `test/` — run `npm test` in either directory. The server tests drive the Express app through supertest against an in-process Postgres (PGlite, built from the migrations in `apps/server/drizzle/`), with R2, Deepgram, Anthropic and Resend replaced by in-memory fakes, so they need no credentials or network.

The extension and web app have no automated tests, so please still describe in your PR how you verified the change: what you ran, what you clicked, what you expected.

## Commit messages

Conventional commits (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`) — the history already follows this and it keeps the changelog readable.

## Scope

Changes most likely to be merged:

- Bug fixes with a clear reproduction
- Extension reliability on sites that break capture
- MCP output formatting improvements
- Documentation, especially local setup on Linux or macOS

Changes that need discussion first:

- New external service dependencies
- Database schema changes
- Anything altering the auth flow

## License

Contributions are accepted under the project's [FSL-1.1-ALv2 license](LICENSE). By signing off on your commits you confirm you have the right to submit them under those terms.
