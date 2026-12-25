---
name: verify
description: "shipfast-ai 변경이 실제로 동작하는지 E2E로 확인한다. 빌드 → 서버 실행 → /api/health 준비 → 실제 HTTP 요청과 테스트 확인 → 수치 목표 비교. 단위 테스트·타입 검사만으로 통과라고 말하지 않는다."
---

# verify — 실제로 돌려서 확인한다

변경을 끝냈다고 말하기 전에 이 스킬을 쓴다. 절차와 수치는 같은 폴더의 `verify.recipe.json` 에 있다.

## 규칙

1. 레시피의 `build` → `launch` → `checks` 순서대로 **실제로 실행**한다. 단위 테스트 · 타입 검사만으로 대신하지 않는다.
2. 한 번에 돌리려면: `python3 <툴킷>/skills/agentic-repo-standard/scripts/repo_standard.py run --project . --out <폴더>`
   (Node 22+ 가 PATH 에 있어야 한다 — `npm ci`, `npm run build`, `npm run start` 를 실행한다.)
3. **건너뜀(skip)은 통과가 아니다.** 서버가 안 떴거나 확인을 못 했으면 FAIL 로 보고한다. `skip_policy` 는 `"fail"` 이다.
4. `budgets` 의 숫자 목표를 넘으면 FAIL 이다. `ready_ms` 는 실행 → `/api/health` 200 까지 잰 값과 비교하고, `ci_p90_minutes` 처럼 직접 못 재는 목표는 «못 쟀다» 고 적는다(통과로 세지 않는다).
5. 실패하면 고치고 `checks` 를 다시 돌린다. 결과는 `--out` 폴더의 `verify-report.json` · `.md` 에 남는다.

## 레시피가 확인하는 것

- `build`: `npm ci` · `npm run build`
- `launch`: `npm run start` → `http://127.0.0.1:3000/api/health`
- `checks`: `/` 200 · `/api/health` `"status":"ok"` · `/pricing` 200 · `/docs` 200 · `/docs/ko` 200 · `/login` 200 · `npm run lint` · `npm run typecheck` · `npm test` · `npm run check:links`
- `budgets`: `ready_ms` 5000 — 프리셋 기본 500 ms 는 합성 데모 값이라 실측(`run` 981 ms · 수동 기동 1866 ms, 2026-12-25) 기준으로 여유를 둔 값 · `ci_p90_minutes` 5

## 수치 목표

`budgets` 는 레시피를 고칠 때만 바꾼다. 바꾸면 이유를 한 줄 적는다.
