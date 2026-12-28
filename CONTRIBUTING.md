# Contributing

Thank you for your interest in contributing.

## Getting Started

1. Fork the repository (external contributors) or clone directly (org members).
2. Create a branch from `main` following the naming convention below.
3. Make your changes following the conventions in this guide.
4. Open a pull request against `main`.

## Branch Naming

| Type | Pattern | Example |
|------|---------|---------|
| Feature | `feat/<short-description>` | `feat/add-oauth-login` |
| Bug fix | `fix/<short-description>` | `fix/null-pointer-auth` |
| Chore | `chore/<short-description>` | `chore/update-deps` |
| Docs | `docs/<short-description>` | `docs/improve-readme` |
| Hotfix | `hotfix/<short-description>` | `hotfix/cve-patch` |

Lowercase with hyphens only. No underscores, no camelCase.

## Commit Conventions

Format: `type(scope): short description`  ([Conventional Commits](https://www.conventionalcommits.org/))

| Type | Use for |
|------|---------|
| `feat` | New features |
| `fix` | Bug fixes |
| `docs` | Documentation only |
| `refactor` | Restructuring, no behavior change |
| `test` | Tests added or updated |
| `chore` | Maintenance, dependency updates |
| `ci` | CI/CD pipeline changes |
| `perf` | Performance improvements |

- Subject line: ≤ 50 chars, imperative mood, no trailing period
- Body: optional — explain *why*, not *what*; wrap at 72 chars
- Breaking changes: `!` after type + `BREAKING CHANGE:` in footer

## Pull Requests

- One concern per PR
- Reference related issues: `Closes #123`
- Fill in the PR template completely
- PRs must pass all CI checks before requesting review
- Reviewed by CODEOWNERS (solo-maintainer mode: 0 approvals required)
- Resolve all review comments before merging
- Squash merge only

## Development Setup

```bash
git clone https://github.com/scanady/otium-advisor.git kumiren
cd kumiren
npm install
npm run sample     # develop against the made-up household, never your own plan
```

## Testing

```bash
npm test
npm run typecheck
npm run check:format
```

All tests must pass. New features must include tests.

More: [Developing Kumiren](docs/development.md), [`PRODUCT.md`](PRODUCT.md) and [`DESIGN.md`](DESIGN.md).

## Questions?

Open a [GitHub Discussion](../../discussions) or search existing issues first.

## License

Kumiren is under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). By opening a pull request you agree that your contribution is under the same license, and that it is yours to give.
