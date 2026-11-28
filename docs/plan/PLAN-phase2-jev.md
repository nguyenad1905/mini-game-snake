# PLAN — Phase 2: Ứng dụng Jev để tự động chơi Snake

- **Repo:** `D:\Code\Tutorial\mini-game-snake` (remote `github.com/nguyenad1905/mini-game-snake`, branch `main`, HEAD `615a3a5` — Phase 1 đã merge qua PR #1)
- **Bối cảnh:** Phase 1 đã dựng xong game Rắn 20x20 (TypeScript + Vite + Canvas + Vitest) và **chỉ** chuẩn bị *hợp đồng* cho harness auto-test: 6 `data-testid`, `window.__SNAKE_STATE__` (snapshot chỉ-đọc), `?tickMs`. Phase 1 **cố ý không** gọi model.
- **Mục tiêu Phase 2:** làm game **tự chơi được** — planner quyết định an toàn, **Jev (TypeSafe System One)** là bộ đề xuất nước đi, và toàn bộ ván điều khiển bằng code (không cần người bấm phím).
- **Tài liệu tham khảo (đọc để hiểu, KHÔNG copy code):** `E:\Games\snake-master-base` (bản JS vanilla 12x12 có sẵn tích hợp Jev API + replay + benchmark). Phase 1 đã bị cấm đọc/sao chép dự án này; **Phase 2 được phép tham khảo ý tưởng**, nhưng mọi dòng code trong repo này phải viết mới bằng TypeScript cho lưới 20x20. Không copy nguyên văn file JS (licence của base không rõ).
- **Tài liệu API chính thức:** https://docs.typesafe.ai/introduction/quickstart — endpoint `POST https://api.typesafe.ai/v1/systemone`, `Authorization: Bearer $TYPESAFE_API_KEY`, trả `answers.<id>.choice | confidence | probabilities` + `model` + `usage`.

---

## 0. Bối cảnh Jev (đọc trước khi code)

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
4. **Chế độ chơi** qua URL: `?mode=human|planner|jev`, `?seed=`, `?tickMs=`, `?jev=force`.
5. **UI quyết định** (panel "Jev đang nghĩ gì"): nguồn quyết định (`planner` / `jev` / `jev-veto` / `forced`), lý do veto, legal actions, metrics, latency, token.
6. **CLI benchmark + replay JSON**: chạy N ván offline (không gọi API) để kiểm chứng tính tất định, và phát lại ván đã lưu.
7. **Mở rộng hợp đồng test**: `window.__SNAKE_AGENT__` (giữ nguyên `__SNAKE_STATE__`), testid mới cho panel.
8. **CI mở rộng + review gate** (phần của Guard-Bot): typecheck server, test không được gọi network thật, quét rò rỉ secret, checklist review PR.

### 1.2 Out of scope (Phase 2)

- Deploy server ra Internet, auth/rate-limit cho proxy (proxy chỉ bind `127.0.0.1`).
- Multi-player, leaderboard, UI đồ họa nâng cao.
- Huấn luyện / fine-tune model.
- E2E browser bắt buộc trong CI (Phase 2 chỉ cần unit + integration; xem §7.3).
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
│  src/core/agent/  : vòng lặp async, quyết định, thống kê          │            │
│  src/core/planner/: cycle, legal, heuristic, certify (thuần TS)   │            │
│  src/testBridge.ts: window.__SNAKE_STATE__ (giữ nguyên)           │            │
│                   + window.__SNAKE_AGENT__ (mới)                  │            │
│  src/ui/hud.ts   : panel quyết định, chọn mode                   │            │
└─────────────────────────────────────────────────────────────────┼────────────┘
                                                                  │ POST /api/jev/move
                                                                  ▼
┌──────────────────────── server (Node, chỉ 127.0.0.1) ─────────────────────────┐
│  server/index.ts        : HTTP server + static dist/                          │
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

⇒ **Bắt buộc có test khẳng định điều này** (`tests/unit/planner.cycle.test.ts`): với `createGame()` mặc định, `cycleAligned(state) === true` và `certifiedMove(state) === 'right'`. Đây là test "neo" của cả Phase 2 — nếu ai đó sửa vị trí khởi tạo của Phase 1 thì test này đỏ và planner mất đảm bảo 397.

**Hàm cần có (thuần TS, không I/O):**

| Hàm | Chữ ký | Việc |
|---|---|---|
| `buildCycle(w, h)` | `(w: number, h: number) => Cell[]` | Dựng chu trình; throw nếu `w` hoặc `h` lẻ (chỉ hỗ trợ lưới vuông/chẵn — 20x20 thỏa) |
| `cycleIndexMap(cycle)` | `Map<string, number>` | key `x,y` → chỉ số trên chu trình |
| `isCycleAligned(state)` | `(state) => boolean` | Thân rắn có nằm **đúng thứ tự ngược** trên chu trình không (đầu tại `i`, thân tại `i-1, i-2, ...`) |
| `certifiedCycleMove(state)` | `(state) => Direction \| null` | Nước đi kế tiếp trên chu trình, `null` nếu không còn align |

### 3.2 Nước đi hợp lệ (`src/core/planner/legal.ts`)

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

> Kết quả bảo đảm: **dù Jev trả về bất cứ gì, ván không bao giờ chết do nước đi của model.** Đây là tiêu chí nghiệm thu số 1.

### 3.5 Agent loop (`src/core/agent/`)

Vấn đề: lệnh gọi Jev mất hàng trăm ms → hàng giây, không đồng bộ với tick 150 ms.

**Thiết kế: ở chế độ tự động, agent sở hữu vòng lặp; clock của Phase 1 không tự chạy.**

```
agentLoop(state, { moveProvider, tickMs, onDecision }):
  while (state.status !== 'gameover'):
     if (state.status === 'start') start(state)
     move = await moveProvider(state)      // planner hoặc Jev+certifier
     if (!move) break
     applyDirection(state, move)             // FIFO buffer của Phase 1
     await sleep(tickMs)
     step(state)                            // 1 tick
```

Quy tắc bắt buộc:
- `applyDirection` của Phase 1 **từ chối** hướng đối diện và từ chối khi hàng đợi đầy 2 phần tử. Agent phải **chờ hàng đợi rỗng** (`state.queued.length === 0`) trước khi yêu cầu nước đi mới — nếu không, nước đi của Jev có thể bị **bỏ rơi âm thầm** và rắn đi sai hướng (bug rất dễ mắc, phải có test).
- `step()` chỉ chạy khi `status === 'playing'` ✔ (đã có sẵn trong engine).
- Khi `status === 'gameover'` → agent dừng, ghi `finalState`.
- Agent **không** được tự restart nếu không có yêu cầu (tránh vòng lặp vô hạn khi model hỏng).

### 3.6 `moveProvider` — 3 chế độ

| Chế độ | Nguồn nước đi | Gọi API? | Kết quả kỳ vọng |
|---|---|---|---|
| `planner` | Chu trình (nếu align) → heuristic (nếu lệch) | ❌ | **397 điểm / 397 ván** (seed bất kỳ) |
| `jev` | Certifier: nếu còn certified → dùng certified (không gọi API); nếu lệch chu trình → gọi Jev, veto nếu nguy hiểm | ✅ (chỉ khi cần) | ≥ planner về điểm, 0 chết |
| `jev` + `?jev=force` | Luôn gọi Jev mỗi tick, certifier vẫn quyết định | ✅ mỗi tick | Dùng để **đo chi phí/latency** và demo panel quyết định |

Ghi chú chi phí: `?jev=force` gọi API mỗi tick ⇒ 1 ván 397 điểm ≈ vài trăm call ⇒ **chỉ chạy thủ công, không đưa vào CI**.

### 3.7 Proxy Jev (`server/`)

| Route | Method | Nội dung |
|---|---|---|
| `/api/status` | GET | `{ jevConfigured: boolean, model: string }` — không lộ key |
| `/api/jev/move` | POST | `{ state, explain? }` → decision |

**Payload gửi lên Jev** (bám sát `state`/`questions` của API chính thức):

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
    "legal_actions": ["UP", "DOWN", "LEFT", "RIGHT"],
    "instructions": "The snake has left its safe Hamiltonian cycle. Choose exactly one legal move that restores safety: keep the body able to reach its tail, keep free space connected, and do not seal off the food. The body includes the head at index zero. You cannot reverse into the body."
  },
  "questions": {
    "move": {
      "type": "choice",
      "instructions": "Choose exactly one safe legal action to maximize long-term survival and eventually fill the board.",
      "criteria": {
        "UP":    "Move snake head UP. Avoid collisions and future traps; prefer reachable food and preserve free space.",
        "DOWN":  "Move snake head DOWN. ...",
        "LEFT":  "Move snake head LEFT. ...",
        "RIGHT": "Move snake head RIGHT. ..."
      }
    }
  }
}
```

**Response trả về cho browser** (chuẩn hoá, không lộ chi tiết nội bộ):

```jsonc
{ "action": "UP", "source": "jev", "confidence": 0.82, "probabilities": {...},
  "accepted": true, "reason": "safe-heuristic", "certified": null,
  "legal": ["UP","DOWN"], "metrics": { "tailOk": true, "foodOk": true, "space": 180, "dist": 5 },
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
| 502 | Jev trả lỗi / timeout mạng / `choice` không hợp lệ |
| 504 | Jev timeout (mặc định 12 s) |
| 503 | server chưa có `TYPESAFE_API_KEY` |

**Không bao giờ** log `TYPESAFE_API_KEY`, không trả key trong body lỗi, không log toàn bộ payload ở mức `info` (payload chứa state game, không chứa bí mật — nhưng vẫn log ở mức `debug`).

### 3.8 Tham số URL & hợp đồng test mới

| Tham số | Giá trị | Mặc định | Ý nghĩa |
|---|---|---|---|
| `?mode=` | `human` \| `planner` \| `jev` | `human` | Chế độ chơi |
| `?seed=` | số nguyên | ngẫu nhiên | Seed cho `createRng(seed)` → ván **tất định**, cần cho replay/bench |
| `?tickMs=` | 20..5000 | 150 | Giữ nguyên Phase 1 |
| `?jev=` | `auto` \| `force` | `auto` | `force` = gọi Jev mỗi tick (demo/đo chi phí) |

**Test bridge:**
- `window.__SNAKE_STATE__` — **giữ nguyên 100%** (contract đã merge, không được phá).
- `window.__SNAKE_AGENT__` (mới) — snapshot chỉ-đọc, deep-clone + freeze:
  `{ mode, running, lastDecision: { action, proposed, accepted, reason, source, certified, legal, metrics, latencyMs, confidence, usage }, stats: { ticks, jevCalls, vetoes, totalLatencyMs } }`.

**Testid mới (UI panel):** `agent-mode`, `agent-decision`, `agent-reason`, `agent-latency`. Phải cập nhật README §4 (danh sách testid) — nếu không, contract và code lệch nhau → `[BLOCKER]` khi review.

### 3.9 Replay JSON

```jsonc
{ "version": 1, "seed": 42, "mode": "planner", "grid": { "w": 20, "h": 20 },
  "actions": [ { "tick": 0, "action": "right" }, ... ],
  "decisions": [ { "tick": 0, "source": "planner", "reason": "certified", "action": "right" } ],
  "final": { "score": 397, "tick": 3970, "status": "gameover", "deathReason": "filled" } }
```

- `scripts/replay.ts` đọc file → chạy lại core với cùng `seed` → **phải cho kết quả giống hệt** (`final` khớp từng trường). Khớp ⇒ chứng minh tính tất định của core.

### 3.10 CLI benchmark

```
npm run bench -- 100 planner      # offline, không gọi API
npm run bench -- 100 jev          # offline (planner làm certifier, Jev giả lập)
npm run bench -- 20 jev --api     # CẦN key, gọi API thật — chạy tay, không CI
npm run replay -- replays/xxx.json
```

Output: `games, wins, avgScore, maxScore, deaths{wall,self,filled}, avgTicks, jevCalls, avgLatencyMs`.
**Kỳ vọng bắt buộc của `planner`: 100/100 ván đạt 397 điểm** (bằng chứng chu trình đúng).

---

## 4. Cấu trúc thư mục dự kiến (Phase 2)

```
mini-game-snake/
├─ server/                      # MỚI — Node, chỉ bind 127.0.0.1
│  ├─ index.ts                  # HTTP server: static dist/ + /api/*
│  ├─ jevProxy.ts               # build payload, gọi Jev, map lỗi
│  ├─ stateValidator.ts         # validate state trước khi gọi API
│  └─ config.ts                 # .env loader (không phụ thuộc ngoài)
├─ scripts/
│  ├─ bench.ts                  # CLI benchmark N ván
│  └─ replay.ts                 # CLI phát lại replay JSON
├─ src/
│  ├─ core/
│  │  ├─ planner/               # MỚI (thuần TS)
│  │  │  ├─ cycle.ts            # buildCycle, index map, isCycleAligned, certifiedCycleMove
│  │  │  ├─ legal.ts            # legalMoves
│  │  │  ├─ heuristic.ts        # afterMove, moveMetrics, chooseHeuristicMove
│  │  │  └─ certify.ts          # certifyDecision(state, proposed) -> Decision
│  │  └─ agent/                 # MỚI (thuần TS)
│  │     ├─ agent.ts            # vòng lặp async, tôn trọng FIFO buffer
│  │     └─ types.ts            # MoveProvider, AgentStats, AgentDecision
│  ├─ platform/
│  │  ├─ jevClient.ts           # MỚI — fetch tới proxy (chỉ trong browser)
│  │  ├─ seed.ts                # MỚI — parseSeed + tạo rng tất định
│  │  └─ urlParams.ts           # MỞ RỘNG: mode, seed, jev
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
│  │  ├─ agent.loop.test.ts      # MỚI — FIFO buffer, gameover, không restart
│  │  ├─ bench.test.ts           # MỚI — 100 ván planner đều 397 điểm
│  │  └─ purity.test.ts          # MỞ RỘNG — quét core/planner, core/agent
│  └─ integration/
│     ├─ jevProxy.test.ts        # MỚI — stub server, đủ mã lỗi 400/413/415/422/502/503/504
│     └─ replay.test.ts          # MỚI — replay khớp final
├─ tsconfig.server.json         # MỚI — build riêng cho server/scripts
├─ .env.example                 # MỚI — TYPESAFE_API_KEY=, JEV_MODEL=, PORT=, JEV_BASE_URL=
└─ docs/plan/PLAN-phase2-jev.md # file này
```

**Ràng buộc dependency:** giữ **zero runtime dependency** mới. Dùng `fetch` native (Node 22+/browser) thay vì `@typesafe-ai/sdk` để không thêm gói; SDK chỉ xem là phương án dự phòng nếu owner muốn (thì phải commit lockfile).

---

## 5. Chia task — 5 task TUẦN TỰ (không chạy song song)

Nhánh: `feature/phase2-jev` (từ `main`). Mỗi task = 1 commit + 1 PR nhỏ hoặc 1 commit trên cùng nhánh, review bởi Guard-Bot trước khi qua.

| # | Task | File sở hữu | Definition of Done |
|---|---|---|---|
| **T4** | Planner/Certifier thuần TS | `src/core/planner/**`, `tests/unit/planner.*.test.ts` | `buildCycle(20,20)` gồm đúng 400 ô khép kín; **`createGame()` mặc định phải `isCycleAligned === true`**; `certifiedCycleMove` trả `'right'`; `legalMoves` khớp luật engine (kể cả ô đuôi sẽ rút); heuristic xếp hạng đúng 4 tiêu chí; `npm test` xanh; `purity.test.ts` mở rộng phủ `core/planner` |
| **T5** | Agent loop + chế độ + UI panel | `src/core/agent/**`, `src/platform/{jevClient,seed}.ts`, `src/platform/urlParams.ts`, `src/ui/{hud,agentPanel}.ts`, `src/testBridge.ts`, `index.html` | `?mode=planner` chơi tự động tới khi lấp đầy bàn (397) trong browser; agent **không** gửi nước đi khi FIFO đầy (test bắt buộc); `window.__SNAKE_AGENT__` deep-frozen; panel hiển thị source/reason/latency; `__SNAKE_STATE__` **không đổi hành vi** |
| **T6** | Proxy Jev + config | `server/**`, `tsconfig.server.json`, `.env.example`, `.gitignore`, `tests/integration/jevProxy.test.ts` | Proxy bind `127.0.0.1`; key chỉ đọc từ env, **không** log, **không** trả về client; đủ mã lỗi 400/413/415/422/502/503/504 có test; test dùng **stub server**, không gọi network thật; `.env` được ignore |
| **T7** | CLI bench + replay | `scripts/bench.ts`, `scripts/replay.ts`, `tests/unit/bench.test.ts`, `tests/integration/replay.test.ts` | `bench 100 planner` → **100/100 ván đạt 397**; `bench --api` chỉ chạy khi có key; replay JSON phát lại khớp `final` byte-for-byte; script chạy được bằng `npm run` (không cần cài tool ngoài) |
| **T8** | Tích hợp + tài liệu + CI | `src/main.ts`, `README.md`, `.github/workflows/ci.yml`, `docs/plan/PLAN-phase2-jev.md` | `?mode=jev` chạy được với proxy + key thật (kiểm thử tay, có log); README cập nhật đầy đủ contract Phase 2 (testid, `__SNAKE_AGENT__`, URL params, mã lỗi, cách chạy server); CI xanh: typecheck app + server, test, build app + server, quét secret; PR mở về `main` |

**Thứ tự:** T4 → T5 → T6 → T7 → T8. T6 (proxy) không phụ thuộc T5 nhưng **T5 cần T6** để chạy mode `jev` thật ⇒ giữ thứ tự tuần tự để tránh phải sửa chéo.

---

## 6. Chiến lược test

### 6.1 Unit (Vitest, `environment: node`) — bắt buộc xanh trong CI

| File | Case bắt buộc |
|---|---|
| `planner.cycle.test.ts` | `buildCycle(20,20)` có **400 ô, không trùng, khép kín** (ô cuối kề ô đầu); `isCycleAligned(createGame()) === true`; `certifiedCycleMove(createGame()) === 'right'`; sau N tick bám chu trình vẫn align |
| `planner.legal.test.ts` | vào tường → bỏ; vào thân → bỏ; vào **ô đuôi sẽ rút** → cho phép; đảo 180° → bỏ; ăn mồi thì thân không rút ⇒ ô đuôi là thân ⇒ bỏ |
| `planner.heuristic.test.ts` | `tailOk` false ⇒ không được chọn khi có lựa chọn an toàn; `space` lớn hơn được ưu tiên; `dist` chỉ là tiêu chí cuối |
| `planner.certify.test.ts` | 6/7 nhánh `reason`; `action` luôn ∈ `legal`; Jev đề xuất ngoài `legal` ⇒ `illegal` + fallback planner; rắn align + Jev đề xuất lệch ⇒ `breaks-cycle` + `action = certified` |
| `agent.loop.test.ts` | agent không gửi nước đi khi `queued.length === 2`; không đảo 180° (rắn sống); dừng khi `gameover`; **không** tự restart; mỗi tick chỉ 1 `step()` |
| `bench.test.ts` | 100 ván `planner` ⇒ **đều 397 điểm**, `deathReason = 'filled'` |
| `purity.test.ts` | mọi file `src/core/**` (kể cả `planner/`, `agent/`) không chứa `window/document/localStorage/fetch/setTimeout/requestAnimationFrame` và không import từ `ui/`/`platform/` |
| `replay.test.ts` | replay cùng seed cho `final` giống hệt |

### 6.2 Integration (`tests/integration/`)

- `jevProxy.test.ts`: dựng **stub server** cục bộ (Node `http`, port ngẫu nhiên), trỏ `JEV_BASE_URL` vào nó, rồi kiểm tra:
  - payload gửi lên Jev có đúng `model/state/questions.move.criteria` và `legal_actions` khớp `legalMoves`;
  - response chuẩn hoá đúng (`action`, `accepted`, `reason`, `latencyMs`);
  - đủ mã lỗi: 400 (state sai) / 413 (>15 KB) / 415 (sai content-type) / 422 (không còn nước) / 502 (Jev lỗi, `choice` sai) / 503 (thiếu key) / 504 (timeout);
  - **key không xuất hiện** trong bất kỳ response/body lỗi nào.
- **Cấm network thật trong test:** thêm `tests/setup/noNetwork.ts` chặn `globalThis.fetch` trừ khi URL là `127.0.0.1` ⇒ test vô tình gọi `api.typesafe.ai` sẽ **fail ngay** thay vì đốt tiền.

### 6.3 E2E (không bắt buộc trong CI ở Phase 2)

Playwright sẽ thêm dependency lớn ⇒ **không** đưa vào CI bắt buộc. Nếu owner muốn, mở job `e2e` **không required**, chạy `?mode=planner` và assert `score > 0` và `status === 'gameover'`. Đề xuất: để Phase 3.

---

## 7. CI & review gate (phần Guard-Bot)

### 7.1 CI hiện tại

`verify`: setup Node 22 → `npm ci` → `npm run typecheck` → `npm test` → `npm run build`. Đủ cho Phase 1, **chưa đủ** cho Phase 2.

### 7.2 CI cần bổ sung (T8)

| Bước | Lệnh | Mục đích |
|---|---|---|
| Typecheck app | `npm run typecheck` | giữ nguyên |
| **Typecheck server** | `tsc -p tsconfig.server.json --noEmit` | server/scripts cũng phải strict |
| **Test** | `npm test` | unit + integration (stub, không network) |
| **Build app** | `npm run build` | giữ nguyên |
| **Build server** | `npm run build:server` | server phải compile được trước khi merge |
| **Quét secret** | script `scripts/check-secrets.mjs` | fail nếu có `TYPESAFE_API_KEY=<giá trị khác rỗng>` trong file tracked; `.env` phải nằm trong `.gitignore` |
| **Guard network** | `tests/setup/noNetwork.ts` | chặn fetch ngoài `127.0.0.1` trong test |

Nguyên tắc: **CI không bao giờ có key.** Job `verify` không cần `TYPESAFE_API_KEY`; nếu thiếu key, `server` trả 503 và test phải assert đúng 503 (không được skip test).

### 7.3 Checklist review PR Phase 2 (Guard-Bot)

`[BLOCKER]` — chặn merge, gắn label `needs-fix`:
1. **Rò rỉ secret**: key xuất hiện trong code, `.env` được commit, key trả về client, key ghi log.
2. **Test gọi network thật** tới `api.typesafe.ai` hoặc bất kỳ host ngoài `127.0.0.1`.
3. **Thiếu test cho nhánh lỗi proxy** (thiếu 1 trong 400/413/415/422/502/503/504 ⇒ thiếu test tương ứng).
4. **Lọt DOM/IO vào `src/core`** (thêm `fetch`/`setTimeout`/`window` vào `core/planner` hoặc `core/agent`) — `purity.test.ts` phải bắt được.
5. **Agent bỏ qua FIFO buffer** (gửi nước đi khi hàng đợi đầy, hoặc đảo 180°) ⇒ rắn có thể tự cắn cổ.
6. **Thay đổi hợp đồng `window.__SNAKE_STATE__`** mà không có lý do + cập nhật README ⇒ đừng vỡ contract đã merge.
7. **CI thiếu bước** (typecheck server / build server / quét secret) ⇒ chặn merge.
8. **`bench planner` không đạt 397/397** ⇒ planner sai, đừng merge.
9. Thêm dependency mà không cập nhật `package-lock.json`.

`[WARN]` — gắn label `needs-review`, cần chỉnh trước khi merge:
- Thiếu `?seed=` ⇒ không replay được.
- Thiếu replay JSON hoặc thiếu test replay.
- Panel quyết định không hiển thị source/reason/latency.
- README chưa cập nhật (testid mới, `__SNAKE_AGENT__`, URL params, mã lỗi).
- `source` không phân biệt được `planner` / `jev` / `jev-veto` / `forced`.

`[NIT]`: chữ trong log, comment thừa, tên biến.

### 7.4 Quy trình review

1. Tác giả mở PR kèm checklist DoD của task tương ứng (T4..T8).
2. Guard-Bot chạy `npm ci && npm run typecheck && npm test && npm run build` **trên branch** và đối chiếu checklist §7.3.
3. Kết quả: comment review + label `needs-review` → `needs-fix` (có BLOCKER) hoặc `needs-human` (cần owner quyết về key/chi phí).
4. **Không** tự merge. Owner merge sau khi CI xanh.

---

## 8. Rủi ro & xử lý

| # | Rủi ro | Mức | Xử lý |
|---|---|---|---|
| 1 | **Rò rỉ API key** (đặt trong browser, commit `.env`, log) | Cao | Key chỉ ở `server/`; browser gọi proxy; `.env` ignore; CI quét secret; không log key; `[BLOCKER]` khi review |
| 2 | **Tốn tiền API** (gọi mỗi tick) | Cao | Mặc định chỉ gọi khi planner không có nước certified; `?jev=force` chỉ dùng tay; `bench` offline là mặc định |
| 3 | **Latency cao** làm game giật | Trung bình | Ở chế độ auto, agent giữ nhịp bằng `tickMs` **sau** khi có nước đi; hiển thị latency; timeout 12 s |
| 4 | **Jev trả `choice` sai/không hợp lệ** | Trung bình | Validate `choice ∈ legal` ⇒ `illegal` → veto → planner; response 502 cho client |
| 5 | **Rắn lệch chu trình** (người chơi đã bấm phím) | Trung bình | `isCycleAligned` phát hiện; fallback heuristic; UI báo "lệch chu trình — đảm bảo 397 không còn" |
| 6 | **Sửa vị trí khởi tạo ở Phase 1** làm mất đảm bảo 397 | Trung bình | Test neo `isCycleAligned(createGame()) === true` trong T4 (đỏ ngay nếu ai đó sửa) |
| 7 | **Agent bỏ rơi nước đi** vì FIFO buffer đầy | Trung bình | Agent chờ `queued.length === 0`; test bắt buộc trong `agent.loop.test.ts` |
| 8 | **Payload > 15 KB** khi rắn dài | Thấp | Rắn dài 397 → body ~400 ô × ~12 B ≈ 5 KB ✔; vẫn có giới hạn 15 KB + mã 413 |
| 9 | **Node version** (server build) lệch CI | Thấp | `engines` đã khai báo; CI pin Node 22; `tsconfig.server.json` riêng |
| 10 | **Bản quyền/lan truyền code từ bản base 12x12** | Trung bình | Phase 2 **tham khảo ý tưởng, viết lại bằng TS**; không copy file JS; ghi rõ trong báo cáo task |
| 11 | **Server bị lộ ra ngoài** | Thấp | Bind `127.0.0.1`; không có auth ⇒ tuyệt đối không deploy public; ghi cảnh báo trong README |

---

## 9. Tiêu chí nghiệm thu Phase 2 (đo được)

| # | Tiêu chí | Cách kiểm |
|---|---|---|
| 1 | **Không bao giờ chết** do nước đi của model | Test: mọi nước Jev đều bị veto khi nguy hiểm ⇒ ván vẫn sống |
| 2 | `npm run bench -- 100 planner` → **100/100 ván đạt 397 điểm** | CLI |
| 3 | `npm test` xanh, **không** gọi network ngoài `127.0.0.1` | CI + `noNetwork.ts` |
| 4 | `npm run build` + `npm run build:server` xanh | CI |
| 5 | API key **không** xuất hiện trong bất kỳ file tracked nào, không trả về client, không log | `check-secrets` + test 503 |
| 6 | `?mode=planner` trong browser tự chơi tới khi lấp đầy bàn | kiểm thử tay + `__SNAKE_AGENT__` |
| 7 | `?mode=jev` với proxy + key thật: chạy được, log đầy đủ source/reason/latency/token | kiểm thử tay |
| 8 | Replay JSON phát lại cho kết quả giống hệt | `npm run replay` |
| 9 | `window.__SNAKE_STATE__` **không đổi hành vi** so với Phase 1 | diff + test |
| 10 | README mô tả đủ: chạy server, `.env`, URL params, testid, `__SNAKE_AGENT__`, mã lỗi | review checklist |
| 11 | CI có đủ 6 bước §7.2 | review checklist |

---

## 10. Câu hỏi cần owner quyết

1. **Chi phí API**: cho phép `?jev=force` (gọi mỗi tick) trong môi trường demo không? Hạn mức call/ngày?
2. **Dependency**: giữ zero-dependency (gọi API bằng `fetch` thuần) hay dùng `@typesafe-ai/sdk` chính thức? (Khuyến nghị: giữ zero-dependency.)
3. **Server**: chạy bằng `npm run jev:server` (Node build riêng) hay gắn vào Vite dev server (plugin)? (Khuyến nghị: cả hai — plugin cho dev, script Node cho preview/prod.)
4. **UI**: có hiển thị panel "Jev đang nghĩ gì" (source, reason, veto, latency, token) không? (Khuyến nghị: có — giá trị giảng dạy lớn.)
5. **Chế độ `human`**: giữ nguyên mặc định, hay cho phép `?mode=human` là default khi có proxy? (Khuyến nghị: giữ `human` mặc định.)
6. **E2E**: có chấp nhận job Playwright không bắt buộc trong CI, hay để Phase 3?
7. **Ngôn ngữ tài liệu**: giữ tiếng Việt cho plan/README như Phase 1?

---

## 11. Ghi chú cho người triển khai

- Đọc `docs/plan/PLAN-phase1-snake.md` §0 (ranh giới "sáng tạo mới") — Phase 1 cấm đọc `snake-master-base`; **Phase 2 được phép tham khảo ý tưởng** nhưng phải **viết lại bằng TypeScript cho lưới 20x20**, không copy file JS.
- Tuân thủ ranh giới lớp của Phase 1: `src/core/**` thuần TS, mọi I/O ở `src/platform/**` và `server/**`.
- Mỗi task T4..T8 là **một commit** trên `feature/phase2-jev`, kèm báo cáo ngắn: file đã tạo, test đã chạy, kết quả `bench`.
- PR chỉ mở khi task đó đạt DoD; Guard-Bot review trước khi owner merge.
