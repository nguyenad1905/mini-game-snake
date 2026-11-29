# Mini Game Snake — Phase 1

Game **Rắn Săn Mồi (Snake)** chạy trên web: lưới **20x20**, viết bằng **TypeScript + Vite**, vẽ bằng **HTML5 Canvas**.

Phase 1 là một bản build **sáng tạo mới 100%**: toàn bộ mã nguồn được viết mới cho repo này, không sao chép, không port từ bất kỳ dự án Snake nào trước đây. Lớp logic (`src/core`) là **thuần TypeScript, không phụ thuộc DOM**, nên toàn bộ unit test chạy được trong môi trường Node mà không cần trình duyệt.

> Tài liệu này là **hợp đồng (contract)** cho harness auto-test của Phase 2: mọi testid, tên field, giá trị mặc định và port đều được mô tả chính xác theo code hiện tại.

---

## 1. Yêu cầu môi trường

| Thành phần | Yêu cầu |
|---|---|
| Node.js | `^20.19.0 \|\| >=22.12.0` (theo `engines` của Vite 8) |
| Node.js (cho Vitest 5) | `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` — nên dùng **Node >= 22.12** |
| npm | Đi kèm Node (>= 10) |

Không cần trình duyệt, không cần jsdom/happy-dom cho phần test.

## 2. Cài đặt & chạy

```bash
# cài dependency
npm install

# dev server (Vite), mặc định http://localhost:5173
npm run dev

# build production -> dist/
npm run build

# serve lại bản build trong dist/ (mặc định http://localhost:4173)
npm run preview

# unit test (Vitest, environment: node)
npm test

# unit test ở chế độ watch
npm run test:watch

# kiểm tra type (không emit)
npm run typecheck
```

`npm run build` chạy `tsc --noEmit && vite build`, nên lệnh này đã bao gồm cả bước typecheck.

## 3. Điều khiển

| Phím | Hành vi |
|---|---|
| `ArrowUp` / `ArrowDown` / `ArrowLeft` / `ArrowRight` | Đổi hướng rắn (được đệm, áp dụng ở tick kế tiếp) |
| `W` / `A` / `S` / `D` | Tương đương Arrow keys (chấp nhận cả chữ thường và hoa) |
| `Space` | Toggle pause/resume; nếu ván đang ở trạng thái `start` thì phím này bắt đầu ván |
| `R` | Restart nhanh (reset rắn, điểm, tick; giữ high score) |

Phím mũi tên và `WASD` chỉ được ghi nhận khi ván đang `playing`; khi đang nhập vào ô text (`INPUT`, `TEXTAREA`, `SELECT`, `contenteditable`) các phím tắt bị bỏ qua.

## 4. Test hook trong DOM — `data-testid`

Có đúng **6 testid** cho HUD, dùng để harness điều khiển và quan sát ván:

| testid | Ý nghĩa |
|---|---|
| `start-btn` | Nút bắt đầu ván (hiện khi status = start) |
| `pause-btn` | Nút pause/resume (hiện khi playing và paused; nhãn Pause/Resume) |
| `restart-btn` | Nút restart (luôn hiện) |
| `score` | Điểm hiện tại |
| `high-score` | Điểm cao nhất |
| `game-status` | Trạng thái: `START`/`PLAYING`/`PAUSED`/`GAME OVER` (+ thuộc tính `data-status` viết thường) |

Ghi rõ:

- `data-status` trên `game-status` mang giá trị **`start` | `playing` | `paused` | `gameover`** (viết thường, không dấu, không khoảng trắng) — dùng thuộc tính này để assert, không phụ thuộc text hiển thị.
- `start-btn` chỉ hiện khi `status === 'start'`.
- `pause-btn` hiện ở **cả** `playing` **và** `paused`; nhãn đổi `Pause` ↔ `Resume` theo trạng thái.
- `restart-btn` luôn hiện.
- `score` và `high-score` chứa số nguyên ở dạng text.
- Ngoài 6 testid trên, thẻ `<canvas>` còn mang `data-testid="board"` (dùng để tìm canvas trong `src/main.ts`; không phải testid HUD).

Phase 2 bổ sung **5 testid** cho panel quyết định và **1 nút toggle mode** (vẫn giữ nguyên 7 testid ở trên):

| testid | Ý nghĩa |
|---|---|
| `agent-mode` | Chế độ hiện tại: `human` / `jev` |
| `agent-decision` | Hướng sẽ thực thi (`up`/`down`/`left`/`right`) hoặc `-` |
| `agent-reason` | Nguồn + lý do, ví dụ `jev / direct (accepted)` |
| `agent-latency` | Độ trễ quyết định gần nhất, đơn vị ms |
| `agent-detail` | Đề xuất, token, số lần gọi/trần, số lỗi |
| `mode-toggle-btn` | Nút đổi `human` ↔ `jev`; text `Mode: Human`/`Mode: Jev`, kèm `aria-pressed` và `data-mode` |
| `agent-sent` | Snapshot đã gửi cho proxy: `Sent (tick=…): head=(x,y) dir=… food=(x,y) len=… legal=[…]`, hoặc `Sent: -` |

Panel luôn hiện trong DOM; ở chế độ `human` các giá trị là `-` / `0 ms`.

## 5. Test hook trong JS — `window.__SNAKE_STATE__`

`window.__SNAKE_STATE__` là một **getter chỉ-đọc**. Mỗi lần đọc, getter trả về một **snapshot deep-clone + đóng băng (deep-frozen)** của state hiện tại:

- `snake` được clone thành mảng mới, mỗi ô thành object mới `{x, y}` rồi `Object.freeze`.
- `food` được clone + freeze, hoặc `null`.
- `grid` là object mới `{w, h}` được freeze.
- Object ngoài cùng cũng được `Object.freeze`.

⇒ Harness **không thể mutate state sống**; mọi lần đọc đều là ảnh chụp độc lập, không chia sẻ tham chiếu với state đang chạy.

| Field | Kiểu | Ý nghĩa |
|---|---|---|
| `status` | `'start' \| 'playing' \| 'paused' \| 'gameover'` | Trạng thái ván |
| `score` | `number` | Điểm hiện tại |
| `highScore` | `number` | Điểm cao nhất đã lưu |
| `direction` | `'up' \| 'down' \| 'left' \| 'right'` | Hướng đang đi (đã áp dụng) |
| `tick` | `number` | Số tick đã chạy |
| `deathReason` | `'wall' \| 'self' \| 'filled' \| null` | Nguyên nhân kết thúc ván |
| `grid` | `{ readonly w: number; readonly h: number }` | Kích thước lưới, luôn là `{w: 20, h: 20}` |
| `snake` | `readonly Readonly<{x: number, y: number}>[]` | Các ô thân rắn, **`[0]` là đầu**, phần tử cuối là đuôi |
| `food` | `Readonly<{x: number, y: number}> \| null` | Vị trí mồi, `null` khi bảng đã kín |

Lưu ý: `random` (nguồn ngẫu nhiên) và `storage` (bộ nhớ) là chi tiết nội bộ, **không** được lộ ra snapshot.

## 6. Tham số URL `?tickMs=<number>`

| Trường hợp | Kết quả |
|---|---|
| Không có `?tickMs` | `150` ms (mặc định) |
| `?tickMs=50` | `50` ms — chạy nhanh khi test |
| `?tickMs=500` | `500` ms — quan sát chậm |
| `?tickMs=abc`, `?tickMs=0`, `?tickMs=-1`, rỗng | `150` ms (giá trị không hợp lệ → mặc định) |
| `?tickMs=10` | `20` ms (clamp cận dưới) |
| `?tickMs=99999` | `5000` ms (clamp cận trên) |

Tóm lại: giá trị hợp lệ được **clamp vào khoảng `[20, 5000]` ms**; thiếu hoặc sai thì dùng `150` ms.

```bash
# ví dụ chạy nhanh để test
http://localhost:5173/?tickMs=50
```

Vòng lặp dùng `setTimeout` theo đúng `tickMs`, nên nhịp chơi không phụ thuộc frame rate của trình duyệt.

## 7. Luật chơi

- Rắn khởi tạo dài **3** ô ở giữa bảng, hướng `right`.
- Ăn mồi: **+1 điểm**, thân rắn **dài thêm 1** (không bỏ ô đuôi trong tick ăn mồi), mồi mới được spawn ở một ô trống.
- Thua khi **đâm tường** (`deathReason = 'wall'`) hoặc **tự cắn thân** (`deathReason = 'self'`); nếu bảng kín thì `deathReason = 'filled'` và `food = null`.
- Điểm cao nhất lưu trong **`localStorage`**, key đúng là **`snake.highScore`**. Chỉ ghi khi điểm mới lớn hơn giá trị đã lưu. Khi `localStorage` bị chặn (mở bằng `file://`, private mode, sandbox), game tự fallback sang bộ nhớ in-memory và không crash.
- Máy trạng thái: **Start → Playing ⇄ Pause**, và **Game Over** khi chết. `restart-btn` / phím `R` bắt đầu ván mới và **vào thẳng `playing`** (điểm = 0, tick = 0) và giữ nguyên high score.

## 8. Cấu trúc thư mục

```text
mini-game-snake/
├─ index.html            # markup HUD + nút + <canvas data-testid="board">
├─ src/
│  ├─ core/              # logic thuần TS, KHÔNG DOM (được test trong Node)
│  │  ├─ types.ts        # Cell, Direction, GameStatus, GameState, StorageLike
│  │  ├─ constants.ts    # GRID_W/H = 20, tick ms, HIGH_SCORE_KEY
│  │  ├─ random.ts       # createRng(seed) — mulberry32, deterministic
│  │  ├─ food.ts         # getFreeCells / spawnFood
│  │  ├─ engine.ts       # createGame / step / start / pause / resume / restart
│  │  ├─ input.ts        # input buffer FIFO tối đa 2
│  │  └─ score.ts        # readHighScore / writeHighScore qua StorageLike
│  ├─ platform/          # adapter ra ngoài: storage / clock / urlParams
│  ├─ ui/                # canvas renderer, HUD, keyboard, palette
│  ├─ main.ts            # composition root: parse URL, tạo state, loop, bind UI
│  └─ testBridge.ts      # window.__SNAKE_STATE__ (getter, snapshot deep-clone + freeze)
└─ tests/unit/           # unit test Vitest (environment: node)
```

## 9. Kiến trúc & quyết định thiết kế

- **Tách core khỏi DOM.** Toàn bộ luật chơi nằm trong `src/core` và chỉ dùng dữ liệu thuần (object, mảng, hàm). Nhờ vậy core được unit test trong Node, không cần trình duyệt, không cần jsdom; `tests/unit/purity.test.ts` tự đọc source của mọi file trong `src/core` và chặn nếu lọt `window` / `document` / `localStorage` / `requestAnimationFrame` / `HTMLCanvasElement` / `navigator`, hoặc nếu core import từ `src/ui` / `src/platform`.
- **Adapter cho mọi thứ cần môi trường.** `localStorage` đi qua `StorageLike` (`src/platform/storage.ts`), nhịp chơi đi qua `src/platform/clock.ts`, tham số URL đi qua `src/platform/urlParams.ts`. Core chỉ biết interface, không biết API trình duyệt.
- **Input buffer FIFO tối đa 2 phần tử.** Hướng mới luôn được so sánh với **phần tử cuối cùng** của hàng đợi (nếu hàng đợi rỗng thì so với hướng đang đi): trùng hướng thì bỏ qua, hướng đối diện thì từ chối, hàng đợi đầy (2) thì từ chối, tuyệt đối không ghi đè `queued[0]`. Nhờ vậy chuỗi `Right → Up → Left` trong cùng một tick vẫn an toàn (tick 1 đi `Up`, tick 2 đi `Left`), và rắn **không bao giờ quay 180° tự cắn cổ**. Hàng đợi được áp dụng **mỗi tick đúng một hướng**.
- **Render tách khỏi state.** `src/ui/renderer.ts` chỉ vẽ lên `CanvasRenderingContext2D` được truyền vào, không tự tìm phần tử DOM.
- **Bảng màu dễ nhận dạng cho AI.** Nền `#111827`, lưới `#1f2937`, thân `#3b82f6` (xanh, bo góc), đầu `#facc15` (vàng, có 2 mắt đen), mồi `#ef4444` (đỏ, hình tròn) — phân biệt được bằng cả màu lẫn hình dạng. Canvas 600x600, ô 30px.

## 10. Lệnh test & trạng thái

```bash
npm test          # vitest run — toàn bộ unit test, environment: node
npm run test:watch
npm run typecheck # tsc --noEmit
npm run build     # tsc --noEmit && vite build -> dist/
```

`npm test` chạy **unit test trong môi trường Node**: không cần trình duyệt, không cần jsdom/happy-dom, không cần Playwright. Các nhóm test hiện có:

- `engine.test.ts` — vòng đời ván, ăn mồi, đâm tường, tự cắn, bảng kín, high score, restart.
- `food.test.ts` — mồi không đè thân, tính tất định, bảng kín.
- `input.test.ts` — input buffer FIFO chống đảo 180° (3 case bắt buộc: `Right→Left`, `Right→Up→Left`, `Right→Up→Down`).
- `score.test.ts` — đọc/ghi high score qua `StorageLike`, storage lỗi không crash.
- `urlParams.test.ts` — parse `?tickMs` và clamp.
- `purity.test.ts` — canh giữ ranh giới `src/core` ↔ DOM.

## 11. Ghi chú cho Phase 2

- Phase 1 dựng sẵn **hợp đồng** để harness quan sát ván: 7 `data-testid`, `window.__SNAKE_STATE__` (snapshot chỉ-đọc, deep-clone + frozen) và `?tickMs` (5 testid mới của panel Jev ở §11.2).
- Phase 2 chỉ giữ **2 chế độ**: `human` (bàn phím) và `jev` (Jev chọn hướng). **Không còn planner/certifier**, không replay JSON, không benchmark offline.
- Harness điều khiển ván bằng `data-testid` + phím bàn phím (Arrow/WASD/Space/R) và đọc trạng thái qua `window.__SNAKE_STATE__`; không sửa state sống.

### 11.1 Chế độ & tham số URL

| Tham số URL | Giá trị | Mặc định | Ý nghĩa |
|---|---|---|---|
| `?mode=` | `human` / `jev` | `human` | Chế độ chơi; `jev` tự bật ván và gọi proxy mỗi tick |
| `?maxCalls=` | số nguyên ≥ 0 | `500` | Trần gọi Jev mỗi ván; `0` = không giới hạn |
| `?seed=` | uint32 | ngẫu nhiên | Nguồn ngẫu nhiên tất định (`createRng`) |
| `?tickMs=` | 20..5000 | theo mode | Có giá trị URL thì dùng cho cả 2 mode; không có thì `human` = `150`, `jev` = `500` |

Nút `mode-toggle-btn` đổi `human` ↔ `jev` **ngay trong lúc ván đang chạy**: không restart, không đổi điểm/tick; request Jev cũ đang bay bị hủy (generation tăng). Restart/R giữ nguyên mode đã toggle, không quay về mode trong URL. Nếu URL không có `?tickMs=` hợp lệ, nhịp tick đổi theo mode (`150` ↔ `500`); nếu có, giá trị URL luôn thắng. Panel luôn hiện `calls/budget/errors` ngay cả khi chưa có quyết định — lỗi Jev tăng `errors` là thấy ngay.

`window.__SNAKE_AGENT__` là getter chỉ-đọc, trả snapshot **deep-frozen**:
`{ mode, running, lastDecision: { action, proposed, accepted, reason, source, latencyMs, confidence, usage, stateTick } | null, stats: { ticks, jevCalls, errors, budgetExhausted, totalLatencyMs } }`.

Nguyên tắc quan trọng: **Jev quyết định, không có certifier**. Proxy trả nguyên `choice` của Jev dưới dạng `source='jev'`, `reason='direct'`, `accepted=true`. Nhịp tick luôn do clock giữ (`tickMs`), quyết định được prefetch trong nền.

| Trường hợp | Hành vi |
|---|---|
| Quyết định đúng tick, không đảo 180° | Thi hành hướng Jev, `lastDecision = { jev / direct }` |
| Quyết định trễ (tick cũ) hoặc đảo 180° | Bỏ quyết định, `stats.errors += 1`, rắn **đi thẳng** theo hướng hiện tại |
| Lỗi mạng / 429 / hết `?maxCalls=` | Không có quyết định, rắn **đi thẳng**; `budgetExhausted = 1` chỉ khi chạm trần client |
| Jev chọn vào tường hoặc vào thân | Vẫn thi hành — rắn chết tự nhiên theo luật engine |

`window.__SNAKE_STATE__` giữ nguyên 100% so với Phase 1. Không có nhãn `(veto)` trên panel.

Trần chi phí gồm 2 lớp: `X-Snake-Session` (mỗi ván) và trần tổng theo IP (`JEV_MAX_CALLS_PER_IP_PER_MINUTE`, cửa sổ cố định 60 giây). Đây là **lớp bảo vệ chi phí, không phải chống đối khách**: đổi IP hoặc gọi quá ngưỡng có thể bị `429` ⇒ rắn đi thẳng, game vẫn tiếp tục.

Ví dụ:

```bash
# chơi tay
http://localhost:5173/?mode=human

# Jev chọn hướng mỗi tick (cần proxy + key), có panel quyết định
http://localhost:5173/?mode=jev&maxCalls=500&tickMs=1000
```

### 11.2 Panel quyết định (T5)

Ngoài 7 testid của Phase 1 (`board`, `start-btn`, `pause-btn`, `restart-btn`, `score`, `high-score`, `game-status`), panel Jev dùng 5 testid mới:

| Testid | Nội dung |
|---|---|
| `agent-mode` | Chế độ hiện tại: `human` / `jev` |
| `agent-decision` | Hướng cuối (`lastDecision.action`) hoặc `-` |
| `agent-reason` | `jev / direct (accepted)` hoặc `-` khi không có quyết định |
| `agent-latency` | Độ trễ quyết định gần nhất, đơn vị ms |
| `agent-detail` | `proposed`, token, `calls/budget/errors` |

Tất cả chỉ đọc từ snapshot; panel **không** ghi vào state sống. `window.__SNAKE_AGENT__` là getter trả snapshot deep-frozen (xem §11.1); `window.__SNAKE_STATE__` giữ nguyên 100% từ Phase 1.

### 11.3 Proxy Jev — chạy và mã lỗi (T6)

**Dev:** `npm run dev` — Vite plugin (`server/vitePlugin.ts`) mount `/api/*` trên cùng origin, không CORS; chế độ `human` chạy không cần key.

**Prod/preview:** tạo `.env` (không commit) với `TYPESAFE_API_KEY=...`, rồi:

```bash
npm run build && npm run build:server
npm run start:server      # bind 127.0.0.1:3000, serve dist/ + /api/*
```

Server chỉ bind `127.0.0.1` và **không có auth** — tuyệt đối không deploy public. Key chỉ nằm ở server, không log, không trả về client. `/api/status` trả `{ jevConfigured, model, maxCalls }`.

| HTTP | `error.code` | Ý nghĩa |
|---|---|---|
| 400 | `invalid-json` / `invalid-request` / `invalid-state` | Payload sai định dạng hoặc state không nhất quán |
| 404 / 405 | `not-found` / `method-not-allowed` | Sai route hoặc sai method |
| 413 | `payload-too-large` | Body vượt 15 KB |
| 415 | `unsupported-media-type` | Content-Type không phải `application/json` |
| 422 | `no-legal-move` | Rắn không còn nước đi hợp lệ |
| 429 | `budget-exceeded` | Vượt trần ngân sách (xem §11.4) |
| 502 | `jev-unavailable` / `jev-request-failed` / `jev-invalid-json` / `jev-invalid-choice` | Lỗi gọi Jev hoặc response không dùng được |
| 503 | `jev-not-configured` | Thiếu `TYPESAFE_API_KEY` |
| 504 | `jev-timeout` | Jev quá `JEV_TIMEOUT_MS` (mặc định 12000 ms) |

Với mọi lỗi trên, không có quyết định mới ⇒ rắn đi thẳng theo hướng hiện tại; `stats.errors` tăng. Game chỉ kết thúc khi rắn đâm tường hoặc vào thân theo luật engine.

### 11.4 Ngân sách 2 lớp (T6, chốt phương án C)

- **Lớp 1 — theo ván:** client gửi header `X-Snake-Session` (id hợp lệ `[A-Za-z0-9_-]{8,64}`, sinh 1 lần khi bắt đầu ván/reload/bấm `R`). Trần server `JEV_MAX_CALLS` (mặc định **500**) và trần client `?maxCalls=` (mặc định **500**; `0` = không giới hạn). Header thiếu/sai ⇒ dùng chung `DEFAULT_SESSION`, **không** cấp budget mới.
- **Lớp 2 — theo IP:** `JEV_MAX_CALLS_PER_IP_PER_MINUTE` (mặc định `maxCalls * 2`) trong **cửa sổ cố định 60 giây**; `windowStart` không bị request (kể cả 429) đẩy trượt, và không reset theo `state.tick`. Tên cũ `JEV_MAX_CALLS_PER_IP` vẫn được đọc làm fallback.
- Cả hai trả cùng shape `429 budget-exceeded`. Khi server trả 429, `fetchJevDecision` throw ⇒ `src/main.ts` tăng `stats.errors`, rắn đi thẳng; riêng `budgetExhausted = 1` chỉ được đặt khi **client** chạm trần `?maxCalls=` (`shouldRequestJev`), không phải khi nhận 429 từ proxy. Đây là lớp bảo vệ chi phí, không phải chống đối khách: đổi IP hoặc gọi quá ngưỡng trong cùng cửa sổ có thể bị 429 ⇒ rắn đi thẳng, game vẫn chạy.

### 11.5 Nghiệm thu cuối

- CI (`main`) gồm: quét secret → typecheck app → typecheck server → test (có no-network guard) → build app → build server. Job CI **không** cần key; khi thiếu key, server trả 503 và test assert đúng 503.
- Không còn benchmark/replay offline — 100% quyết định trong chế độ `jev` đều đi qua proxy (trừ khi lỗi/đáo hạn thì rắn đi thẳng).
- **Nghiệm thu với key thật (cần owner):** chạy server prod như §11.3, mở `?mode=jev&maxCalls=500`, kiểm tra panel hiện `jev / direct`, số `calls`, `budget`, `errors` đúng, log đã redact (không in key), và browser không chạm `api.typesafe.ai`. Thử cho Jev chọn vào tường để xác nhận rắn chết thật (không cứu). Dev-Bot không tự chạy bước này vì không có key.

## 12. Sơ đồ hoạt động

- Xem sơ đồ tương tác (HTML + SVG, kèm ví dụ bàn cờ và dòng thời gian): [docs/architecture-diagram.html](docs/architecture-diagram.html).