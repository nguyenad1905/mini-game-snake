# PLAN — Phase 1: Game Rắn Săn Mồi (Snake) trong `mini-game-snake`

- **Repo:** `D:\Code\Tutorial\mini-game-snake` (remote `github.com/nguyenad1905/mini-game-snake`, branch `main`, commit gốc `73660bb first commit`)
- **Hiện trạng:** repo gần như trống — chỉ có `README.md` rỗng. Mọi file dưới đây là file MỚI, không có rủi ro xung đột với code cũ.
- **QUAN TRỌNG — sáng tạo mới 100%:** Phase 1 là dự án MỚI viết từ đầu. KHÔNG sao chép, KHÔNG port, KHÔNG tham chiếu code từ `E:\Games\snake-master-base` (bản JS vanilla 12x12 kèm Jev API / replay JSON / benchmark offline). Thư mục đó nằm ngoài phạm vi repo này và chỉ là "Phase 2 sẽ có thể tham khảo" — không phải nguồn đầu vào của Phase 1. Mọi dòng code Phase 1 do worker viết mới trong repo này. Xem §0.
- **Toolchain:** Node v26.2.0, npm 11.13.0, registry OK. Vite 8.4.0, Vitest 5.1.2 khả dụng. TypeScript: pin `^5.9.x` (TS 7.0.2 quá mới, tránh rủi ro toolchain — cân nhắc pin TS 5.9 ngay từ T1).
- **Trạng thái Plan:** ĐÃ ĐƯỢC DUYỆT (owner duyệt kèm 4 chỉnh sửa bắt buộc, đã cập nhật trong bản này).

---

## 0. Ranh giới "sáng tạo mới" — điều worker TUYỆT ĐỐI không làm

Nguồn đầu vào duy nhất của Phase 1 là **tài liệu yêu cầu của owner** (bài viết trong chat này) và bản Plan này. Không tồn tại mã nguồn cũ nào được tái sử dụng.

Cấm tuyệt đối trong mọi task:

1. **Không đọc, không sao chép, không port** bất kỳ dòng code nào từ `E:\Games\snake-master-base` (hoặc `D:\Quang Anh\Downloads\snake-master-base (1)`, `E:\Games\snake-master-base`). Nếu worker cần "tham khảo", nó sẽ **dừng và báo lại**, không tự ý đọc.
2. **Không dùng cấu trúc/naming của base**: base dùng `src/engine.js` gộp tất cả trong 1 file, `public/app.js` vanilla JS, `server.js` + `node:http`, `W=H=12`, chu trình Hamiltonian, `certifyMove`, replay JSON, `scripts/benchmark.js`. Phase 1 dùng kiến trúc **TypeScript + Vite + module tách lớp**, lưới **20x20**, **không** server backend, **không** Hamiltonian, **không** replay/benchmark script.
3. **Không thêm dependency** ngoài: `vite`, `vitest`, `typescript` (+ `@types/node` nếu thật sự cần). Không game engine, không UI framework, không jsdom/happy-dom, không playwright.
4. **Không implement sẵn tính năng Phase 2**: không gọi Jev API, không planner, không proxy `/api/jev/move`, không replay JSON, không benchmark CLI. Phase 1 chỉ chuẩn bị *hợp đồng* (testid + `__SNAKE_STATE__` + `?tickMs`) cho Phase 2.
5. **Không copy `data-testid`/tên biến của base** (`play`, `once`, `reset`, `mode`, `best`, `ticks`, `length`…). Phase 1 dùng đúng bộ testid owner đã chỉ định: `start-btn`, `pause-btn`, `restart-btn`, `score`, `high-score`, `game-status`.
6. Nếu worker gặp điểm chưa rõ trong yêu cầu: **chọn cách tối giản nhất theo đúng tinh thần YAGNI**, ghi rõ lựa chọn trong báo cáo, và tiếp tục — không dừng cả ván trừ khi lệch yêu cầu cốt lõi.

**Bằng chứng tạo mới (bắt buộc báo kèm kết quả T3):** worker T3 liệt kê file đã tạo + xác nhận không đọc/sao chép từ các đường dẫn bị cấm ở mục 1.

---

## 1. Cấu trúc thư mục dự kiến

```
mini-game-snake/
├─ index.html                  # HUD + nút + <canvas data-testid="board">
├─ package.json                # scripts: dev/build/preview/test/test:watch/typecheck
├─ tsconfig.json               # strict, moduleResolution bundler, lib DOM+ES2022
├─ tsconfig.node.json          # dành cho vite.config.ts
├─ vite.config.ts              # gồm khối `test` của Vitest
├─ .gitignore                  # node_modules, dist, coverage, .DS_Store
├─ README.md                   # chạy game, test, mô tả testid + schema __SNAKE_STATE__ cho Phase 2
├─ docs/
│  └─ plan/
│     └─ PLAN-phase1-snake.md  # bản plan này
├─ src/
│  ├─ main.ts                  # composition root: parse URL, tạo state, loop, bind UI
│  ├─ core/                    # ★ 100% thuần TS — cấm import DOM/Canvas/localStorage
│  │  ├─ types.ts              # Cell, Direction, GameStatus, GameState, StorageLike
│  │  ├─ constants.ts          # GRID_W/H=20, DIRS, OPPOSITE, START_LENGTH, tick ms, HIGH_SCORE_KEY
│  │  ├─ random.ts             # type Random=()=>number, createRng(seed) mulberry32
│  │  ├─ food.ts               # getFreeCells, spawnFood(snake, random)
│  │  ├─ engine.ts             # createGame / step / applyDirection / start / pause / resume / restart
│  │  ├─ input.ts              # input buffer FIFO (max 2) chống đảo 180°
│  │  └─ score.ts              # readHighScore / writeHighScore qua interface StorageLike
│  ├─ platform/
│  │  ├─ urlParams.ts          # parseTickMs(search): clamp 20..5000, default 150
│  │  ├─ storage.ts            # localStorageAdapter + fallback in-memory
│  │  └─ clock.ts              # vòng lặp setTimeout theo tickMs
│  ├─ ui/
│  │  ├─ colors.ts             # palette: board/grid/body/head/food
│  │  ├─ renderer.ts           # draw(ctx, state)
│  │  ├─ hud.ts                # HUD + nút start/pause/restart (data-testid)
│  │  ├─ keyboard.ts           # Arrow/WASD/Space/R
│  │  └─ styles.css
│  └─ testBridge.ts            # window.__SNAKE_STATE__ (getter, snapshot deep-clone + freeze)
└─ tests/
   └─ unit/
      ├─ engine.test.ts
      ├─ food.test.ts
      ├─ input.test.ts
      ├─ score.test.ts
      ├─ urlParams.test.ts
      └─ purity.test.ts        # (T3) canh giữ ranh giới core / DOM
```

**Luật kiên trì:** `src/core/**` không được chứa `window`, `document`, `localStorage`, `requestAnimationFrame`, `HTMLCanvasElement`. Test `purity.test.ts` đọc source bằng `fs` và assert — ranh giới lớp được bảo vệ bằng test, không bằng lời.

---

## 2. Thiết kế module

### 2.1 Core state
```ts
interface Cell { x: number; y: number }              // x = cột, y = hàng, y tăng xuống
type Direction = 'up' | 'down' | 'left' | 'right';
type GameStatus = 'start' | 'playing' | 'paused' | 'gameover';
type DeathReason = 'wall' | 'self' | 'filled' | null;

interface GameState {
  snake: Cell[];          // [0] = đầu
  food: Cell | null;
  direction: Direction;    // hướng đang đi
  queued: Direction[];    // input buffer FIFO, độ dài 0..2
  score: number;
  highScore: number;
  status: GameStatus;
  tick: number;
  deathReason: DeathReason;
  random: Random;         // nội bộ, không đưa vào snapshot
  storage: StorageLike;    // nội bộ, không đưa vào snapshot
}
```

### 2.2 Engine (`src/core/engine.ts`)
- `createGame({ random?, storage? })` — `random` mặc định `Math.random`, `storage` mặc định in-memory. Unit test inject `createRng(seed)` hoặc hàm trả giá trị cố định → deterministic tuyệt đối. Rắn khởi tạo dài 3 tại giữa bảng, hướng `right`.
- `step(state)` — chỉ chạy khi `status === 'playing'`:
  1. `dir = queued.shift() ?? direction` (mỗi tick áp dụng **đúng một** hướng đã đệm).
  2. Tính ô đầu mới; `tick += 1`.
  3. Ngoài lưới → `deathReason = 'wall'`, kết thúc.
  4. Ăn mồi → `score += 1`, thân dài thêm 1 (không pop đuôi), spawn mồi mới; không còn ô trống → `food = null`, `deathReason = 'filled'`.
  5. Không ăn mồi → pop đuôi. Trùng thân (trừ ô đuôi vừa được nhả ra) → `deathReason = 'self'`.
  6. Kết thúc ván: `status = 'gameover'`, `highScore = max(highScore, score)`, ghi storage (chỉ ghi khi lớn hơn giá trị đã lưu).
- `applyDirection(state, dir)` — xem §2.3.
- `start / pause / resume / restart(state)` — chuyển state machine. `restart` tạo lại rắn/mồi/điểm, giữ `highScore`.

### 2.3 Input buffer — FIFO tối đa 2 phần tử (ĐÃ SỬA theo owner)

**Vấn đề của thiết kế "queue 1 phần tử, ghi đè":** chuỗi `Right → Up → Left` trong cùng 1 tick. Với queue 1 + ghi đè: `Up` bị ghi đè bởi `Left` (vì `Left` không đối diện `Up` theo phép so sánh cũ) → sang tick mới rắn đang đi `Right` mà quay thẳng `Left` → tự cắn cổ, chết oan.

**Thiết kế mới:** hàng đợi FIFO, tối đa **2** phần tử.
- `ref = queued.length ? queued[queued.length - 1] : state.direction` — hướng mới luôn so sánh với **phần tử cuối cùng của hàng đợi** (nếu rỗng thì so sánh với hướng đang đi).
- `dir === ref` → bỏ qua (no-op).
- `dir` là hướng đối diện `ref` → **từ chối** (không đẩy vào hàng đợi).
- `queued.length >= 2` → **từ chối** (hàng đợi đầy).
- Nếu hợp lệ → `queued.push(dir)`. **Tuyệt đối không ghi đè `queued[0]`.**

**Vì sao an toàn:** phần tử thứ 2 luôn được validate so với phần tử thứ 1, mà phần tử thứ 1 được áp dụng ở tick trước. Khi phần tử thứ 2 được áp dụng, hướng hiện tại đã bằng phần tử thứ 1 → phần tử thứ 2 không bao giờ là đảo 180° của hướng đang đi ⇒ không bao giờ tự cắn cổ.

**Truy vết chuỗi `Right → Up → Left` trong 1 tick:**
- `Up`: ref = `Right` (queue rỗng) → không đối diện → `queued = [Up]`.
- `Left`: ref = `Up` (phần tử cuối) → `Left` không đối diện `Up` → `queued = [Up, Left]`.
- Tick 1: áp dụng `Up` (xoay 90°), `queued = [Left]`.
- Tick 2: áp dụng `Left` (xoay 90° từ `Up`) → an toàn, không chết. ✔

**Truy vết `Right → Up → Down` trong 1 tick:** `Down` đối diện `Up` (phần tử cuối) → bị từ chối ⇒ rắn đi thẳng lên rồi tiếp tục `Right`, không bao giờ quay 180°. ✔

### 2.4 Food (`src/core/food.ts`)
- `getFreeCells(snake)` — mọi ô 20x20 trừ ô thân rắn; độ dài = `400 - snake.length`.
- `spawnFood(snake, random)` — chọn ngẫu nhiên trong free cells; trả `null` nếu bảng kín. Mồi **luôn** nằm trên ô trống, không bao giờ đè thân.

### 2.5 URL param & clock
- `parseTickMs(search)` — `?tickMs=` hợp lệ (>0) → clamp `[20, 5000]`; thiếu/giá trị lỗi/`<=0` → `150`.
- `clock.ts` — vòng lặp `setTimeout` (không phụ thuộc FPS). Mỗi tick: `step()` → `render()` → `updateHud()`.

### 2.6 Render & màu (phục vụ AI nhận diện màn hình)
Canvas 600x600, ô 30px (20x20). Phẳng, tương phản cao, phân biệt **cả bằng màu lẫn hình dạng**:

| Thành phần | Màu | Hình dạng |
|---|---|---|
| Nền ô trống | `#111827` | ô đầy |
| Đường lưới | `#1f2937` | line 1px |
| Thân rắn | `#3b82f6` (xanh) | bo góc bo tròn |
| Đầu rắn | `#facc15` (vàng) | bo góc + 2 mắt đen |
| Mồi | `#ef4444` (đỏ) | hình tròn |

Ba màu chính xanh/vàng/đỏ tách biệt rõ dưới cả mô hình thị giác và mô hình ẩm dụ.

### 2.7 HUD & test hook
- `data-testid`: `start-btn`, `pause-btn`, `restart-btn`, `score`, `high-score`, `game-status`.
- `game-status`: text là `START | PLAYING | PAUSED | GAME OVER`; kèm thuộc tính `data-status` = `start|playing|paused|gameover` để test không phụ thuộc hoa/thường.
- **pause-btn: hiển thị ở CẢ `playing` VÀ `paused`**; nhãn đổi `Pause` ↔ `Resume` theo trạng thái (đã sửa theo owner).
- `start-btn`: hiển thị khi `status === 'start'`. `restart-btn`: luôn hiển thị.
- `window.__SNAKE_STATE__`: `Object.defineProperty(window, '__SNAKE_STATE__', { get, configurable: true })`.
  - Giá trị là **snapshot deep-clone**: `snake` và `food` được clone thành object mới (`{x,y}` / mảng mới) **trước khi** `Object.freeze` — không bao giờ trả tham chiếu tới state sống (đã sửa theo owner).
  - Deep-freeze: mảng `snake`, từng ô, và object ngoài cùng đều bị freeze.
  - Nội dung: `{ status, score, highScore, direction, tick, deathReason, grid: {w,h}, snake, food }`.

---

## 3. Kịch bản unit test (Vitest, environment `node`, không thêm dependency)

| File | Case |
|---|---|
| `engine.test.ts` | khởi tạo: rắn dài 3, `status='start'`, `score=0`; `step` khi `start`/`paused`/`gameover` là no-op; ăn mồi → `score+1`, thân dài thêm 1; đâm tường → `deathReason='wall'`; quay vào thân → `deathReason='self'`; bước vào ô đuôi vừa nhả (không ăn) → không chết; bảng kín → `deathReason='filled'`, `food=null`; highScore cập nhật & ghi storage khi kết thúc; `restart` giữ highScore, reset điểm/rắn/mồi |
| `food.test.ts` | mồi không trùng ô thân; random cố định → vị trí xác định; `getFreeCells` đếm đúng `400 - len`; bảng kín → `spawnFood` trả `null`; spawn sau khi ăn không đè thân đã lớn |
| `input.test.ts` | `Right` → `Left` cùng tick → **bị từ chối**, hướng không đổi; `Right` → `Up` → `Left` cùng tick → `queued = [Up, Left]`, tick 1 đi `Up`, tick 2 đi `Left`, rắn sống; `Right` → `Up` → `Down` cùng tick → `Down` bị từ chối; hàng đợi tối đa 2 (phím thứ 3 bị bỏ); `dir === ref` → no-op; hướng hợp lệ chỉ áp dụng ở tick kế tiếp |
| `score.test.ts` | đọc highScore từ `StorageLike` giả lập; điểm mới không ghi đè highScore cũ; ghi đúng key `snake.highScore`; storage ném lỗi → không crash |
| `urlParams.test.ts` | `?tickMs=50` → 50; thiếu → 150; `?tickMs=abc` → 150; `?tickMs=0` → 150; `?tickMs=99999` → 5000; `?tickMs=10` → 20 |
| `purity.test.ts` | mọi file `src/core/**` không chứa `window`/`document`/`localStorage`/`requestAnimationFrame`/`HTMLCanvasElement` |

---

## 4. Chia task — 3 task TUẦN TỰ (đã sửa theo owner)

Mỗi task = 1 commit trên branch `feature/phase1-snake` (nhánh từ `main`). Không chạy song song: T3 và T4 cũ (bản cũ) đều phụ thuộc `types.ts` của T2 cũ → gom lại để tránh xung đột.

| # | Task | File sở hữu | Tiêu chí hoàn thành (Definition of Done) |
|---|---|---|---|
| **T1** | Scaffold toolchain + **toàn bộ `src/core/**`** + unit test cho core & urlParams | `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `.gitignore`, `src/core/{types,constants,random,food,engine,input,score}.ts`, `src/platform/urlParams.ts`, `tests/unit/{engine,food,input,score,urlParams}.test.ts` | `npm install` sạch (lockfile commit); `npm test` **100% pass**; `npx tsc --noEmit` pass; `src/core` không import DOM (kiểm bằng grep trong review); các test case §2.3 đã có; **tuân thủ §0 (không đọc/sao chép dự án cũ)** |
| **T2** | Toàn bộ `src/platform/**` (trừ urlParams đã ở T1) + `src/ui/**` + `src/testBridge.ts` + `src/main.ts` + `index.html` | `src/platform/{storage,clock}.ts`, `src/ui/{colors,renderer,hud,keyboard}.ts`, `src/ui/styles.css`, `src/testBridge.ts`, `src/main.ts`, `index.html` | `npm run build` ra `dist/` không lỗi; `npm test` vẫn xanh; có đủ **6** `data-testid`; `pause-btn` hiện ở `playing` **và** `paused` với nhãn Pause/Resume; `window.__SNAKE_STATE__` là getter + snapshot deep-clone đã freeze; `?tickMs=250` đổi được nhịp; `Space` toggle pause, `R` restart, Arrow/WASD điều khiển; **tuân thủ §0** |
| **T3** | `tests/unit/purity.test.ts` + `README.md` + kiểm tra tổng thể + mở PR về `main` | `tests/unit/purity.test.ts`, `README.md` | `npm test` **100% pass**; `npm run build` pass; `npm run typecheck` pass; `npm run dev` khởi động được và bốn cục hiển thị đúng; README mô tả: cài/chạy/test, tất cả `data-testid`, schema `__SNAKE_STATE__`, quy tắc `?tickMs` — đủ để harness Phase 2 (Jev auto-test) viết test; PR mở về `main` kèm mô tả tiêu chí nghiệm thu; **báo cáo checklist §0: liệt kê file đã tạo + xác nhận không đọc/sao chép từ các đường dẫn bị cấm** |

Thứ tự thực thi: **T1 → (merge/commit) → T2 → (commit) → T3 → PR**. Không dùng worktree song song; làm tuần tự trên cùng branch để tránh conflict `types.ts`.

---

## 5. Rủi ro & xử lý

1. **Đảo 180° / tự cắn cổ** — xử lý bằng FIFO-2 (§2.3) + 3 test bắt buộc: `Right→Left`, `Right→Up→Left`, `Right→Up→Down`. Không optional.
2. **TypeScript 7.0.2 quá mới** — pin `typescript@^5.9.x` từ T1, commit `package-lock.json`.
3. **`localStorage` bị chặn** (file://, private mode) — `platform/storage.ts` fallback in-memory, game không crash.
4. **Tách lớp lệch khi làm nhanh** — chặn bằng `purity.test.ts`.
5. **Lan truyền code từ dự án cũ** — repo này ban đầu trống nên không có rủi ro merge, nhưng worker có thể "tự ý lấy cảm hứng" từ `E:\Games\snake-master-base`. Chặn bằng §0 (cấm đọc/sao chép) + checklist file trong báo cáo T3.
6. **Harness ghi đè `__SNAKE_STATE__`** — getter + deep-clone + freeze ⇒ không thể mutate state sống từ bên ngoài.
7. **`pause-btn` phải hiện ở cả `paused`** — nếu chỉ hiện ở `playing` thì sau khi pause người dùng không click được Resume → bẫy UI. Đã sửa theo owner.

---

## 6. Ngoài phạm vi Phase 1

- Gọi Jev API thật, planner, replay JSON, benchmark offline, server proxy → Phase 2 (thiết kế mới theo hợp đồng §7; Phase 2 có thể tự tham khảo ý tưởng từ các dự án cũ, nhưng Phase 1 thì không).
- Playwright/e2e browser test → chưa thêm dependency.
- `?seed=` cho replay determinism → có thể thêm ở Phase 2 nếu harness cần.

## 7. Hợp đồng cho Phase 2 (Jev auto-test)

- Test hook DOM: `start-btn`, `pause-btn`, `restart-btn`, `score`, `high-score`, `game-status` (+ `data-status`).
- Test hook JS: `window.__SNAKE_STATE__` — snapshot chỉ-đọc, cập nhật sau mỗi tick.
- Điều khiển: `?tickMs=<n>` để benchmark theo latency model; phím chuẩn để replay hành động.
