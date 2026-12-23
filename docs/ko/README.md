# 쉽패스트 AI(ShipFast AI) 한국어 문서

한국어 독자를 위한 **요약 문서** 모음입니다. 영문 문서 전체를 번역한 것이 아니라
핵심 사실·절차·환경변수 이름만 정확히 추려서, 필요한 부분만 빠르게 훑고
자세한 내용은 영문 원문으로 넘어가도록 구성했습니다.

가장 먼저 볼 글: 저장소 루트의 [`README.ko.md`](../../README.ko.md) (한국어 안내서)

## 여섯 편

| 문서 | 다루는 것 | 영문 원문 |
| --- | --- | --- |
| [시작하기](./getting-started.md) | 5분 안에 로컬에서 실행, 키 없이 되는 것, 서비스 연결 순서 | [getting-started](../getting-started.md) |
| [Supabase](./supabase.md) | 프로젝트 생성, 마이그레이션 `0001`~`0003`, Auth(Google·매직 링크), RLS, `src/proxy.ts` | [supabase](../supabase.md) |
| [Polar.sh](./polar.md) | 상품 3종, 환경변수, 웹훅 등록, 플랜→크레딧 매핑, 샌드박스 테스트 | [polar](../polar.md) |
| [크레딧](./credits.md) | 토큰→크레딧 환산, 원장, `spend_credits` RPC, 월 한도, `monthly_reset` | [credits](../credits.md) |
| [BYOK](./byok.md) | AES-256-GCM 암호화 구조, `/api/keys`, 키 회전, 지키는 정책 | [byok](../byok.md) |
| [MCP](./mcp.md) | MCP 서버 등록, SSRF 가드, 도구·호출 상한, 실패 시 동작 | [mcp](../mcp.md) |

영문에는 추가로 [메일(Resend)](../email.md), [배포(Vercel)](../deploy.md),
[FAQ(라이선스·환불·업데이트)](../faq.md) 문서가 있습니다.

## 상태 표기 원칙

이 저장소의 문서는 **동작(Working)** 과 **스텁(Stub)** 을 정직하게 나눠 씁니다.

- **동작** — 오늘 실행할 수 있는 코드. 단, Supabase·Polar·LLM 키가 있어야 실제로
  켜지는 모듈이 많습니다.
- **스텁** — 타입이 잡힌 계약과 화면은 있으나 키를 넣기 전에는 선택한 기능이 꺼져
  있고, `503`과 함께 어떤 환경변수가 없는지 알려 줍니다.
- 아직 **실서비스로 검증하지 않은 것**은 그렇다고 적습니다 (아래 참고).

## 지금 시점(v0.3, P3, 2026-12-23)에 검증 안 된 것

- 마이그레이션 `0001`~`0003`은 SQL 파서 테스트로만 검증했고, 실제 Supabase
  프로젝트에 적용해 본 적은 아직 없습니다.
- Polar 샌드박스 웹훅은 실제로 받아 본 적이 없습니다 (서명 검증·지급 로직은
  단위 테스트로 검증).
- 외부 MCP 서버와의 실제 연결(e2e)은 아직 안 해 봤습니다 (커넥터는 mock으로 검증).
- Resend 실제 발송, Anthropic 실제 호출은 아직 확인하지 않았습니다.
- `/api/checkout`은 키를 넣으면 실제 Polar API를 부르는 **키 대기 스텁**입니다.
- Vercel 배포·라이브 데모는 다음 단계(P5)입니다.

## 문서 사이트

같은 마크다운이 웹앱의 `/docs` 에서도 보입니다.

- 영문: `/docs/getting-started` 등
- 한국어: `/docs/ko/getting-started` 등
