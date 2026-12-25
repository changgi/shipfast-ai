# Weekly maintenance — shipfast-ai (WEEKLY_MAINTENANCE.md)

> Once a week, a checklist an agent can run. Record numbers, not adjectives (for example "95 → 88 KB").
> Rule: reading and measuring may be automated. Commit, push, deploy and delete need a human OK.
> Last updated: 2026-12-25

## Checklist

- [ ] **Dead code (죽은 코드)** — functions, files and exports nobody imports (for example `npx knip` or grep); list them with line counts
- [ ] **Unused dependencies** — packages in `package.json` that are never imported
- [ ] **Flaky tests (불안정 테스트)** — run `npm test` three times; flag any test whose result changes and give a one-line cause
- [ ] **CI time** — slowest three jobs in GitHub Actions and the week-over-week delta (budget: p90 under 5 min)
- [ ] **Bundle · repo size (번들·용량)** — `.next` output size and the five largest files; compare with last week
- [ ] **Docs freshness (문서)** — numbers and commands in README, `docs/PRODUCT.md`, `DESIGN.md` and `docs/SECURITY.md` still match the code
- [ ] **Dependencies · security (의존성·보안)** — `npm audit`, packages one or more majors behind, the gitleaks result, and no `.env` file in git
- [ ] **Leftover markers** — count of TODO, FIXME and temporary comments in `src/` and whether it grew
- [ ] **Crash · error logs** — top three repeated errors from the past week of Vercel runtime logs
- [ ] **Repo standard gates** — `repo_standard.py lint` 100/100 and `repo_standard.py run` PASS (a skipped check is a failure)

## Report format

| Item | Last week | This week | Action (done / human decides) |
| --- | --- | --- | --- |
| e.g. `.next` size (KB) | 141,000 | measure | — |
| e.g. Vitest tests | 203 | measure | — |
| e.g. CI slowest job (s) | 60 | measure | — |
