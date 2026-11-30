# DevDigest MCP-сервер (M4, фаза 1: локальний, stdio)

## Контекст
DevDigest вміє імпортувати PR і запускати агентів-рев'юерів лише через веб-UI/REST. Мета M4 — дати
Claude Code (та іншим MCP-клієнтам) 5 інструментів, щоб агент у чаті міг сам переглянути рев'юерів,
запустити рев'ю PR, прочитати вердикт, конвенції репо, а згодом — blast radius.
Фаза 1: тільки локальний сервер, транспорт **stdio**. Blast radius — заглушка (доробляється в домашці).

## Принципи дизайну (зі слайдів + research) — чеклист для кожного інструмента
1. **Результат, а не операція** — інструмент виконує всі кроки сам (resolve → перевірки → запуск). За рішенням користувача `run_agent_on_pr` неблокуючий: повертає `run_id` одразу, а готовий результат (вердикт + findings або статус і коли повторити) віддає `get_findings`.
2. **Плоскі аргументи** — `repo`, `pr`, `agent` прості рядки/числа, без вкладених об'єктів.
3. **Стисла структурована відповідь** — `{verdict, findings[]}` лише з потрібними полями; `structuredContent` + `outputSchema`, JSON-текст у `content` для сумісності.
4. **Помилка веде далі** — `isError: true` + наступний крок: «агента "X" не знайдено, виклич list_agents», «API недоступний — запусти ./scripts/dev.sh».
5. **Дешевий старт сесії** — 5 інструментів, без `alwaysLoad`, без `instructions` сервера (або 1 рядок), описи 1–2 речення з ключовими словами спочатку; Claude Code tool search підвантажує схеми лише на вимогу.
6. **Дешеві відповіді** — без `system_prompt`, `workspace_id`, `clone_path`; `limit` + фільтр severity; rationale/suggestion лише при `detailed: true`. Ціль < 5k токенів на типову відповідь (Claude Code попереджає з 10k).
7. **stdout = JSON-RPC** — жодного `console.log`; логи тільки в stderr.
8. **Анотації** — 4 читаючі інструменти `readOnlyHint: true, idempotentHint: true`; `run_agent_on_pr` — єдиний на запис: `readOnlyHint: false, destructiveHint: false, openWorldHint: true` (витрачає LLM-кошти).
9. **Недовірений контент** (текст PR, findings, правила) повертається лише як дані в полях.

## Архітектура (рекомендовані рішення)
- **Окремий пакет `mcp/`** (`@devdigest/mcp`, npm + власний lockfile, ESM, Node ≥22, запуск через `tsx`) — 5-й незалежний пакет, як `reviewer-core/` та `e2e/`.
  Тонкий HTTP-адаптер над API `http://127.0.0.1:3001` (env `DEVDIGEST_API_URL`). Бізнес-логіки не дублює; local-only guard (`server/src/platform/local-only.ts`) уже пропускає MCP-клієнт без Origin.
- **SDK v2**: `@modelcontextprotocol/server@^2.4` (stable, `./stdio` subpath) + `zod@^4.2`; dev — `@modelcontextprotocol/client` для тестів.
- **Контракти**: тільки `import type` з `@devdigest/shared` → alias на `../server/src/vendor/shared` (як у `reviewer-core/tsconfig.json` + `vitest.config.ts`). Вхідні/вихідні схеми інструментів — власні zod 4 у `mcp/src/schemas.ts` (урізані, «модельні» форми) → немає конфлікту zod 3/4 у рантаймі. Для typecheck shared-файлів — `paths: { "zod": ["../server/node_modules/zod"] }`.
- **Один серверний маршрут `GET /runs/:id`** → `RunDetail` (RunSummary + `pr_id` + review з findings). Потрібен, бо зараз findings доступні лише як усі рев'ю PR (`GET /pulls/:id/reviews`), а `reviews.run_id` не має FK.

## Onion Architecture (перевірено скілом `onion-architecture`)
- MCP-сервер — ще один **Presentation-адаптер (driving adapter)** поза `server/`, як веб-клієнт. Він ходить лише в HTTP API, тому в серверне ядро не імпортує нічого, правило «залежності лише всередину» не порушується.
- **Бізнес-правила живуть у сервері, не в MCP.** Перевірки «агент вимкнений» і «агент уже біжить на цьому PR» — правила use-case → `ReviewService` (+ чиста функція в `reviews/helpers.ts`), а не в MCP. MCP лише перекладає доменну помилку в текст «що робити далі».
- **Read-only інструменти не мають писати в БД.** `GET /repos/:id/pulls` синкає GitHub і upsert-ить PR (відома fat-route у `pulls/routes.ts`) → для резолву PR за номером потрібен окремий чистий lookup-маршрут, інакше `readOnlyHint: true` бреше.
- Кільця **всередині `mcp/`** (та сама ідея, right-sized):
  - Presentation: `tools/*.ts` — zod-схема, виклик одного use-case, мапінг у MCP-результат.
  - Application: `resolve.ts` — оркестрація (repo/pr/agent → uuid).
  - Domain (чисте, без I/O): `format.ts` — проєкція полів, severity-фільтр, сортування, `truncated`, тексти «next step».
  - Infrastructure: порт `DevDigestApi` (інтерфейс) + `HttpDevDigestApi` (fetch) у `api.ts`; у тестах — fake-реалізація порту.
  - Composition root: `index.ts` / `server.ts` — створює `HttpDevDigestApi` і передає в `createServer({ api })`.

## Зміни поза MCP-сервером
Сервер (`server/`), кожен маршрут за схемою routes → service → repository, без Drizzle у routes/service:
1. **`GET /runs/:id` → `RunDetail`** (статус прогону + review з findings) — `modules/reviews`:
   - `routes.ts`: `IdParams`, `getContext`, один виклик `service.getRun`.
   - `service.ts`: `getRun(ws, runId)` → `assertRunInWorkspace` → репозиторії → `NotFoundError`.
   - `repository/run.repo.ts` `getRun` (той самий маппер, що й `listRunsForPull`) + `repository/review.repo.ts` `reviewForRun(runId)`; мапінг через наявний `reviewToDto` (`reviews/helpers.ts`).
2. **Lookup PR без GitHub-синку**: `GET /pulls/lookup?repo=owner/name&number=42` → `{ repo_id, pr_id, number, title, status }` (404 з текстом, якщо PR не імпортовано). Новий тонкий `pulls/service.ts` + `pulls/repository.ts` лише для цього методу; наявні fat-routes у `pulls/routes.ts` не рефакторимо (поза scope).
3. **Правила запуску в `ReviewService.runReview`/`resolveTargets`**: вимкнений агент → доменна помилка `agent_disabled` (409); якщо цей агент уже `running` на PR → повернути наявний `run_id` замість нового прогону. Чиста функція `pickRunnable(...)` у `reviews/helpers.ts` з unit-тестом. Вигода для всіх клієнтів (UI теж не зможе випадково запустити дубль).
4. **Контракти** в обох копіях `vendor/shared` (спершу diff): `RunDetail` у `contracts/trace.ts`, `PullLookup` у `contracts/platform.ts`. `RunRequest` не змінюється.
5. **Тести сервера**: `test/routes-smoke.test.ts` (404/422 для нових маршрутів), `test/reviews.it.test.ts` (`GET /runs/:id` після `waitForPrRuns`; повторний запуск повертає той самий `run_id`; вимкнений агент → 409), новий `test/pulls-lookup.it.test.ts`, unit для `pickRunnable`.
6. Без змін: `platform/local-only.ts` (MCP уже дозволений — без Origin), rate-limit, міграції/схема БД (нові таблиці не потрібні), `reviewer-core`.

Клієнт (`client/`): лише синхронізація контрактів у `client/src/vendor/shared`; UI-код не змінюється. Опційно: показати toast на помилку `agent_disabled`.

Репо-рівень:
- `.mcp.json` (новий), `.github/workflows/mcp.yml` (за зразком `reviewer-core.yml`, тригери `mcp/**` і `server/src/vendor/shared/**`).
- `CLAUDE.md` (Stack/Map: 5 пакетів, команди `mcp/`), `TESTING.md` (рядок про mcp-тести), `README.md` (M4: статус, як підключити).
- `server/specs/06-mcp-support.md` — бриф серверних змін; `mcp/specs/01-mcp-server.md` — бриф MCP.

## Інструменти

Спільний резолвер (`mcp/src/resolve.ts`): `repo` = `"owner/name"` (case-insensitive по `full_name`) або uuid;
`pr` = номер (через новий `GET /pulls/lookup`, без GitHub-синку) або uuid; `agent` = назва (case-insensitive, точний збіг → унікальний префікс) або uuid.
Кеш `full_name→id`, `(repo, number)→prId` у пам'яті процесу.

### 1. `list_agents` — read-only
- Опис: дослівно з розділу «Фінальні описи».
- Вхід: `{ include_disabled?: boolean = false }`
- Вихід: `{ agents: [{ id, name, description, model, enabled }] }` — без `system_prompt`.
- API: `GET /agents`.

### 2. `run_agent_on_pr` — єдиний на запис, **неблокуючий** (рішення користувача)
- Опис: дослівно з розділу «Фінальні описи».
- Вхід: `{ repo: string, pr: number|string, agent: string }`
- Кроки: resolve repo/pr/agent → `POST /pulls/:id/review {agentId}` → одразу повертаємо відповідь. Перевірки «агент вимкнений» (409 `agent_disabled`) і «вже біжить» (сервер повертає наявний `run_id`) робить сервер (див. «Зміни поза MCP», п.3); MCP лише перекладає їх у текст з наступним кроком. Без polling на боці MCP.
- Вихід: `{ run_id, status: "running", reused, repo, pr, agent: { id, name }, next }`, де `next` = `next_after_start`.
- Помилки (`isError`): `repo_not_found`, `pr_not_found`, `agent_not_found`, `agent_disabled`, `rate_limited`, `api_unreachable`, `api_error`.
- Відхилення від слайда «результат, а не операція» свідоме: принцип переноситься в `get_findings`, який повертає готовий вердикт або статус + коли спробувати знову.

### 3. `get_findings` — read-only
- Опис: дослівно з розділу «Фінальні описи».
- Вхід (плоский): `{ run_id?: string, repo?: string, pr?: number|string, agent?: string, min_severity?: 'CRITICAL'|'WARNING'|'SUGGESTION' = 'SUGGESTION', limit?: int 1..50 = 20, detailed?: boolean = false }`
  Немає ні `run_id`, ні `repo+pr` → `isError` `missing_target`.
- Вихід: `{ run_id, agent, status, verdict, score, blockers, summary, findings: [{ severity, title, file, lines: "12-18", category } + rationale/suggestion при detailed], total, truncated }`. Сортування CRITICAL → SUGGESTION, далі confidence. Dismissed — виключені.
- API: `GET /runs/:id`; для repo+pr — `GET /pulls/:id/runs` → останній `done` (для агента) → `GET /runs/:id`.
- Статус-поведінка (бо run неблокуючий, це і є «poll»): `running` → `findings: []`, `next` = `next_running`; `failed`/`cancelled` → `error` + `next` = `next_failed`; `done` → вердикт + findings.
- Помилки: `run_not_found`, `no_finished_runs`, `repo_not_found`, `pr_not_found`, `agent_not_found`, `api_unreachable`, `api_error`.

### 4. `get_conventions` — read-only (ті самі repo-conventions з L02)
- Опис: дослівно з розділу «Фінальні описи».
- Вхід: `{ repo: string, include_pending?: boolean = false, limit?: int 1..100 = 50 }`
- Вихід: `{ repo, conventions: [{ rule, evidence_path, confidence }], total, truncated, hint? }` (порожньо → `hint` = `conventions_empty`). Помилки: `repo_not_found`, `api_unreachable`, `api_error`.
- API: `GET /repos`, `GET /repos/:id/conventions`.

### 5. `get_blast_radius` — read-only
- Опис: дослівно з розділу «Фінальні описи».
- Вхід: `{ repo: string, pr: number|string }`
- Вихід (дзеркалить `BlastRadius` з `server/src/vendor/shared/contracts/brief.ts`):
  `{ changed_symbols, downstream: [{ symbol, callers: [{ name, file, line }], endpoints_affected, crons_affected }], summary, degraded, reason }`; `degraded` і `reason` присутні завжди.
- Кроки: resolve repo/pr (без GitHub-синку) → `GET /pulls/:id/blast`. Мапінг `BlastResult` → `BlastRadius` живе в сервері (`modules/blast`, див. `server/specs/07-blast-radius.md`).
- Помилки: `repo_not_found`, `pr_not_found`, `api_unreachable`, `api_error`; неочікуваний 404 чистить кеш id.
- Фаза 1 (історія): інструмент був заглушкою `not_implemented`.

## Фінальні описи — ВЗЯТИ ДОСЛІВНО (verbatim) під час імплементації
Це єдине джерело правди для model-facing текстів. Не перефразовувати, не скорочувати, не додавати слів; змінювати лише за погодженням з користувачем. Покласти в `mcp/src/descriptions.ts` як константи і використовувати в `registerTool` / `.describe()` / помилках. Тест у `tools.test.ts` звіряє `tools/list` з цими рядками.

### Описи інструментів (`description`)
```text
list_agents:
List the DevDigest reviewer agents configured locally (id, name, model, enabled). Use a returned name or id as `agent` in run_agent_on_pr.

run_agent_on_pr:
Start a DevDigest AI code review of a pull request with one reviewer agent. Non-blocking: returns run_id immediately, then call get_findings with it. Uses paid LLM tokens.

get_findings:
Get the verdict and findings of a DevDigest review run. Pass run_id from run_agent_on_pr, or repo + pr for the latest run. If still running, returns status and when to retry.

get_conventions:
Get the house coding conventions DevDigest extracted for a repo (rule + evidence file). Accepted conventions only unless include_pending is true.

get_blast_radius:
Blast radius of a pull request: changed symbols, their downstream callers (file:line) and affected HTTP endpoints and crons. Call before reviewing or changing shared code. degraded=true means best-effort data (see reason).
```

### Описи параметрів (`.describe()`)
```text
repo:             Repository as owner/name, e.g. acme/api
pr:               Pull request number, e.g. 42
agent:            Agent name or id from list_agents, e.g. Security
run_id:           run_id returned by run_agent_on_pr
min_severity:     Lowest severity to include; default SUGGESTION (all)
limit:            Max items returned; default 20
detailed:         Also include rationale and suggestion (more tokens)
include_disabled: Also include disabled agents
include_pending:  Also include not-yet-accepted conventions
```
(`limit` для `get_conventions` має default 50 — у його `.describe()`: `Max items returned; default 50`.)

### Тексти помилок і підказок (`isError` / `next`; `<…>` — підстановки)
```text
agent_not_found:   Agent "<agent>" not found. Available: <names>. Call list_agents.
agent_disabled:    Agent "<agent>" is disabled. Enable it on the Agents page or pick another from list_agents.
repo_not_found:    Repo "<repo>" is not added in DevDigest. Known: <full_names>. Add it in the DevDigest UI.
pr_not_found:      PR #<pr> is not imported in <repo>. Import it in the DevDigest UI, then retry.
run_not_found:     Run <run_id> not found. Use the run_id returned by run_agent_on_pr.
no_finished_runs:  No finished runs for PR #<pr> in <repo>. Start one with run_agent_on_pr.
missing_target:    Pass run_id (from run_agent_on_pr) or repo and pr.
rate_limited:      Review rate limit (10/min) hit. Retry in ~60s.
api_unreachable:   DevDigest API is not reachable at <url>. Start it with ./scripts/dev.sh.
api_error:         DevDigest API error <code>: <message>.
next_after_start:  Call get_findings with run_id in ~30-60s; reviews usually take 1-3 min.
next_running:      Still running (<seconds>s elapsed). Call get_findings again in ~30s.
next_failed:       Run failed: <error>. Re-run with run_agent_on_pr.
conventions_empty: No conventions yet. Extract them on the Conventions page in the DevDigest UI.
```

> **Уточнення при реалізації (zod):** `mcp/tsconfig.json` мапить `zod` → `./node_modules/zod/v3` (лише для типів спільних контрактів), тому код MCP імпортує **`zod/v4`**, ніколи голий `zod`. `server/node_modules` не потрібен.

## Структура файлів
```
mcp/
  package.json  package-lock.json  tsconfig.json  vitest.config.ts
  CLAUDE.md  README.md  INSIGHTS.md  specs/01-mcp-server.md
  src/
    index.ts        # stdio entry; console.log → stderr guard
    server.ts       # createServer({ api, sleep? }) — реєструє 5 інструментів (спільне для тестів і stdio)
    api.ts          # fetch-клієнт, таймаут 15 с, ApiErrorBody → ApiError
    errors.ts       # ApiError → { isError, text з наступним кроком }
    resolve.ts      # repo/pr/agent → uuid, кеш
    format.ts       # проєкція findings/agents, severity filter, limit/truncated
    schemas.ts      # zod 4 input/output схеми
    descriptions.ts # ДОСЛІВНІ тексти з розділу «Фінальні описи» (описи, .describe(), помилки, next)
    tools/{list-agents,run-agent-on-pr,get-findings,get-conventions,get-blast-radius}.ts
  test/{resolve,api,tools,stdio}.test.ts  test/fixtures.ts
server/src/modules/reviews/{routes,service,helpers}.ts + repository/{run,review}.repo.ts   # GET /runs/:id, disabled/дубль
server/src/modules/pulls/{service,repository}.ts + routes.ts                              # GET /pulls/lookup
server/src/vendor/shared/contracts/{trace,platform}.ts + client/src/vendor/shared/...     # RunDetail, PullLookup (diff обидві копії)
.mcp.json
```

## Етапи
-1. **Зберегти цей план у репо**: `docs/plans/mcp-server.md` (новий каталог `docs/plans/`), закомітити першим комітом гілки.
0. **Scaffold** `mcp/` (package.json, tsconfig/vitest з alias як у reviewer-core, `index.ts` + `server.ts` з `McpServer({name:'devdigest'})` + stdio).
1. **Серверні зміни** (розділ «Зміни поза MCP-сервером», п.1–5): `GET /runs/:id`, `GET /pulls/lookup`, правила disabled/дубль у `ReviewService`, контракти в обох `vendor/shared`, тести.
2. **HTTP-клієнт + резолвер + форматування** (`api.ts`, `errors.ts`, `resolve.ts`, `format.ts`).
3. **Читаючі інструменти**: `list_agents`, `get_conventions`, `get_findings`.
4. **`run_agent_on_pr`**: resolve, POST, миттєва відповідь з `run_id`; мапінг 409/`reused` у тексти.
5. **Заглушка `get_blast_radius`**.
6. **Тести (герметичні, fake fetch)**: резолвер; мапінг помилок (ECONNREFUSED → dev.sh, 429, 404); через in-memory Client: `tools/list` = рівно 5 інструментів з анотаціями та `outputSchema`, `structuredContent` валідний, тексти помилок містять наступний крок, run повертає `run_id` без очікування, run reuse активного прогону, disabled-агент → isError, get_findings для running/failed/done, blast → `not_implemented`; stdio-тест: у stdout лише валідний JSON-RPC.
7. **Реєстрація + документація**: `.mcp.json` (`npx tsx ${CLAUDE_PROJECT_DIR:-.}/mcp/src/index.ts`, env `DEVDIGEST_API_URL`), `mcp/CLAUDE.md`, `mcp/README.md`, `mcp/INSIGHTS.md`, `mcp/specs/01-mcp-server.md`; оновити root `CLAUDE.md` (5 пакетів), `TESTING.md`, README (M4).

Гілка: `feat/l04-mcp-server` (за домовленістю про назви гілок).

## Виконання (агент `implementer`, паралельно)
Імплементери = проєктний агент `.claude/agents/implementer.md` (sonnet, скіли onion-architecture + frontend-ui-architecture, хук `implementer-guard.sh`). Кожному передається ПОВНИЙ текст цього плану + вказівка, який потік він виконує. Обмеження агента: без встановлення залежностей, без правок lockfile/міграцій/.env, без комітів; перевіряє себе через `sh .claude/scripts/checks.sh`; повертає Implementation Report + insight candidates.

**Крок 0 (я, послідовно, бо implementer цього не може):**
1. Гілка `feat/l04-mcp-server` від `main` (там уже L03; `feat/04` відстає); копія плану в `docs/plans/mcp-server.md`.
2. Каркас залежностей `mcp/`: `package.json` (`@modelcontextprotocol/server`, `zod@^4`, `tsx`; dev: `@modelcontextprotocol/client`, `typescript`, `vitest`, `@types/node`), `npm install` → `package-lock.json`, `.gitignore` для `mcp/node_modules`.
3. Додати в `.claude/scripts/checks.sh` рядки `run mcp-typecheck mcp ./node_modules/.bin/tsc --noEmit -p tsconfig.json` і `run mcp-test mcp ./node_modules/.bin/vitest run`.
4. Коміт.

**Фіксовані контракти (щоб потоки A і B не чекали один одного):**
```ts
// contracts/trace.ts (обидві копії)
RunDetail = RunSummary & {
  pr_id: string;
  review: { verdict: string | null; summary: string | null; score: number | null;
            findings: ReviewDtoFinding[] } | null;   // null поки running / failed
};
// contracts/platform.ts (обидві копії)
PullLookup = { repo_id: string; pr_id: string; number: number; title: string; status: string };
// відповідь POST /pulls/:id/review: кожен елемент runs[] отримує `reused: boolean`
// вимкнений агент → 409 { error: { code: 'agent_disabled', message } }
```

**Потік A — сервер** (implementer №1, файли тільки в `server/` + `client/src/vendor/shared`): «Зміни поза MCP-сервером» п.1–5; `checks.sh` (server-typecheck, server-unit, server-integration, contracts-sync, boundaries).

**Потік B — пакет `mcp/`** (implementer №2, файли тільки в `mcp/` крім `package.json`/lockfile): етапи 0 (tsconfig, vitest.config, index/server), 2–6; працює проти fake-реалізації порту `DevDigestApi` з контрактами вище; `checks.sh` (mcp-typecheck, mcp-test).

Потоки A і B мають неперетинні множини файлів → запускаються одночасно в одному робочому дереві. Якщо потік повертає BLOCKED/FAILED — розбираю я, не перезапускаю наосліп.

**Після обох (я, послідовно):** етап 7 (`.mcp.json`, CI workflow, `CLAUDE.md`/`TESTING.md`/`README.md`, specs); наскрізна перевірка нижче з живим API; рев'ю диффу (onion-чеклист); engineering-insights WRITE.

## Перевірка
1. `cd mcp && npm run typecheck && npm test`
2. `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts' && pnpm exec vitest run .it.test`
3. `./scripts/dev.sh`, потім `npx @modelcontextprotocol/inspector npx tsx mcp/src/index.ts`: 5 інструментів; `list_agents`; `get_conventions` на seeded репо; `run_agent_on_pr` → миттєво `run_id` + `running`; `get_findings` з `run_id` → `running`, а згодом вердикт + findings; blast → `not_implemented`.
4. Claude Code: `/mcp` показує `devdigest` connected; у новому чаті контекст на старті зростає лише на 5 назв інструментів (перевірити `/context`).
5. Зупинити API → будь-який інструмент повертає підказку про `./scripts/dev.sh`.
6. Розмір відповіді `get_findings` з `detailed: true, limit: 50` < 10k токенів.
