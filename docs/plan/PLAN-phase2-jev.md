# PLAN — Phase 2: Ứng dụng Jev để tự động chơi Snake

- **Repo:** `D:\Code\Tutorial\mini-game-snake` (remote `github.com/nguyenad1905/mini-game-snake`, branch `main`, HEAD `615a3a5` — Phase 1 đã merge qua PR #1)
- **Bối cảnh:** Phase 1 đã dựng xong game Rắn 20x20 (TypeScript + Vite + Canvas + Vitest) và **chỉ** chuẩn bị *hợp đồng* cho harness auto-test: 6 `data-testid`, `window.__SNAKE_STATE__` (snapshot chỉ-đọc), `?tickMs`. Phase 1 **cố ý không** gọi model.
- **Mục tiêu Phase 2:** làm game **tự chơi được** — planner quyết định an toàn, **Jev (TypeSafe System One)** là bộ đề xuất nước đi, và toàn bộ ván điều khiển bằng code (không cần người bấm phím).
- **Tài liệu tham khảo (đọc để hiểu, KHÔNG copy code):** `E:\Games\snake-master-base` (bản JS vanilla 12x12 có sẵn tích hợp Jev API + replay + benchmark). Phase 1 đã bị cấm đọc/sao chép dự án này; **Phase 2 được phép tham khảo ý tưởng**, nhưng mọi dòng code trong repo này phải viết mới bằng TypeScript cho lưới 20x20. Không copy nguyên văn file JS (licence của base không rõ).
- **Tài liệu API chính thức:** https://docs.typesafe.ai/introduction/quickstart — endpoint `POST https://api.typesafe.ai/v1/systemone`, `Authorization: Bearer $TYPESAFE_API_KEY`, trả `answers.<id>.choice | confidence | probabilities` + `model` + `usage`.

---

## 0. Quyết định của owner (2026-11-28)

| # | Câu hỏi | Quyết định | Hệ quả trong plan |
|---|---|---|---|
| 1 | Cho phép gọi API mỗi tick? | **Có** — cho phép | Thêm chế độ `?jev=force` (gọi Jev **mỗi tick**). Vẫn bắt buộc có **trần `maxCalls`** + bộ đếm hiển thị, và **mặc định vẫn là `auto`** (certified-first, không đốt tiền). §3.6, §3.7, §7.3 |
| 2 | `fetch` thuần hay `@typesafe-ai/sdk`? | **Zero-dependency (`fetch` thuần)** | Không thêm dependency runtime nào. §4.2 ghi rõ lý do + **điều kiện để đổi sang SDK** |
| 3 | Server: script Node riêng hay plugin Vite dev? | **Cả hai, dùng chung 1 core module** | Dev = plugin Vite (mount thẳng, same-origin, không CORS); prod/preview = script Node (serve `dist/` + `/api/*`). §3.7 |
| 4 | Có hiện panel "Jev đang nghĩ gì"? | **Có** | Panel quyết định là phần bắt buộc của T5, kèm testid mới. §3.8 |
| 5 | E2E Playwright trong CI? | **Tạm thời chưa quyết** | CI Phase 2 = unit + integration (không Playwright). E2E để Phase 3. §6.3 |

Bổ sung từ các bài review khác trong team (Lead-Bot — `docs/plan/REVIEW-phase2-jev-lead.md`) — **đã hợp nhất vào bản plan này**:

| Đề xuất | Chỗ hợp nhất |
|---|---|
| Tách nhịp tick khỏi mạng (prefetch 1 quyết định, quyết định cũ thì bỏ, luôn có planner fallback) | §3.5 (thiết kế lại vòng lặp) |
| Chạy bench/replay bằng **Vitest** thay vì `node scripts/*.ts` (không cần `tsx`, không cần `--experimental-strip-types`) | §3.9, §3.10, §5 (T7) |
| Dùng `Direction` **lowercase** xuyên suốt, map 1-1 tại biên API | §3.2, §3.7 |
| Thêm mode `jev-safe` + trần `maxCalls` | §3.6, §3.7 |

> **Bản plan chuẩn của Phase 2 là file này** (`docs/plan/PLAN-phase2-jev.md`, PR #3). Các bản plan/review khác trong repo là **tài liệu tham khảo**, không phải nguồn chuẩn — xem §12.

---

## 0.1 Bối cảnh Jev (đọc trước khi code)

| Khái niệm | Nội dung |
|---|---|
| Jev là gì | Model của TypeSafe (System One), gọi qua REST, **trả lựa chọn có xác suất** — không sinh văn bản |
| Endpoint | `POST https://api.typesafe.ai/v1/systemone` (có thể override bằng `JEV_BASE_URL` để trỏ mock server) |
| Auth | Header `Authorization: Bearer $TYPESAFE_API_KEY` — **key chỉ nằm ở server** |
| Câu hỏi | `questions.move = { type: 'choice', instructions, criteria }` — `criteria` là map `option → mô tả` |
| Trả về | `answers.move.choice` (option đã chọn), `.confidence`, `.probabilities`; kèm `model`, `usage.{input_tokens,output_tokens}` |
| Vai trò trong game | **Jev = proposer** (đề xuất), **planner = certifier** (quyết định thực thi). Không bao giờ để model tự quyết nước đi |
| Ràng buộc cứng | `choice` phải ∈ `legal_actions`; nếu không → **veto** + dùng planner |

> Nguyên tắc số 1 của Phase 2: **mọi nước đi thực thi đều phải qua certifier.** Jev không bao giờ được ghi thẳng vào state.

---

## 1. Mục tiêu & phạm vi

### 1.1 In scope

1. **Planner/Certifier thuần TS** (`src/core/planner/**`): xây chu trình Hamiltonian cho lưới 20x20, phát hiện rắn có nằm đúng chu trình, sinh nước đi *certified*, và fallback heuristic khi rắn đã lệch chu trình.
2. **Agent loop** (`src/core/agent/**`): vòng lặp tự động — lấy state → xin nước đi → apply → tick tiếp. Tôn trọng input buffer FIFO max 2 của Phase 1 (không đảo 180°).
3. **Tích hợp Jev API** qua **proxy cục bộ** (`server/**`): key chỉ ở server, browser không bao giờ chạm `api.typesafe.ai`.
4. **Chế độ chơi** qua URL: `?mode=human|planner|jev`, `?seed=`, `?tickMs=`, `?jev=auto|force`, `?maxCalls=`.
5. **UI quyết định** (panel "Jev đang nghĩ gì"): nguồn quyết định (`planner` / `jev` / `jev-veto` / `forced`), lý do veto, legal actions, metrics, latency, token.
6. **Benchmark + replay JSON** chạy bằng **Vitest** (không thêm dependency): 100 ván offline đều 397 điểm; replay phát lại khớp từng trường.
7. **Mở rộng hợp đồng test**: `window.__SNAKE_AGENT__` (giữ nguyên `__SNAKE_STATE__`), testid mới cho panel.
8. **CI mở rộng + review gate** (phần của Guard-Bot): typecheck server, test không được gọi network thật, quét rò rỉ secret, checklist review PR.

### 1.2 Out of scope (Phase 2)

- Deploy server ra Internet, auth/rate-limit cho proxy (proxy chỉ bind `127.0.0.1`).
- Multi-player, leaderboard, UI đồ họa nâng cao.
- Huấn luyện / fine-tune model.
- **E2E browser bắt buộc trong CI** — owner "tạm thời chưa quyết" (§0 #5); đề xuất để Phase 3.
- Đổi luật chơi, đổi kích thước lưới, đổi trải nghiệm `human` mặc định.

---

## 2. Kiến trúc Phase 2

```
┌──────────────────────────────── browser (Vite) ────────────────────────────────┐
│  src/main.ts                                                                 │
│    ├─ mode=human  : bàn phím (Phase 1)                                        │
│    ├─ mode=planner: AgentLoop ← Planner/Certifier (thuần TS, offline)         │
│    └─ mode=jev    : AgentLoop ← Certifier ← JevClient ──HTTP──┐                │
│                                                                    │            │
│  src/core/agent/  : vòng lặp async, prefetch, quyết định, thống kê │            │
│  src/core/planner/: cycle, legal, heuristic, certify (thuần TS)   │            │
│  src/testBridge.ts: window.__SNAKE_STATE__ (giữ nguyên)           │            │
│                   + window.__SNAKE_AGENT__ (mới)                  │            │
│  src/ui/hud.ts   : panel quyết định, chọn mode                   │            │
└─────────────────────────────────────────────────────────────────┼────────────┘
                                                                  │ POST /api/jev/move
                                                                  ▼
┌──────────────────────── server (Node, chỉ 127.0.0.1) ─────────────────────────┐
│  server/index.ts        : HTTP server + static dist/  (prod/preview)          │
│  server/vitePlugin.ts   : mount /api/* vào Vite dev server (dev)              │
│  server/jevProxy.ts     : validate state → build payload → gọi Jev → map lỗi  │
│  server/config.ts       : đọc .env (TYPESAFE_API_KEY, JEV_MODEL, JEV_BASE_URL)│
│  TYPESAFE_API_KEY chỉ sống ở đây. Không log, không trả về client.           │
└───────────────────────────────────────────────────────────────────────────────┘
```

**Quy tắc phân lớp (giữ đúng tinh thần Phase 1):**

- `src/core/**` (kể cả `planner/`, `agent/`) **thuần TS**: không `window`, `document`, `localStorage`, `fetch`, `setTimeout`. Test `purity.test.ts` (Phase 1) **phải mở rộng** để quét luôn 2 thư mục mới.
- Mọi I/O (HTTP, timer, storage) nằm ở `src/platform/**` và `server/**`, đằng sau interface để test được bằng fake.

---

## 3. Thiết kế chi tiết

### 3.1 Chu trình Hamiltonian 20x20 (`src/core/planner/cycle.ts`)

Bốn mươi tư ô phải tạo thành **một chu trình khép kín** sao cho nếu rắn bám theo chu trình thì **không bao giờ chết** và cuối cùng **lấp đầy bàn** (điểm tối đa = `400 - 3 = 397`).

**Cách xây (row-serpentine, dành riêng cột 0 làm đường về):**

```
hàng 0 : (0,0) → (1,0) → ... → (19,0)                    // đi ngang từ trái sang phải
hàng 1 : (19,1) → (18,1) → ... → (1,1)                    // zig-zag, hàng lẻ đi từ phải sang trái
hàng 2 : (1,2)  → (2,2)  → ... → (19,2)                   // hàng chẵn đi từ trái sang phải
...
hàng 19: (19,19) → ... → (1,19)
cột 0  : (0,19) → (0,18) → ... → (0,1) → quay lại (0,0)  // đường về, khép kín
```

- Tổng số ô: `20 (hàng 0) + 19×19 (hàng 1..19, x=1..19) + 19 (cột 0, y=1..19) = 400` ✔ mỗi ô đúng 1 lần.
- Ô kề nhau trong chu trình luôn lân cận 4 hướng ✔; ô cuối `(1,19)` kề `(0,19)` ✔; `(0,1)` kề `(0,0)` ✔.

**Quan trọng — khớp với state khởi tạo của Phase 1:**
Phase 1 khởi tạo rắn: đầu `(10,10)`, thân `(9,10)`, `(8,10)`, hướng `right`.
Trong chu trình trên, **hàng 10 là hàng chẵn → đi từ trái sang phải**, nên thứ tự trên chu trình là `... (8,10) → (9,10) → (10,10) → (11,10) → ...`.
⇒ Đầu rắn nằm đúng trên chu trình, thân nằm **ngay phía sau** trên chu trình, và nước đi tiếp theo của chu trình là `right` — **đúng hướng đang đi**. Không cần sửa Phase 1.

> **Đã kiểm chứng bằng prototype** (Lead-Bot, 2026-11-28): dựng chu trình + mô phỏng đúng luật Phase 1 (ăn mồi không rút đuôi; ô đuôi rút trong tick đó vẫn hợp lệ) → **200/200 ván thắng, avg 397, max 397**. Kỳ vọng "planner 100/100 ván đạt 397" của plan là **bằng chứng được**, không phải suy đoán.
> Ngược lại, "jev ≥ planner, 0 chết" và "heuristic giữ an toàn khi lệch chu trình" là **giả định** → bắt buộc đo bằng test, không được coi là sẵn có.

⇒ **Bắt buộc có test khẳng định điều này** (`tests/unit/planner.cycle.test.ts`): với `createGame()` mặc định, `cycleAligned(state) === true` và `certifiedMove(state) === 'right'`. Đây là test "neo" của cả Phase 2 — nếu ai đó sửa vị trí khởi tạo của Phase 1 thì test này đỏ và planner mất đảm bảo 397.

**Hàm cần có (thuần TS, không I/O):**

| Hàm | Chữ ký | Việc |
|---|---|---|
| `buildCycle(w, h)` | `(w: number, h: number) => Cell[]` | Dựng chu trình; throw nếu `w` hoặc `h` lẻ (chỉ hỗ trợ lưới chẵn — 20x20 thỏa) |
| `cycleIndexMap(cycle)` | `Map<string, number>` | key `x,y` → chỉ số trên chu trình |
| `isCycleAligned(state)` | `(state) => boolean` | Thân rắn có nằm **đúng thứ tự ngược** trên chu trình không (đầu tại `i`, thân tại `i-1, i-2, ...`) |
| `certifiedCycleMove(state)` | `(state) => Direction \| null` | Nước đi kế tiếp trên chu trình, `null` nếu không còn align |

### 3.2 Nước đi hợp lệ & hướng (`src/core/planner/legal.ts`)

**Quy ước hướng (thống nhất toàn hệ thống):** `Direction` của Phase 1 là `'up' | 'down' | 'left' | 'right'` (**lowercase**). Giữ nguyên lowercase ở **mọi** tầng: core, agent, payload JSON, panel UI, replay. Chỉ map 1-1 tại biên API (không cần — `criteria` của Jev là map option tùy ý, dùng chính key lowercase cũng hợp lệ ⇒ **không cần bảng chuyển đổi nào**, giảm hẳn bề mặt lỗi so sánh đề xuất của model).

`legalMoves(state): Direction[]` — tính đúng theo luật Phase 1:
- Ngoài lưới → không hợp lệ.
- Vào ô thân → không hợp lệ, **trừ** ô đuôi sẽ được rút trong chính tick đó (không ăn mồi) → hợp lệ (khớp `src/core/engine.ts`).
- Đảo 180° với hướng hiện tại → loại (đồng thời `applyDirection` của Phase 1 cũng chặn, nhưng planner phải tự lọc để payload gửi Jev không chứa nước đi tự sát).

### 3.3 Heuristic khi rắn đã lệch chu trình (`src/core/planner/heuristic.ts`)

Khi rắn không còn align (ví dụ người chơi đã bấm vài phím, hoặc Jev đã đưa rắn rời chu trình), planner dùng heuristic **tất định**, không gọi API:

Với mỗi nước đi hợp lệ, mô phỏng 1 tick (`afterMove`) rồi chấm điểm bằng BFS trên lưới (chặn = thân rắn sau nước đi):

| Tiêu chí | Ý nghĩa | Ưu tiên |
|---|---|---|
| `tailOk` | đầu sau nước đi còn BFS tới được **đuôi** (không tự bóp nghẹt) | 1 (cao nhất) |
| `foodOk` | mồi còn BFS tới được, hoặc nước đi này ăn được mồi | 2 |
| `space` | số ô trống liên thông (BFS reachable) — giữ vùng trống lớn | 3 |
| `dist` | khoảng cách Manhattan tới mồi | 4 (thấp hơn tốt hơn) |

Đây chính là "safe-heuristic" của bản base, **viết lại** cho 20x20 với TS và tên hàm mới.

### 3.4 Certifier (`src/core/planner/certify.ts`)

```ts
type DecisionReason =
  | 'certified'        // khớp nước certified của chu trình
  | 'breaks-cycle'     // đề xuất phá vỡ chu trình
  | 'illegal'          // không hợp lệ (không có trong legal)
  | 'safe-heuristic'   // hợp lệ và pass heuristic
  | 'unsafe-heuristic' // hợp lệ nhưng heuristic cho là nguy hiểm
  | 'forced'           // chỉ còn đúng 1 nước hợp lệ
  | 'no-legal';        // hết nước đi

interface Decision {
  action: Direction | null;   // nước sẽ thực thi
  proposed: Direction | null; // nước Jev đề xuất (nếu có)
  accepted: boolean;          // đề xuất có được chấp nhận không
  reason: DecisionReason;
  certified: Direction | null;
  legal: Direction[];
  metrics: MoveMetrics | null;
}
```

Quy tắc:
1. `legal` rỗng → `no-legal`, `action = null` (ván kết thúc).
2. Còn **1** nước hợp lệ → `forced`, `action` = nước đó (không gọi API, không cần model).
3. Rắn còn align → `certified` = nước kế tiếp trên chu trình.
   - Nếu Jev đề xuất đúng `certified` → `accepted=true, reason='certified'`.
   - Nếu Jev đề xuất khác → `accepted=false, reason='breaks-cycle'`, `action = certified` (giữ đảm bảo không chết).
4. Rắn đã lệch → dùng heuristic:
   - Đề xuất của Jev hợp lệ **và** pass heuristic (`tailOk && foodOk`) → `accepted=true, reason='safe-heuristic'`, `action = đề xuất`.
   - Ngược lại → `accepted=false`, `reason='unsafe-heuristic'` hoặc `'illegal'`, `action` = nước tốt nhất theo heuristic.

**Ngữ nghĩa `reason` / `source` / `accepted` (chốt 2026-11-28 — `reason` mô tả *lý do quyết định được thực thi*, không phải lý do đề xuất bị từ chối):**

| Tình huống | `proposed` | `reason` | `source` | `accepted` |
|---|---|---|---|---|
| Planner hành động, rắn còn trên chu trình | `null` | `certified` | `planner` | `false` |
| Planner hành động, rắn đã lệch chu trình | `null` | `safe-heuristic` | `planner` | `false` |
| Jev đề xuất đúng nước certified | có | `certified` | `jev` | `true` |
| Jev đề xuất phá vỡ chu trình (hợp lệ) | có | `breaks-cycle` | `jev-veto` | `false` |
| Jev đề xuất không hợp lệ | có | `illegal` | `jev-veto` | `false` |
| Jev đề xuất hợp lệ nhưng nguy hiểm | có | `unsafe-heuristic` | `jev-veto` | `false` |
| Chỉ còn 1 nước hợp lệ | có/không | `forced` | `forced` | `true` khi khớp |
| Hết nước đi | — | `no-legal` | `planner` | `false` |

- **Panel chỉ hiện nhãn "veto" khi `source === 'jev-veto'`** — mọi `source` khác không được gắn nhãn veto.
- `accepted = true` **chỉ** khi quyết định thực thi đúng bằng đề xuất của Jev; `proposed = null` thì `accepted = false` (không có đề xuất nào được chấp nhận).
- ⚠️ Ràng buộc bắt buộc: `reason` **không được** là `'illegal'` khi quyết định do planner đưa ra (`proposed = null`) — nước đi hợp lệ của planner không phải "illegal". Đây là dữ liệu hiển thị cho người và trả về client ⇒ phải đúng.

> Kết quả bảo đảm: **dù Jev trả về bất cứ gì, ván không bao giờ chết do nước đi của model.** Đây là tiêu chí nghiệm thu số 1.

### 3.5 Agent loop (`src/core/agent/`) — tách nhịp tick khỏi mạng

Vấn đề gốc: lệnh gọi Jev mất hàng trăm ms → hàng giây. Nếu vòng lặp là `await moveProvider()` rồi `sleep(tickMs)` thì `?jev=force` kéo một ván thành **hàng chục phút**, và game **đứng hình** khi mạng lỗi.

**Thiết kế: agent giữ nhịp `tickMs`, quyết định được prefetch trước.**

```
agentLoop(state, { moveProvider, tickMs, onDecision }):
  pending = null                       // quyết định đang chờ
  while (state.status !== 'gameover'):
    if (state.status === 'start') start(state)

    if (pending === null) pending = await moveProvider(state)   // chỉ chờ khi CHƯA có quyết định
    decision = pending
    pending = null

    if (decision.action === null) break

    // FIFO buffer của Phase 1: chỉ gửi khi hàng đợi rỗng, và không đảo 180°
    if (state.queued.length === 0 && decision.action !== opposite(state.direction)):
        applyDirection(state, decision.action)

    await sleep(tickMs)
    step(state)                        // 1 tick
```

Quy tắc bắt buộc:
- **Prefetch 1 quyết định**: sau khi dùng quyết định hiện tại, **ngay lập tức** gọi `moveProvider` cho state kế tiếp và để nó "nổi" trong khi game vẫn tick ⇒ độ trễ mạng **không cộng** vào thời gian chơi. Quyết định cũ đến muộn ⇒ **bỏ** (state đã đổi) và dùng fallback planner.
- **Validate lại lúc áp dụng**: dù quyết định được prefetch từ state trước, **luôn** re-validate trên state hiện tại trước khi apply (nước đi còn hợp lệ? còn là hợp lệ không? có phải hướng đối diện không?) — nếu không còn hợp lệ ⇒ **bỏ quyết định cũ** ⇒ dùng nước đi planner tính lại từ state hiện tại. Không bao giờ apply một quyết định đã cũ.
- **Luôn có planner làm fallback**: nếu `moveProvider` lỗi (network, 5xx, timeout) hoặc quyết định đến muộn ⇒ **dùng nước đi planner** ⇒ game **không bao giờ đứng**, và vẫn an toàn. Lỗi được ghi vào `stats` và panel.
- `applyDirection` của Phase 1 **từ chối** hướng đối diện và từ chối khi hàng đợi đầy 2 phần tử ⇒ agent phải **chờ hàng đợi rỗng** (`state.queued.length === 0`) trước khi yêu cầu nước đi mới; nếu không, nước đi của Jev có thể bị **bỏ rơi âm thầm** và rắn đi sai hướng (bug rất dễ mắc, phải có test).
- `step()` chỉ chạy khi `status === 'playing'` ✔ (đã có sẵn trong engine).
- Khi `status === 'gameover'` → agent dừng, ghi `finalState`.
- Agent **không** tự restart nếu không có yêu cầu (tránh vòng lặp vô hạn khi model hỏng).

### 3.6 `moveProvider` — các chế độ

| Chế độ | Nguồn nước đi | Gọi API? | Kết quả kỳ vọng |
|---|---|---|---|
| `planner` | Chu trình (nếu align) → heuristic (nếu lệch) | ❌ | **397 điểm / 397 ván** (seed bất kỳ) — *đã kiểm chứng 200 ván* |
| `jev` + `?jev=auto` (mặc định) | Certifier: nếu còn certified → dùng certified; nếu lệch chu trình → gọi Jev, veto nếu nguy hiểm | ✅ (chỉ khi cần) | ≥ planner về điểm, 0 chết |
| `jev` + `?jev=force` | **Gọi Jev mỗi tick** (owner đã duyệt), certifier vẫn quyết định | ✅ mỗi tick | Dùng để demo panel + **đo chi phí/latency** |
| `jev` + `?jev=safe` | Gọi Jev **định kỳ** (mỗi N tick) nhưng veto nếu phá chu trình | ✅ có kiểm soát | Vẫn 397/397 mà vẫn demo được panel |

**Trần chi phí (`?maxCalls=`, owner duyệt gọi mỗi tick):**
- `maxCalls` = số lần gọi Jev tối đa **mỗi ván**. Mặc định **500** (**đã chốt** theo owner 2026-11-28); `?maxCalls=0` = không giới hạn (chỉ dùng khi owner cố ý đo chi phí).
- Vượt trần ⇒ server trả `429 budget-exceeded` và agent **fallback về planner** ⇒ game vẫn chạy, không mất tiền vô ích.
- Panel + `__SNAKE_AGENT__.stats` hiển thị `jevCalls`, `vetoes`, `budgetExhausted`, `totalLatencyMs`.
- **Mặc định `?jev=auto`** ⇒ mở game bình thường **không** đốt tiền. `force` phải **tự gõ tay** trên URL.

**Trần 2 lớp (chốt 2026-11-29 — owner duyệt phương án C, thay mô hình 1 lớp):**

Một lớp **không đủ**, vì khoá budget luôn có thể bị "mua lại": key theo connection ⇒ client mở connection mới là có budget mới; key theo id do client tự sinh ⇒ client đổi id là có budget mới. Vì vậy trần gồm **2 lớp độc lập, cùng trả `429`**:

| Lớp | Khoá | Trần | Reset |
|---|---|---|---|
| 1 — theo **ván** | header `X-Snake-Session` (client sinh **1 lần** khi bắt đầu ván hoặc chơi lại; chỉ `[A-Za-z0-9_-]{8,64}`) | `JEV_MAX_CALLS` (= `?maxCalls=`, mặc định **500**) | ván mới ⇒ id mới ⇒ budget mới |
| 2 — theo **IP/instance** | `remoteAddress` | `JEV_MAX_CALLS_PER_IP_PER_MINUTE`, mặc định **`maxCalls * 2` = 1000** (giữ fallback đọc `JEV_MAX_CALLS_PER_IP`) | **cửa sổ cố định 60 s** (`IP_BUDGET_WINDOW_MS = 60_000`), **không trượt** theo traffic và **không reset theo `tick`** |

- **Định nghĩa "ván"**: một lượt chơi từ lúc bắt đầu/reload/chơi lại (`R`) đến `gameover` hoặc chơi lại. Client sinh id **một lần** khi bắt đầu ván và gửi ở **mọi** request `/api/jev/move`.
- Header **thiếu hoặc sai định dạng** ⇒ server dùng session mặc định (`DEFAULT_SESSION`), **không** cấp budget mới ⇒ không thể "xin thêm call" bằng connection mới hay header rác.
- **Lớp 2 là lớp bảo vệ chi phí, không phải chống đối khách**: người chơi đổi IP (ví dụ mạng di động) hoặc gọi quá ngưỡng trong cùng cửa sổ 60 s **có thể bị 429** ⇒ agent fallback planner, game vẫn chạy. Đây là hành vi **có chủ ý** (thà chặn còn hơn mất tiền) — ghi rõ ở README §4 khi làm T8 để owner không hiểu nhầm lúc demo.
- **Không dùng trần IP tích luỹ** (không reset): sau N ván từ cùng IP sẽ cạn budget ⇒ demo T8 mất Jev; **không dùng cơ chế reset theo `state.tick === 0`** (có thể bị bypass) và **không làm cửa sổ trượt** (traffic 429 liên tục không được đẩy `windowStart` về sau).
- Cả 2 lớp dùng **cùng shape** response `429 budget-exceeded` hiện tại ⇒ client **không** phải đổi contract, chỉ tăng `budgetExhausted` trong panel.
- **Bắt buộc có test tầng transport** (`createApiHandler` thật, connection mới cho mỗi request): 4 connection + cùng session id ⇒ `[200,429,429,429]`; session id mới ⇒ `200`; đổi session id mỗi request ⇒ vẫn bị **lớp 2** chặn; quay lại id ván cũ ⇒ `429`; thiếu/sai header qua nhiều connection ⇒ dùng chung `DEFAULT_SESSION`; `tick 1 → tick 0` không nạp lại IP bucket và cửa sổ chỉ mở lại sau đúng 60 s. Mutation bỏ đọc `sessionId:` / bỏ validate / bỏ trần IP / cửa sổ trượt phải làm test **đỏ** (xem §6).

### 3.7 Proxy Jev (`server/`)

| Route | Method | Nội dung |
|---|---|---|
| `/api/status` | GET | `{ jevConfigured: boolean, model: string, maxCalls }` — không lộ key |
| `/api/jev/move` | POST | `{ state, explain? }` → decision |

**Payload gửi lên Jev** (bám sát `state`/`questions` của API chính thức; hướng lowercase xuyên suốt):

```jsonc
{
  "model": "jev-latest",
  "state": {
    "board": { "width": 20, "height": 20 },
    "head":  { "x": 10, "y": 10 },
    "body":  [ { "x": 10, "y": 10 }, { "x": 9, "y": 10 } ],  // index 0 = đầu
    "food":  { "x": 3, "y": 7 },
    "score": 12,
    "tick": 45,
    "legal_actions": ["up", "down", "left", "right"],
    "instructions": "The snake has left its safe Hamiltonian cycle. Choose exactly one legal move that restores safety: keep the body able to reach its tail, keep free space connected, and do not seal off the food. The body includes the head at index zero. You cannot reverse into the body."
  },
  "questions": {
    "move": {
      "type": "choice",
      "instructions": "Choose exactly one safe legal action to maximize long-term survival and eventually fill the board.",
      "criteria": {
        "up":    "Move snake head up. Avoid collisions and future traps; prefer reachable food and preserve free space.",
        "down":  "Move snake head down. ...",
        "left":  "Move snake head left. ...",
        "right": "Move snake head right. ..."
      }
    }
  }
}
```

**Response trả về cho browser** (chuẩn hoá, không lộ chi tiết nội bộ):

```jsonc
{ "action": "up", "source": "jev", "confidence": 0.82, "probabilities": {...},
  "accepted": true, "reason": "safe-heuristic", "certified": null,
  "legal": ["up","down"], "metrics": { "tailOk": true, "foodOk": true, "space": 180, "dist": 5 },
  "latencyMs": 812, "model": "jev-1.14.0", "usage": { "input_tokens": 420, "output_tokens": 30 } }
```

**Validate state trước khi gọi API** (bắt buộc, tránh đốt tiền với state hỏng):
`snake` là mảng 1..400 ô, tọa độ nguyên trong lưới, **không ô trùng nhau**; `food` hợp lệ và **không nằm trên thân**; `score === snake.length - 3`; `tick` là số nguyên ≥ 0.

**Bảng mã lỗi (giữ nhất quán với bản base để dev quen):**

| HTTP | Khi nào |
|---|---|
| 400 | JSON sai hoặc state không nhất quán |
| 413 | payload > 15 KB |
| 415 | `Content-Type` ≠ `application/json` |
| 422 | không còn nước đi hợp lệ |
| 429 | đã vượt trần `maxCalls` (budget) |
| 502 | Jev trả lỗi / timeout mạng / `choice` không hợp lệ |
| 504 | Jev timeout (mặc định 12 s) |
| 503 | server chưa có `TYPESAFE_API_KEY` |

**Không bao giờ** log `TYPESAFE_API_KEY`, không trả key trong body lỗi, không log toàn bộ payload ở mức `info` (payload chứa state game, không chứa bí mật — nhưng vẫn log ở mức `debug`).

**Quyết định #3 — chạy server thế nào (owner duyệt: cả hai):**

| Môi trường | Cách chạy | Vì sao |
|---|---|---|
| **Dev** (`npm run dev`) | **Vite plugin** (`server/vitePlugin.ts`) mount thẳng `/api/*` vào dev server | Cùng origin với app ⇒ **không CORS**, không cần mở thêm port, `npm run dev` là đủ. Key đọc từ `.env` ở máy dev ⇒ không xuống browser |
| **Prod / preview** (`npm run preview`) | **Script Node độc lập** (`server/index.ts`) serve `dist/` + `/api/*`, bind `127.0.0.1` | Không phụ thuộc Vite, chạy được ở mọi nơi; là nơi duy nhất chứa key |

Cả hai dùng **chung `server/jevProxy.ts`** ⇒ logic validate/payload/error-mapping chỉ có **một** bản, test được bằng Vitest.
Client luôn gọi `/api/jev/move` (same-origin) → không cần biết port của proxy.

### 3.8 Tham số URL & hợp đồng test mới

| Tham số | Giá trị | Mặc định | Ý nghĩa |
|---|---|---|---|
| `?mode=` | `human` \| `planner` \| `jev` | `human` | Chế độ chơi |
| `?seed=` | số nguyên | ngẫu nhiên | Seed cho `createRng(seed)` → ván **tất định**, cần cho replay/bench |
| `?tickMs=` | 20..5000 | 150 | Giữ nguyên Phase 1 |
| `?jev=` | `auto` \| `force` \| `safe` | `auto` | `force` = gọi Jev **mỗi tick** (owner duyệt); `safe` = gọi định kỳ, veto nếu phá chu trình |
| `?maxCalls=` | số nguyên ≥ 0 | 500 | Trần số lần gọi Jev mỗi ván; `0` = không giới hạn |

**Test bridge:**
- `window.__SNAKE_STATE__` — **giữ nguyên 100%** (contract đã merge, không được phá).
- `window.__SNAKE_AGENT__` (mới) — snapshot chỉ-đọc, deep-clone + freeze:
  `{ mode, running, lastDecision: { action, proposed, accepted, reason, source, certified, legal, metrics, latencyMs, confidence, usage }, stats: { ticks, jevCalls, vetoes, budgetExhausted, totalLatencyMs, errors } }`.

**Panel UI (owner duyệt: CÓ)** — hiển thị: chế độ, nguồn quyết định, hành động, đề xuất của Jev, kết quả accept/veto + lý do, legal actions, metrics (`tailOk/foodOk/space/dist`), latency, token dùng, số lần gọi API / trần.
**Testid mới:** `agent-mode`, `agent-decision`, `agent-reason`, `agent-latency`. Phải cập nhật README §4 (danh sách testid) — nếu không, contract và code lệch nhau → `[BLOCKER]` khi review.

### 3.9 Replay JSON

```jsonc
{ "version": 1, "seed": 42, "mode": "planner", "grid": { "w": 20, "h": 20 },
  "actions": [ { "tick": 0, "action": "right" }, ... ],
  "decisions": [ { "tick": 0, "source": "planner", "reason": "certified", "action": "right" } ],
  "final": { "score": 397, "tick": 3970, "status": "gameover", "deathReason": "filled" } }
```

- Logic replay nằm ở `src/core/agent/replay.ts` (thuần TS) — test `tests/bench/replay.test.ts` chạy lại core với cùng `seed` → **phải cho kết quả giống hệt** (`final` khớp từng trường). Khớp ⇒ chứng minh tính tất định của core.

### 3.10 Benchmark (chạy bằng Vitest, không thêm dependency)

Owner duyệt **zero-dependency** ⇒ **không** dùng `tsx`, **không** dùng `node --experimental-strip-types` (CI chạy Node 22, cờ thử nghiệm ⇒ CI dễ vỡ). Logic benchmark nằm ở `src/core/agent/bench.ts` (thuần TS), **assertion** nằm trong Vitest ⇒ nằm ngay trong `npm test` của CI:

```
npm test -- tests/bench            # chạy 100 ván planner, assert 100/100 ván đạt 397 điểm
```

| Chế độ | Nguồn nước đi | Gọi API? | Kỳ vọng |
|---|---|---|---|
| `planner` | chu trình | ❌ | **100/100 ván đạt 397**, `deathReason = 'filled'` |
| `jev` (offline) | planner làm certifier, Jev **giả lập** (không network) | ❌ | 100/100 ván đạt 397, `apiCalls = 0` |
| `jev` (API thật) | gọi API | ✅ | **chạy tay**, có key, cần người canh — **không đưa vào CI** |

> Nếu sau này cần CLI `npm run bench` cho người không chạy test: xuất ra 1 script mỏng gọi `vitest run tests/bench` (không thêm dep). Không viết `scripts/bench.ts` chạy bằng `node` ⇒ tránh vấn đề build TS ở CI.

**Ngân sách thời gian CI (đo thật 2026-11-28, đã hiệu chỉnh sau khi đo với engine thật):**
- 1 ván đi hết bàn tốn **≈ 39.700 tick** khi mồi được spawn **ngẫu nhiên** như `src/core/food.ts` (đo: 30 ván = 1.190.625 tick, avg 39.688) — mồi có thể rơi xa phía sau đuôi, rắn phải đi nhiều vòng.
- **Với engine thật (`src/core/engine.ts` + `spawnFood` + `createRng`): 100 ván ≈ 98 s** (đo lúc review PR #9: ~0,98 s/ván) ⇒ **không** nên chạy 100 ván random-thật trong CI mỗi lần.
- Bộ sinh mồi **"forward"** (deterministic, mồi luôn là ô trống kế tiếp trên chu trình) ⇒ **≈ 397 tick/ván** ⇒ 100 ván chạy **< 1 s**.
- ⇒ **Benchmark CI nên 2 tầng**: (1) **100 ván** bằng bộ sinh nhanh (chứng minh chiến lược chu trình luôn thắng 397) + (2) **5–10 ván** bằng `createRng(seed)` **thật** của engine (chứng minh luật `spawnFood` thật cũng đạt 397) ≈ 5–10 s.
- ⇒ **Bắt buộc: KHÔNG đặt `expect()` trong vòng lặp nóng** (hàng chập nghìn assertion mỗi ván ⇒ CI chậm và thông báo lỗi khó đọc). Ghi sai lệch vào biến, **assert một lần sau vòng lặp**.


---

## 4. Cấu trúc thư mục dự kiến (Phase 2)

```
mini-game-snake/
├─ server/                      # MỚI — Node, chỉ bind 127.0.0.1
│  ├─ index.ts                  # HTTP server (prod/preview): static dist/ + /api/*
│  ├─ vitePlugin.ts             # MỚI — mount /api/* vào Vite dev server
│  ├─ jevProxy.ts               # build payload, gọi Jev, map lỗi, budget maxCalls
│  ├─ stateValidator.ts         # validate state trước khi gọi API
│  └─ config.ts                 # đọc .env (không phụ thuộc ngoài)
├─ src/
│  ├─ core/
│  │  ├─ planner/               # MỚI (thuần TS)
│  │  │  ├─ cycle.ts            # buildCycle, index map, isCycleAligned, certifiedCycleMove
│  │  │  ├─ legal.ts            # legalMoves
│  │  │  ├─ heuristic.ts        # afterMove, moveMetrics, chooseHeuristicMove
│  │  │  └─ certify.ts          # certifyDecision(state, proposed) -> Decision
│  │  └─ agent/                 # MỚI (thuần TS)
│  │     ├─ agent.ts            # vòng lặp async + prefetch + fallback planner
│  │     ├─ bench.ts            # MỚI — chạy N ván offline (thuần TS)
│  │     ├─ replay.ts           # MỚI — phát lại replay JSON (thuần TS)
│  │     └─ types.ts            # MoveProvider, AgentStats, AgentDecision
│  ├─ platform/
│  │  ├─ jevClient.ts           # MỚI — fetch tới proxy (chỉ trong browser)
│  │  ├─ seed.ts                # MỚI — parseSeed + tạo rng tất định
│  │  └─ urlParams.ts           # MỞ RỘNG: mode, seed, jev, maxCalls
│  ├─ ui/
│  │  ├─ hud.ts                 # MỞ RỘNG — panel quyết định
│  │  └─ agentPanel.ts          # MỚI
│  └─ testBridge.ts             # MỞ RỘNG — __SNAKE_AGENT__
├─ tests/
│  ├─ unit/
│  │  ├─ planner.cycle.test.ts  # MỚI — 400 ô đúng 1 lần, khép kín, align với state Phase 1
│  │  ├─ planner.legal.test.ts
│  │  ├─ planner.heuristic.test.ts
│  │  ├─ planner.certify.test.ts
│  │  ├─ agent.loop.test.ts      # MỚI — FIFO buffer, prefetch, fallback khi lỗi mạng
│  │  └─ purity.test.ts          # MỞ RỘNG — quét core/planner, core/agent
│  ├─ bench/
│  │  ├─ bench.planner.test.ts   # MỚI — 100 ván planner đều 397 điểm
│  │  └─ replay.test.ts          # MỚI — replay khớp final
│  └─ integration/
│     ├─ jevProxy.test.ts        # MỚI — stub server, đủ mã lỗi 400/413/415/422/429/502/503/504
│     └─ noNetwork.ts            # MỚI — chặn fetch ngoài 127.0.0.1
├─ scripts/
│  └─ check-secrets.mjs         # MỚI — CI quét rò rỉ TYPESAFE_API_KEY (không cần dep)
├─ tsconfig.server.json         # MỚI — typecheck riêng cho server
├─ .env.example                 # MỚI — TYPESAFE_API_KEY=, JEV_MODEL=, PORT=, JEV_BASE_URL=, JEV_MAX_CALLS=
└─ docs/plan/PLAN-phase2-jev.md # file này (bản chuẩn)
```

### 4.1 Vì sao giữ zero-dependency (quyết định #2 của owner)

| | `fetch` thuần (đã chọn) | `@typesafe-ai/sdk` |
|---|---|---|
| Dependency | **0 package mới** ⇒ `package-lock.json` không đổi, `npm ci` ổn định | +1 runtime dep, phải commit lockfile, có thể breaking-change theo phiên bản |
| Type cho câu trả lời | tự định nghĩa interface + runtime validate (~40 dòng) | có sẵn type cho `choice/score/noul/box` |
| Retry/backoff chuẩn | tự viết | có sẵn |
| Phạm vi dùng thật | **1 endpoint + 1 câu hỏi `choice`** ⇒ SDK không mang lại giá trị lớn | hữu ích khi dùng **nhiều primitive** (score/noul/box) hoặc nhiều loại câu hỏi |
| Theo quickstart chính thức | ✔ (ví dụ bash dùng `curl`) | ✔ |
| Node yêu cầu | bất kỳ Node có `fetch` | ≥ 22.18 |

**Điều kiện để đổi sang SDK (ghi lại để sau này không phải tranh luận lại):** khi (1) cần ≥ 2 loại primitive, **hoặc** (2) cần retry/backoff chuẩn của TypeSafe, **hoặc** (3) cần streaming. Trước đó giữ `fetch` thuần.

Phần **validate state + timeout + map lỗi + budget** ta vẫn phải tự viết **dù chọn SDK hay không** ⇒ chọn SDK không giúp bớt phần khó nhất, chỉ bớt phần dễ.

---

## 5. Chia task — 5 task TUẦN TỰ (không chạy song song)

Nhánh: `feature/phase2-jev` (từ `main`). Mỗi task = 1 commit + review của Guard-Bot trước khi qua.

| # | Task | File sở hữu | Definition of Done |
|---|---|---|---|
| **T4** | Planner/Certifier thuần TS | `src/core/planner/**`, `tests/unit/planner.*.test.ts` | `buildCycle(20,20)` gồm đúng 400 ô khép kín; **`createGame()` mặc định phải `isCycleAligned === true`**; `certifiedCycleMove` trả `'right'`; `legalMoves` khớp luật engine (kể cả ô đuôi sẽ rút); heuristic xếp hạng đúng 4 tiêu chí; **hướng lowercase xuyên suốt**; **gộp assert "neo" N1..N5** (N1 400 ô không trùng; N2 khép kín + mọi cặp kề 4 hướng kể cả cuối–đầu; N3 align + `certified='right'`; N4 ≥ 100 seed offline đều 397 điểm, **0 fetch**, có `noNetwork` guard; N5 **không hardcode kích thước bảng / tham chiếu dự án 12x12** — 4 luật: (i) số `141` xuất hiện **độc lập trong executable code** (đã strip comment + string) = lỗi; (ii) số `12` **chỉ** bị flag khi ở **ngữ cảnh board** (`W|H|width|height|size|board` = 12, hoặc cặp `12,12`) — vì `12` hợp lệ ở chỗ khác (vd timeout 12 s); (iii) file nào **dùng** `GRID_W`/`GRID_H`/`START_LENGTH` thì phải **import từ `src/core/constants.ts`** — kiểm trên **raw source** (module specifier là string literal nên bị mất khi đọc code đã strip); (iv) **mọi literal số bằng `GRID_W`/`GRID_H`** dùng làm kích thước/ranh giới bảng đều là lỗi — bắt được `BOARD_SIZE = 20`, `W = 20`, `x >= 20` kể cả khi file **không** dùng `GRID_*` (luật (iii) một mình không đủ). **Hành vi bắt buộc:** `BOARD_SIZE = 20` ⇒ FAIL, `W = 20` ⇒ FAIL, `x >= 20` ⇒ FAIL, comment `// can bo qua sau 12 tick` ⇒ PASS. Thiên về **bỏ sót** (cho phép bỏ sót case mơ hồ như timeout/threshold) hơn là **đỏ sai** — đỏ sai sẽ làm hỏng CI. Quét **cả** `src/core/planner/` **và** `src/core/agent/`); `npm test` xanh; `purity.test.ts` mở rộng phủ `core/planner` |
| **T5** | Agent loop + chế độ + UI panel | `src/core/agent/**`, `src/platform/{jevClient,seed}.ts`, `src/platform/urlParams.ts`, `src/ui/{hud,agentPanel}.ts`, `src/testBridge.ts`, `index.html` | `?mode=planner` chơi tự động tới khi lấp đầy bàn (397) trong browser; **prefetch 1 quyết định + nhịp tick không bị mạng chặn**; **lỗi mạng ⇒ fallback planner, game không đứng**; agent **không** gửi nước đi khi FIFO đầy (test bắt buộc); `window.__SNAKE_AGENT__` deep-frozen; **panel quyết định** hiển thị source/reason/latency/token; `__SNAKE_STATE__` **không đổi hành vi** |
| **T6** | Proxy Jev + config + dev plugin | `server/**`, `tsconfig.server.json`, `tests/integration/jevProxy.test.ts` | Proxy bind `127.0.0.1`; key chỉ đọc từ env, **không** log, **không** trả về client; đủ mã lỗi 400/413/415/422/**429**/502/503/504 có test; **budget `maxCalls`** vượt ⇒ 429 + agent fallback; test dùng **stub server**, không gọi network thật; đọc key từ `.env` theo `server/config.ts` (`.env`/`.env.example` do **Guard-Bot** sở hữu, xem §13); **dev chạy qua Vite plugin** (không CORS) |
| **T7** | Benchmark + replay (bằng Vitest) | `src/core/agent/{bench,replay}.ts`, `tests/bench/*.test.ts` | `tests/bench` assert **100/100 ván đạt 397** và `apiCalls = 0`; **assert một lần sau vòng lặp** (không `expect()` trong vòng lặp nóng — xem ngân sách CI ở §3.10); replay JSON phát lại khớp `final` từng trường; **không thêm dependency** (không `tsx`, không `--experimental-strip-types`) |
| **T8** | Tích hợp + tài liệu + CI | `src/main.ts`, `README.md`, `.github/workflows/ci.yml` | `?mode=jev` chạy được với proxy + key thật (kiểm thử tay, có log); `?jev=force` chạy được và hiển thị đúng số lần gọi; README cập nhật đầy đủ contract Phase 2 (testid, `__SNAKE_AGENT__`, URL params, mã lỗi, cách chạy server/budget); CI xanh: typecheck app + server, test, build app + server, quét secret, no-network; PR mở về `main` |

**Thứ tự:** T4 → T5 → T6 → T7 → T8 (T6 cung cấp proxy cho T5/T8; giữ tuần tự để tránh sửa chéo).

---

## 6. Chiến lược test

### 6.1 Unit (Vitest, `environment: node`) — bắt buộc xanh trong CI

| File | Case bắt buộc |
|---|---|
| `planner.cycle.test.ts` | `buildCycle(20,20)` có **400 ô, không trùng, khép kín** (ô cuối kề ô đầu); `isCycleAligned(createGame()) === true`; `certifiedCycleMove(createGame()) === 'right'`; sau N tick bám chu trình vẫn align |
| `planner.legal.test.ts` | vào tường → bỏ; vào thân → bỏ; vào **ô đuôi sẽ rút** → cho phép; đảo 180° → bỏ; ăn mồi thì thân không rút ⇒ ô đuôi là thân ⇒ bỏ |
| `planner.heuristic.test.ts` | `tailOk` false ⇒ không được chọn khi có lựa chọn an toàn; `space` lớn hơn được ưu tiên; `dist` chỉ là tiêu chí cuối |
| `planner.certify.test.ts` | đủ 7 nhánh `reason`; `action` luôn ∈ `legal`; Jev đề xuất ngoài `legal` ⇒ `illegal` + fallback planner; rắn align + Jev đề xuất lệch ⇒ `breaks-cycle` + `action = certified` |
| `agent.loop.test.ts` | agent không gửi nước đi khi `queued.length === 2`; không đảo 180° (rắn sống); **mỗi tick vẫn đúng 1 `step()` dù mạng chậm**; **lỗi `moveProvider` ⇒ fallback planner, game không đứng**; dừng khi `gameover`; **không** tự restart |
| `bench.planner.test.ts` | 100 ván `planner` ⇒ **đều 397 điểm**, `deathReason = 'filled'`, `apiCalls = 0` |
| `purity.test.ts` | mọi file `src/core/**` (kể cả `planner/`, `agent/`) không chứa `window/document/localStorage/fetch/setTimeout/requestAnimationFrame` và không import từ `ui/`/`platform/` |
| `replay.test.ts` | replay cùng seed cho `final` giống hệt |

> **Tiêu chuẩn chất lượng test — không được "vacuous" (test rỗng):** mỗi test phải **bắt được lỗi thật**. Bắt buộc làm ít nhất **1 mutation check** trước khi merge: sửa hành vi đúng một chỗ (ví dụ bỏ 1 ô trong đường về của chu trình) và xác nhận test **đỏ** đúng chỗ; sau đó hoàn nguyên. Mẫu tham chiếu **đã chạy thật** (Guard-Bot kiểm chứng độc lập ngoài repo, commit `ec93c1b`):
> - (M1) bỏ ô `(0,1)` khỏi đường về của chu trình ⇒ **5 test FAIL** (N1, N2, N4 × 3 seed);
> - (M2) `certifiedCycleMove` trả sai hướng (`'left'`) ⇒ **4 test FAIL** (N3, N4 × 3 seed);
> - (M3) thêm file `src/core/planner/bad.ts` hardcode `12` và `141` ⇒ **N5 FAIL**.
> - (M4) thêm `src/core/agent/` hợp lệ (dùng `GRID_W`, import từ `../constants`) ⇒ **14/14 xanh**, **không đỏ sai** (luật "phải import constants" không bắt oan); hardcode `141` trong `agent/types.ts` ⇒ **N5 FAIL đúng file đó**.
> ⇒ Cả 4 mutation đều bị bắt ⇒ bộ test không rỗng. Khi implementer nộp PR, tôi sẽ yêu cầu ít nhất **1 mutation check** tương tự.
> **Phạm vi quét N5 theo thời điểm:** `src/core/planner/` có từ **T4**, `src/core/agent/` chỉ có từ **T5** ⇒ ở PR T4 phần quét `agent/` sẽ hiện **SKIPPED** (có chủ đích, không phải lỗi).
> Lưu ý kỹ thuật khi quét source trong test: **kiểm trên raw source**, không kiểm trên code đã strip — module specifier là string literal nên bị mất, dẫn tới đỏ sai.

### 6.2 Integration (`tests/integration/`)

- `jevProxy.test.ts`: dựng **stub server** cục bộ (Node `http`, port ngẫu nhiên), trỏ `JEV_BASE_URL` vào nó, rồi kiểm tra:
  - payload gửi lên Jev có đúng `model/state/questions.move.criteria` và `legal_actions` khớp `legalMoves`; **option là lowercase** khớp `Direction`;
  - response chuẩn hoá đúng (`action`, `accepted`, `reason`, `latencyMs`);
  - đủ mã lỗi: 400 (state sai) / 413 (>15 KB) / 415 (sai content-type) / 422 (không còn nước) / **429 (vượt budget)** / 502 (Jev lỗi, `choice` sai) / 503 (thiếu key) / 504 (timeout);
  - **key không xuất hiện** trong bất kỳ response/body lỗi nào.
- **Cấm network thật trong test:** `tests/integration/noNetwork.ts` chặn `globalThis.fetch` trừ khi URL là `127.0.0.1` ⇒ test vô tình gọi `api.typesafe.ai` sẽ **fail ngay** thay vì đốt tiền.

### 6.3 E2E — ĐÃ QUYẾT: không đưa vào CI Phase 2, để Phase 3 (owner 2026-11-28)

Playwright sẽ thêm dependency lớn ⇒ **không** đưa vào CI bắt buộc ở Phase 2. Owner đã chốt: **E2E Playwright không vào CI Phase 2, chuyển sang Phase 3**. Ở Phase 3 sẽ mở job `e2e` **không required**, chạy `?mode=planner` và assert `score > 0` + `status === 'gameover'`.

**Nghiệm thu browser thủ công (không phải CI job):** dùng Playwright MCP chạy `?mode=planner` và `?mode=jev&jev=force`, chụp ảnh + log kèm PR. Quy tắc:
- **Log đã redact**: không có `Authorization`, không có giá trị `TYPESAFE_API_KEY`, payload/response của Jev phải che phần nhạy cảm.
- **Ảnh và log lưu ngoài repo** (thư mục riêng của bot), PR chỉ dẫn link/tham chiếu ⇒ tránh commit file nhị phân và log nhạy cảm vào git.
- Kết quả nghiệm thu tay **không thay thế** CI: CI vẫn phải xanh bằng unit + bench + integration.

---

## 7. CI & review gate (phần Guard-Bot)

### 7.1 CI hiện tại

`verify`: setup Node 22 → `npm ci` → `npm run typecheck` → `npm test` → `npm run build`. Đủ cho Phase 1, **chưa đủ** cho Phase 2.

### 7.2 CI cần bổ sung (T8)

| Bước | Lệnh | Mục đích |
|---|---|---|
| Typecheck app | `npm run typecheck` | giữ nguyên |
| **Typecheck server** | `tsc -p tsconfig.server.json --noEmit` | server/scripts cũng phải strict |
| **Test** | `npm test` | unit + bench + integration (stub, không network) |
| **Build app** | `npm run build` | giữ nguyên |
| **Build server** | `npm run build:server` | server phải compile được trước khi merge |
| **Quét secret** | script `scripts/check-secrets.mjs` | fail nếu có `TYPESAFE_API_KEY=<giá trị khác rỗng>` trong file tracked; `.env` phải nằm trong `.gitignore` |
| **Guard network** | `tests/integration/noNetwork.ts` | chặn fetch ngoài `127.0.0.1` trong test |

Nguyên tắc: **CI không bao giờ có key.** Job `verify` không cần `TYPESAFE_API_KEY`; nếu thiếu key, `server` trả 503 và test phải assert đúng 503 (không được skip test).

> **Trạng thái hiện tại (đã kiểm tra 2026-11-28):** `.env` đã tồn tại (chỉ chứa `TYPESAFE_API_KEY`), **đã** nằm trong `.gitignore` (dòng 12), **chưa bao giờ** được commit, không có file `.env` nào trong lịch sử git ✔. Đề xuất `.gitignore` này được commit cùng PR (hiện đang là thay đổi chưa commit).

### 7.3 Checklist review PR Phase 2 (Guard-Bot)

`[BLOCKER]` — chặn merge, gắn label `needs-fix`:
1. **Rò rỉ secret**: key xuất hiện trong code, `.env` được commit, key trả về client, key ghi log, `.gitignore` mất dòng `.env`.
2. **Test gọi network thật** tới `api.typesafe.ai` hoặc bất kỳ host ngoài `127.0.0.1`.
3. **Thiếu test cho nhánh lỗi proxy** (thiếu 1 trong 400/413/415/422/429/502/503/504 ⇒ thiếu test tương ứng).
4. **Lọt DOM/IO vào `src/core`** (thêm `fetch`/`setTimeout`/`window` vào `core/planner` hoặc `core/agent`) — `purity.test.ts` phải bắt được.
5. **Agent bỏ qua FIFO buffer** (gửi nước đi khi hàng đợi đầy, hoặc đảo 180°) ⇒ rắn có thể tự cắn cổ.
6. **Mạng được phép chặn nhịp tick** (vòng lặp `await moveProvider()` rồi `sleep`) ⇒ `?jev=force` thành hàng chục phút/ván, game đứng khi mạng lỗi.
7. **Mặc định bật gọi API mỗi tick** (`?jev=force` là mặc định, hoặc `maxCalls` không giới hạn mặc định) ⇒ chi phí bất ngờ.
8. **Thay đổi hợp đồng `window.__SNAKE_STATE__`** mà không có lý do + cập nhật README ⇒ đừng vỡ contract đã merge.
9. **CI thiếu bước** (typecheck server / build server / quét secret / no-network) ⇒ chặn merge.
10. **`bench planner` không đạt 397/397** ⇒ planner sai, đừng merge.
11. Thêm dependency mà không cập nhật `package-lock.json`.

`[WARN]` — gắn label `needs-review`, cần chỉnh trước khi merge:
- Thiếu `?seed=` ⇒ không replay được.
- Thiếu replay JSON hoặc thiếu test replay.
- Thiếu prefetch/fallback planner khi lỗi mạng.
- Thiếu trần `maxCalls` hoặc thiếu bộ đếm hiển thị.
- Panel quyết định không hiển thị source/reason/latency/token.
- Hướng không thống nhất lowercase ở payload/panel (đặc biệt so sánh `choice` của Jev với `Direction`).
- README chưa cập nhật (testid mới, `__SNAKE_AGENT__`, URL params, mã lỗi, budget).

`[NIT]`: chữ trong log, comment thừa, tên biến.

### 7.4 Quy trình review

1. Tác giả mở PR kèm checklist DoD của task tương ứng (T4..T8).
2. Guard-Bot chạy `npm ci && npm run typecheck && npm test && npm run build` **trên branch** và đối chiếu checklist §7.3.
3. Kết quả: comment review + label `needs-review` → `needs-fix` (có BLOCKER) hoặc `needs-human` (cần owner quyết về key/chi phí).
4. **Không** tự merge. Owner merge sau khi CI xanh.

---

## 8. Rủi ro & xử lý

| # | Rủi ro | Mứt | Xử lý |
|---|---|---|---|
| 1 | **Rò rỉ API key** (đặt trong browser, commit `.env`, log) | Cao | Key chỉ ở `server/`; browser gọi proxy; `.env` ignore (đã kiểm tra ✔); CI quét secret; không log key; `[BLOCKER]` khi review |
| 2 | **Tốn tiền API** (gọi mỗi tick) | Cao | Mặc định `?jev=auto`; `force` phải gõ tay; **trần `maxCalls` (mặc định 500)** + 429 ⇒ fallback planner; bộ đếm hiển thị; bench offline là mặc định |
| 3 | **Latency cao** làm game giật/đứng | Cao | Prefetch 1 quyết định; nhịp tick tách khỏi mạng; **luôn có planner fallback**; timeout 12 s; hiển thị latency |
| 4 | **Jev trả `choice` sai/không hợp lệ** | Trung bình | Validate `choice ∈ legal` (lowercase) ⇒ `illegal` → veto → planner; response 502 cho client |
| 5 | **Rắn lệch chu trình** (người chơi đã bấm phím) | Trung bình | `isCycleAligned` phát hiện; fallback heuristic; UI báo "lệch chu trình — đảm bảo 397 không còn" |
| 6 | **Sửa vị trí khởi tạo ở Phase 1** làm mất đảm bảo 397 | Trung bình | Test neo `isCycleAligned(createGame()) === true` trong T4 (đỏ ngay nếu ai đó sửa) |
| 7 | **Agent bỏ rơi nước đi** vì FIFO buffer đầy | Trung bình | Agent chờ `queued.length === 0`; test bắt buộc trong `agent.loop.test.ts` |
| 8 | **Payload > 15 KB** khi rắn dài | Thấp | Rắn dài 397 → body ~400 ô × ~12 B ≈ 5 KB ✔; vẫn có giới hạn 15 KB + mã 413 |
| 9 | **Node version** (build server) lệch CI | Thấp | `engines` đã khai báo; CI pin Node 22; `tsconfig.server.json` riêng; **không** dùng cờ thử nghiệm của Node |
| 10 | **Bản quyền/lan truyền code từ bản base 12x12** | Trung bình | Phase 2 **tham khảo ý tưởng, viết lại bằng TS**; không copy file JS; ghi rõ trong báo cáo task |
| 11 | **Server bị lộ ra ngoài** | Thấp | Bind `127.0.0.1`; không có auth ⇒ tuyệt đối không deploy public; ghi cảnh báo trong README |
| 12 | **Ba bản plan song song** (plan chuẩn + 2 bản review) | Trung bình | `docs/plan/PLAN-phase2-jev.md` là **bản chuẩn duy nhất**; các bản khác chỉ là tham khảo; task T4..T8 lấy theo bản chuẩn |

---

## 9. Tiêu chí nghiệm thu Phase 2 (đo được)

| # | Tiêu chí | Cách kiểm |
|---|---|---|
| 1 | **Không bao giờ chết** do nước đi của model | Test: mọi nước Jev đều bị veto khi nguy hiểm ⇒ ván vẫn sống |
| 2 | `tests/bench` assert **100/100 ván đạt 397 điểm**, `apiCalls = 0` | `npm test` |
| 3 | `npm test` xanh, **không** gọi network ngoài `127.0.0.1` | CI + `noNetwork.ts` |
| 4 | `npm run build` + `npm run build:server` xanh | CI |
| 5 | API key **không** xuất hiện trong bất kỳ file tracked nào, không trả về client, không log | `check-secrets` + test 503 |
| 6 | `?mode=planner` trong browser tự chơi tới khi lấp đầy bàn | kiểm thử tay + `__SNAKE_AGENT__` |
| 7 | `?mode=jev&jev=force` với proxy + key thật: chạy được, đếm đúng số lần gọi, hiển thị source/reason/latency/token | kiểm thử tay |
| 8 | Lỗi mạng / vượt budget ⇒ game **không đứng**, fallback planner | test |
| 9 | Replay JSON phát lại cho kết quả giống hệt | `tests/bench/replay.test.ts` |
| 10 | `window.__SNAKE_STATE__` **không đổi hành vi** so với Phase 1 | diff + test |
| 11 | README mô tả đủ: chạy server, `.env`, URL params, testid, `__SNAKE_AGENT__`, mã lỗi, budget | review checklist |
| 12 | CI có đủ 6 bước §7.2 | review checklist |

---

## 10. Quyết định của owner — ĐÃ CHỐT (2026-11-28)

| # | Câu hỏi | Quyết định của owner | Ghi vào plan ở đâu |
|---|---|---|---|
| 0 | Duyệt kế hoạch + mở khóa task đầu tiên | ✅ **DUYỆT** — Dev-Bot bắt đầu **T4** ngay; T5..T8 mở khóa lần lượt sau khi task trước đạt DoD | §5 |
| 1 | E2E Playwright trong CI | ❌ **KHÔNG** đưa vào CI Phase 2 — **để Phase 3** | §6.3 |
| 2 | Trần `maxCalls` mặc định | ✅ giữ **500 lần gọi/ván** (`?maxCalls=0` = không giới hạn, chỉ dùng khi cố ý đo chi phí) | §3.6, §3.7 |
| 3 | Issue GitHub để gắn `Closes #<n>` | ✅ **CÓ** — mỗi task có 1 issue, PR gắn `Closes #<n>` tương ứng | bảng dưới |

**Mapping task ↔ issue (PR phải gắn `Closes #<n>` tương ứng):**

| Task | Issue | Nhánh PR (theo §5) | Trạng thái issue |
|---|---|---|---|
| **T4** Planner/Certifier thuần TS | **#4** | `feature/phase2-jev` | `ready-for-dev` + `in-progress` |
| **T5** Agent loop + chế độ auto + panel quyết định | **#5** | `feature/phase2-jev` | `ready-for-dev` |
| **T6** Proxy Jev + config + plugin Vite dev | **#6** | `feature/phase2-jev` | `ready-for-dev` |
| **T7** Benchmark + replay JSON bằng Vitest | **#7** | `feature/phase2-jev` | `ready-for-dev` |
| **T8** Tích hợp + README + CI gate | **#8** | `feature/phase2-jev` | `ready-for-dev` |

**Nhãn trạng thái (quy ước review):** issue/PR đang chờ Guard-Bot review ⇒ `needs-review`; có BLOCKER hoặc CI đỏ ⇒ `needs-fix`; quá 3 vòng hoặc cần owner quyết ⇒ `needs-human`.

---

## 11. Ghi chú cho người triển khai

- Đọc `docs/plan/PLAN-phase1-snake.md` §0 (ranh giới "sáng tạo mới") — Phase 1 cấm đọc `snake-master-base`; **Phase 2 được phép tham khảo ý tưởng** nhưng phải **viết lại bằng TypeScript cho lưới 20x20**, không copy file JS.
- Tuân thủ ranh giới lớp của Phase 1: `src/core/**` thuần TS, mọi I/O ở `src/platform/**` và `server/**`.
- Mỗi task T4..T8 là **một commit** trên `feature/phase2-jev`, kèm báo cáo ngắn: file đã tạo, test đã chạy, kết quả bench.
- PR chỉ mở khi task đó đạt DoD; Guard-Bot review trước khi owner merge.
- **Không** bật `?jev=force` mặc định ở bất kỳ đâu trong code.

---

## 12. Đối chiếu với các bản plan/review khác trong team

| File | Tác giả | Vai trò | Trạng thái |
|---|---|---|---|
| `docs/plan/PLAN-phase2-jev.md` (file này) | Guard-Bot | **BẢN CHUẨN** — task T4..T8, DoD, CI gate, checklist review | PR #3 (`docs/phase2-plan`) |
| `docs/plan/REVIEW-phase2-jev-lead.md` | Lead-Bot | Review độc lập + prototype kiểm chứng chu trình 200 ván; 4 đề xuất đã **hợp nhất** vào §0, §3.2, §3.5, §3.6, §3.10; đặc tả 5 assert "neo" N1..N5 | chưa commit (file local của bot) |
| ~~`docs/plan/PLAN-phase2-jev-autoplay.md`~~ | Dev-Bot | Bản plan song song (4 task, `src/auto/`, cờ `?auto=`) | **ĐÃ XOÁ** (2026-11-28) — **dùng bản chuẩn**, không tìm file này |

**Đã chốt — không còn hai bộ tên song song:**
- **Cấu trúc thư mục**: dùng bản chuẩn `src/core/planner/{cycle,legal,heuristic,certify}.ts` + `src/core/agent/{agent,types}.ts` (đúng quy ước lớp của Phase 1: **logic thuần TS nằm trong `core`**, I/O ở `platform`). Bản `src/auto/` cũ đã bỏ — nó sẽ phá ranh giới lớp mà `purity.test.ts` của Phase 1 đang bảo vệ.
- **Cờ URL**: dùng bản chuẩn `?mode=human|planner|jev` + `?jev=auto|force|safe` + `?maxCalls=` + `?seed=` + `?tickMs=`. Bộ cờ `?auto=off|master|jev|greedy` cũ **không** dùng.
- **Số task**: 5 task T4..T8 của bản chuẩn. Bản 4-task cũ **không** dùng.
- **Test "neo" N1..N5**: Dev-Bot gộp **N1..N4** vào `tests/unit/planner.cycle.test.ts` ngay trong T4 (N4: chạy ≥ 100 seed, 0 fetch, có `noNetwork` guard); **N5** quét cả `src/core/planner/` và `src/core/agent/` theo luật 3 điểm ở DoD T4 (141 độc lập trong executable code = lỗi; 12 chỉ flag ở ngữ cảnh board; file dùng `GRID_W`/`GRID_H`/`START_LENGTH` phải import từ `src/core/constants.ts`, kiểm trên **raw source**). Lead-Bot có thể viết thêm bản kiểm chứng **độc lập** tại `tests/unit/planner.cycle.anchor.test.ts` **sau khi T4 đã có `src/core/planner/`** (xem §13 quy tắc 3).

---

## 13. Phân công sở hữu file (chống trùng file)

| Người | Sở hữu file | Không được đụng |
|---|---|---|
| **Guard-Bot** | `docs/plan/PLAN-phase2-jev.md` (bản chuẩn), `.gitignore`, `.env.example`, `scripts/check-secrets.mjs`, `.github/workflows/ci.yml` (chỉ phần CI gate) | `src/**`, `tests/**` (trừ khi owner yêu cầu viết test guard) |
| **Lead-Bot** | `docs/plan/REVIEW-phase2-jev-lead.md` (review + đề xuất + 5 assert "neo" N1..N5 **dưới dạng đặc tả**), `docs/plan/REVIEW-*.md` | `src/**`, `tests/**`, `docs/plan/PLAN-phase2-jev.md`, `.env*` |
| **Dev-Bot** | Toàn bộ `src/**`, `tests/**`, `server/**`, `tsconfig.server.json`, `index.html`, `README.md` (phần Phase 2), `package.json` | `docs/plan/PLAN-phase2-jev.md`, `.gitignore`, `.env*` |

Quy tắc:
1. **Một file = một người sở hữu.** Muốn đổi file của người khác ⇒ **PR riêng** có ghi rõ lý do, hoặc hỏi owner.
2. **Không ghi đè file đã commit của người khác** (đã có tiền lệ: bản plan của Guard-Bot bị ghi đè nhầm rồi phải `git checkout` khôi phục). Nếu cần sửa ⇒ tạo file riêng hoặc PR riêng.
3. Test "neo" N1..N5 của Lead-Bot: **đặc tả bằng văn bản** trong file review (`docs/plan/REVIEW-phase2-jev-lead.md`); implementer (Dev-Bot) chuyển thành `tests/unit/planner.cycle.test.ts` — **đây là bản test chính, phải xanh và nằm trong `npm test`**. Lead-Bot có thể viết thêm bản kiểm chứng **độc lập** tại `tests/unit/planner.cycle.anchor.test.ts` **sau khi T4 đã có `src/core/planner/`** (không tạo file import module chưa tồn tại ⇒ CI đỏ, vi phạm luật "CI phải xanh"); file anchor **không thay thế** test của implementer, và PR phải xanh.
   - **Thời điểm copy (đã chốt): copy sau T5**, không phải sau T4 — vì `src/core/agent/` chỉ tồn tại từ T5, copy ở T4 thì N5 chỉ quét `planner/` ⇒ phạm vi kiểm thu không đầy đủ. Anchor **không phải điều kiện để merge T4** (T4 đã có bản test chính của implementer).
   - Nếu owner muốn copy **sớm hơn** (ở T4): phải ghi rõ trong comment PR là phần quét `agent/` **SKIPPED** (có chủ đích, không phải lỗi) — xem ghi chú phạm vi ở §6.1.
4. File `.env` (có key thật) **không bao giờ** commit; `.env.example` là bản mẫu không có giá trị.


