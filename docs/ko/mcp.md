# MCP — 도구 서버 연결 요약

사용자가 등록한 [Model Context Protocol](https://modelcontextprotocol.io) 서버의
도구를 스트리밍 채팅에 붙입니다. 로그인 사용자가 서버 URL(Streamable HTTP 또는 SSE)을
저장하면 `/api/chat`이 켜져 있는 서버에 연결해 `tools/list`를 받고, Vercel AI SDK
도구로 모델에 넘깁니다. 서버가 느리거나 막히거나 실패하면 **도구 없이 채팅을
계속합니다.**

코드: `src/lib/server/mcp.ts`, `src/app/api/mcp/route.ts`,
`src/components/mcp-card.tsx`, 그리고 `/api/chat`의 도구 연결 부분.

> **상태:** CRUD·SSRF 가드·MCP 클라이언트·도구 변환은 구현돼 있고 mock 커넥터로
> 단위 테스트(mcp.test.ts 60개, mcp-route.test.ts 6개)를 통과합니다. 다만 **실제 외부
> MCP 서버와의 e2e는 아직 안 해 봤습니다.** 사용자에게 열기 전에 신뢰하는 서버 하나로
> 한 번 확인하세요.
>
> 영문 원문(전체): [mcp.md](../mcp.md)

## 1. 상한 한눈에

| 항목 | 값 | 상수 |
| --- | --- | --- |
| 사용자당 MCP 서버 | **5개** | `MAX_MCP_SERVERS_PER_USER` |
| 요청당 노출 도구 | **12개** | `MAX_MCP_TOOLS` |
| 요청당 도구 호출 | **4회** | `MAX_MCP_TOOL_CALLS` |
| 연결 / `tools/list` 타임아웃 | **3,000ms** (`MCP_TIMEOUT_MS`) | `mcpTimeoutMs()` |
| 모델에 넘기는 결과 텍스트 | **4,000자**(초과분 `…`) | `MAX_TOOL_RESULT_CHARS` |
| 도구 키 길이 | **64자**, `server__tool` | `toolKeyFor()` |

## 2. 서버 관리 API

| 라우트 | 본문/쿼리 | 결과 |
| --- | --- | --- |
| `GET /api/mcp` | — | `{ servers: [{ id, name, url, transport, enabled, created_at }] }` |
| `POST /api/mcp` | `{ name, url, transport?: "http" \| "sse", enabled?: boolean }` | `201 { server }` |
| `DELETE /api/mcp?id=<uuid>` | 쿼리 `id` | `{ ok: true, id }` |

- `name` 1~60자, `url` 1~2,048자, `transport` 기본 `"http"`(Streamable HTTP), `"sse"`도 지원
- 모두 Supabase 세션 필요(`401`), `user_id = auth.user.id` 필터 + RLS. Supabase
  환경변수 없으면 `503 supabase_not_configured`
- **수정(PATCH) 라우트는 아직 없음** — 바꾸려면 지우고 다시 추가. `enabled: false`로
  만든 행은 채팅에서 건너뜀
- 5개 초과 → `400 too_many_servers`
- 대시보드 **MCP 카드**가 같은 API로 추가·목록·삭제(미리보기 모드에서는 비활성 안내)

## 3. SSRF 가드

사용자가 준 URL로 서버가 요청을 보내므로, URL은 **등록 시, 연결 직전, 그리고
트랜스포트가 보내는 모든 요청마다** `assertSafeMcpUrl()` / `createGuardedFetch()`를
통과합니다.

1. **스킴:** `http:`·`https:`만
2. **자격 증명:** URL에 `user:pass@`가 있으면 거부(`credentials_not_allowed`)
3. **차단 호스트 이름:** `localhost`, `localhost.localdomain`, `ip6-localhost`,
   `ip6-loopback`, `metadata`, `metadata.google.internal`, `instance-data`,
   `host.docker.internal`, `gateway.docker.internal`, 그리고 `.localhost`·`.local`·
   `.internal`·`.home.arpa`·`.localdomain`로 끝나는 이름
4. **IPv4(리터럴·해석된 주소):** `0.0.0.0/8`, `10.0.0.0/8`, `127.0.0.0/8`,
   `100.64.0.0/10`(CGNAT), `169.254.0.0/16`(링크 로컬·클라우드 메타데이터),
   `172.16.0.0/12`, `192.168.0.0/16`, `192.0.0.0/24`·`192.0.2.0/24`,
   `192.88.99.0/24`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`,
   `224` 이상(멀티캐스트·예약·브로드캐스트)
5. **IPv6:** `::`, `::1`, IPv4 매핑(`::ffff:a.b.c.d`)·호환 형식은 IPv4 규칙으로 검사,
   NAT64 `64:ff9b::/96`·`64:ff9b:1::/48`, `fc00::/7`, `fe80::/10`, `ff00::/8`,
   `2001:db8::/32`. 존 id(`%eth0`)는 파싱 전 제거
6. **DNS:** 호스트 이름을 `dns.lookup({ all: true })`로 풀어 **모든 주소**를 검사.
   해석 실패 → `dns_failed`
7. **리다이렉트:** guarded fetch가 `redirect: "error"` — 3xx로 다른 곳을 가리키면
   따라가지 않고 거부
8. **타임아웃:** 요청마다 `AbortSignal.timeout(MCP_TIMEOUT_MS)`

오류 코드: `invalid_url`, `unsupported_protocol`, `credentials_not_allowed`,
`blocked_host`, `blocked_ip`, `dns_failed`. API는 이를
`400 { error: { code: "invalid_url", message, reason: "<코드>" } }`로 돌려줍니다.

**알려진 한계:** DNS는 검증 시점에 한 번 풀고, 트랜스포트가 요청할 때 호스트 이름을
다시 풉니다. 두 번째 조회에서 다른 주소를 주는 DNS 리바인딩은 이론상 통과할 수
있습니다. 더 단단히 하려면 해석한 주소로 연결을 고정하거나(커스텀 디스패처), 아웃바운드
네트워크를 제한한 환경에서 돌리세요. 이 가드는 루프백·사설망·클라우드 메타데이터·리다이렉트
같은 뻔한 경우를 막고 테스트로 검증되지만, 네트워크 샌드박스는 아닙니다.

## 4. 도구가 모델에 닿는 과정

`loadMcpTools({ servers })` — `/api/chat`이 로그인 사용자에 대해 호출:

1. `mcp_servers`에서 `enabled = true` 행(최대 5개)을 읽음
2. 서버마다 URL 재검증 → MCP SDK `Client`(`name: "shipfast-ai"`, version `0.3.0`)로
   `StreamableHTTPClientTransport`(또는 `transport = "sse"`면 `SSEClientTransport`) 연결
3. `tools/list` (연결과 목록 모두 `withTimeout(…, MCP_TIMEOUT_MS)`)
4. 각 도구를 AI SDK `tool()`로 변환:
   - 키: `sanitizeToolName(server).slice(0, 28)` + `__` + 도구 이름, 총 64자 이하
     (`a-zA-Z0-9_-` 밖의 문자는 `_`)
   - `inputSchema`: MCP JSON 스키마(없으면 `{ type: "object" }`)
   - 설명: MCP 설명 또는 `MCP tool <name> from <server>`
5. 서버들을 돌며 **12개** 도구가 모이면 중단
6. `streamText`에 도구를 넘기고 `stopWhen: stepCountIs(MAX_MCP_TOOL_CALLS + 1)`
   (5스텝 → 도구 호출 최대 4회). 각 도구의 `execute` 안 예산 검사는
   `if (!budget.tryConsume()) return "Tool call limit reached for this request.";`
7. **도구 결과**는 `content[].text`·`[image]`·임베디드 리소스 텍스트·`structuredContent`를
   평문으로 펼쳐 4,000자로 잘라 모델에 반환합니다. 도구가 던지면
   `Tool <name> failed: <메시지>`로 응답합니다.
8. 스트림이 끝나면(`onEnd`) MCP 클라이언트를 모두 닫습니다.

**뭔가 잘못되면** — URL 차단, DNS 실패, 연결 거부, 타임아웃, 잘못된 응답 — 해당 서버는
`[mcp] skipped server "<이름>": …` 로그를 남기고 빠집니다. 채팅은 그 서버 도구 없이
계속됩니다.

## 5. 실제 서버로 해 보기

로컬호스트는 **설계상 차단**이라 `http://localhost:3000/mcp`은 등록할 수 없습니다.
e2e로 확인하려면 MCP 서버를 공개 HTTPS에 배포(예: Streamable HTTP 서버를 Vercel에
배포)한 뒤:

1. 로그인 → `/dashboard` → **MCP 카드**: 이름, URL(`https://<호스트>/mcp`),
   transport `http`
2. 서버가 저장·목록에 뜸. SSRF 차단이면 `400 invalid_url` + `reason`
   (`blocked_host`, `blocked_ip`, `dns_failed` 등)
3. 채팅에서 그 서버 도구가 필요한 질문 → 모델이 도구를 호출하고 결과가 답에 반영
4. 서버가 느리면 `MCP_TIMEOUT_MS`(ms) 조정(기본 3,000)

빠른 음성 테스트(로그인 상태): `POST /api/mcp`에
`{"name":"local","url":"http://127.0.0.1:3000/mcp"}` → `400`, `reason: "blocked_ip"`.

## 문제 해결

| 증상 | 원인 |
| --- | --- |
| `400 invalid_url` / `reason: blocked_host` | `localhost`, `*.local`, `*.internal`, `metadata.google.internal` 등 |
| `400 invalid_url` / `reason: blocked_ip` | 호스트가 사설·루프백·링크 로컬 주소로 해석됨 |
| `400 invalid_url` / `reason: dns_failed` | 이름이 풀리지 않음(오타, 아직 배포 전) |
| `400 too_many_servers` | 이미 5개 — 하나 지우기 |
| 도구 없이 답함 | 연결/`tools/list`에서 서버가 건너뛰어짐(`[mcp] skipped server …` 로그 확인), 또는 12도구·4호출 예산 소진 |
| `Tool call limit reached for this request.` | 한 요청에서 5번째 도구 호출 시도 |

## 같이 보기

[credits.md](./credits.md) · [supabase.md](./supabase.md) · [시작하기](./getting-started.md)
