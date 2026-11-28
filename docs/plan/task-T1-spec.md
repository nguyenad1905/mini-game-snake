# Task T1 — Scaffold toolchain + toàn bộ `src/core/**` + unit test core & urlParams

## Bối cảnh
Repo: `D:\Code\Tutorial\mini-game-snake` (GitHub `nguyenad1905/mini-game-snake`). Đây là Phase 1 của game Rắn Săn Mồi (Snake) chạy trên web. Bạn đang làm Task T1 trong chuỗi 3 task TUẦN TỰ (T1 → T2 → T3). T2 sẽ xây UI/Canvas/entry point dựa trên core bạn tạo ở đây, nên **API của bạn phải ổn định và đúng như đặc tả dưới đây** — T2 sẽ không được sửa lại core.

Branch đã có sẵn: `feature/phase1-snake` (đã commit `docs/plan/PLAN-phase1-snake.md`). Hãy làm việc trên branch này, không tạo branch mới, không merge vào `main`.

## ⚠️ Ranh giới bắt buộc: SÁNG TẠO MỚI 100%
- Nguồn đầu vào DUY NHẤT là spec này + `docs/plan/PLAN-phase1-snake.md` trong repo.
- **TUYỆT ĐỐI KHÔNG** đọc, sao chép, port, hay "tham khảo" code từ `E:\Games\snake-master-base`, `D:\Quang Anh\Downloads\snake-master-base (1)`, hay bất kỳ dự án Snake/JS nào khác trên máy. Những chỗ đó bị cấm.
- Không dùng lại tên/naming của dự án cũ (`engine.js`, `certifyMove`, `W=12`, `play`/`once`/`reset`, v.v.).
- Chỉ dependency được phép thêm: `vite`, `vitest`, `typescript`. KHÔNG thêm jsdom/happy-dom/playwright/game engine/UI framework.
- Không implement sẵn tính năng Phase 2 (Jev API, planner, replay JSON, benchmark, server backend).
- Mọi dòng code phải do bạn viết mới.

## Yêu cầu sản phẩm (để bạn hiểu ngữ cảnh, không phải để port)
Game Rắn Săn Mồi: lưới 20x20, điều khiển Arrow/WASD, Space pause, R restart, ăn mồi tăng điểm và thân dài thêm, thua khi đâm tường hoặc tự cắn thân, lưu high score. Phase 1 phải tách 100% core logic khỏi Canvas/DOM để unit test được, và cho phép inject hàm random trong test (runtime mặc định random thật).

## File bạn được sở hữu (chỉ được tạo/sửa đúng các file này)
- `package.json`
- `package-lock.json`
- `tsconfig.json`
- `tsconfig.node.json`
- `vite.config.ts`
- `.gitignore`
- `src/core/types.ts`
- `src/core/constants.ts`
- `src/core/random.ts`
- `src/core/food.ts`
- `src/core/engine.ts`
- `src/core/input.ts`
- `src/core/score.ts`
- `src/platform/urlParams.ts`
- `tests/unit/engine.test.ts`
- `tests/unit/food.test.ts`
- `tests/unit/input.test.ts`
- `tests/unit/score.test.ts`
- `tests/unit/urlParams.test.ts`

KHÔNG tạo `src/ui/**`, `src/main.ts`, `src/testBridge.ts`, `src/platform/storage.ts`, `src/platform/clock.ts`, `index.html`, `README.md`, `tests/unit/purity.test.ts` — T2/T3 sở hữu chúng. `src/core/**` không được import bất kỳ thứ gì từ `src/ui` hay `src/platform` (trừ `src/core/score.ts` được phép định nghĩa interface `StorageLike`).

## 1. Toolchain

`package.json`:
- `name`: `mini-game-snake`, `private: true`, `version`: `0.1.0`, `type`: `module`
- scripts: `dev` (vite), `build` (tsc -b && vite build hoặc `tsc --noEmit && vite build` — chọn cách chắc chắn chạy được), `preview` (vite preview), `test` (`vitest run`), `test:watch` (`vitest`), `typecheck` (`tsc --noEmit`)
- devDependencies: `vite` ^8.x, `vitest` ^5.x, `typescript` **^5.9.3** (KHÔNG dùng TS 7.0.2 — quá mới, rủi ro toolchain). Nếu `vitest` ^5 yêu cầu peer `vite` khác version thì chọn `vite` version tương thích peer của vitest và ghi rõ lựa chọn trong báo cáo.
- KHÔNG có `dependencies` runtime.

`vite.config.ts`: khai báo `test` block của Vitest (dùng `defineConfig` từ `vitest/config`): `environment: 'node'`, `include: ['tests/**/*.test.ts']`.

`tsconfig.json`: `strict: true`, `target: ES2022`, `module: ESNext`, `moduleResolution: 'bundler'`, `lib: ['ES2022', 'DOM', 'DOM.Iterable']`, `noEmit: true`, `types: ['vite/client']` (nếu cần), `include: ['src', 'tests', 'vite.config.ts']`. `tsconfig.node.json` dành cho file cấu hình Node nếu bạn tách.

`.gitignore`: `node_modules/`, `dist/`, `coverage/`, `*.local`, `.DS_Store`, `*.log`.

## 2. `src/core/types.ts`

```ts
export interface Cell { x: number; y: number }
export type Direction = 'up' | 'down' | 'left' | 'right';
export type GameStatus = 'start' | 'playing' | 'paused' | 'gameover';
export type DeathReason = 'wall' | 'self' | 'filled' | null;
export type Random = () => number;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface GameState {
  snake: Cell[];        // [0] = đầu rắn
  food: Cell | null;
  direction: Direction;
  queued: Direction[];  // input buffer FIFO, độ dài 0..2
  score: number;
  highScore: number;
  status: GameStatus;
  tick: number;
  deathReason: DeathReason;
  random: Random;       // nội bộ, KHÔNG đưa vào snapshot
  storage: StorageLike; // nội bộ, KHÔNG đưa vào snapshot
}
```

## 3. `src/core/constants.ts`
`GRID_W = 20`, `GRID_H = 20`, `START_LENGTH = 3`, `DEFAULT_TICK_MS = 150`, `MIN_TICK_MS = 20`, `MAX_TICK_MS = 5000`, `HIGH_SCORE_KEY = 'snake.highScore'`, `DIRECTIONS: Record<Direction, Cell>` (up=[0,-1], down=[0,1], left=[-1,0], right=[1,0]), `OPPOSITE: Record<Direction, Direction>` (up↔down, left↔right).

## 4. `src/core/random.ts`
- `createRng(seed: number): Random` — mulberry32 hoặc LCG tương đương, deterministic, trả số trong `[0,1)`.
- Không export hàm random mặc định ở đây; runtime sẽ dùng `Math.random` trực tiếp (xem §5).

## 5. `src/core/engine.ts` — API bắt buộc

```ts
export function createGame(opts?: { random?: Random; storage?: StorageLike }): GameState
export function step(state: GameState): void
export function applyDirection(state: GameState, dir: Direction): boolean
export function start(state: GameState): void
export function pause(state: GameState): void
export function resume(state: GameState): void
export function restart(state: GameState): void
```

Quy tắc:
- `createGame`: `random` mặc định `Math.random`; `storage` mặc định là một implementation in-memory tối giản (không đụng `localStorage` — `src/core` là tầng thuần TS). Rắn khởi tạo dài `START_LENGTH` = 3, nằm giữa bảng, hướng `right`. `status = 'start'`, `score = 0`, `tick = 0`, `deathReason = null`, `highScore` đọc từ storage qua `src/core/score.ts`. Mồi spawn ngẫu nhiên trên ô trống.
- `step(state)`: **no-op** nếu `status !== 'playing'`. Mỗi tick áp dụng **đúng một** hướng: `const dir = state.queued.length ? state.queued.shift()! : state.direction`. Tăng `tick`. Ô đầu mới = đầu hiện tại + vector hướng.
  - Ngoài lưới → `deathReason = 'wall'`, kết thúc ván.
  - Ăn mồi (ô mới trùng `food`) → `score += 1`, **không** pop đuôi (thân dài thêm 1), spawn mồi mới trên ô trống; nếu không còn ô trống → `food = null`, `deathReason = 'filled'`, kết thúc ván.
  - Không ăn mồi → pop đuôi. Trùng thân → `deathReason = 'self'`, kết thúc ván. **Ngoại lệ chuẩn:** được phép bước vào ô đuôi khi KHÔNG ăn mồi (ô đuôi vừa được nhả ra ở tick đó) — không tính là tự cắn.
  - Kết thúc ván: `status = 'gameover'`, `highScore = Math.max(highScore, score)`, ghi highScore qua storage (chỉ ghi khi lớn hơn giá trị đã lưu).
- `start`: `status = 'start' → 'playing'`.
- `pause`: `status = 'playing' → 'paused'`.
- `resume`: `status = 'paused' → 'playing'`.
- `restart`: reset về trạng thái ván mới (rắn dài 3 ở giữa, mồi mới, `score = 0`, `tick = 0`, `deathReason = null`, `queued = []`, `status = 'start'`), **giữ nguyên `highScore`** và giữ nguyên `random`/`storage` đã inject.

## 6. `src/core/input.ts` — input buffer FIFO (quan trọng nhất, đọc kỹ)

Đặc tả này đã được owner duyệt sau một vòng sửa lỗi. **Không được dùng queue 1 phần tử có ghi đè** — cái đó gây lỗi tự sát.

Hàng đợi FIFO, tối đa **2** phần tử:
- `ref = state.queued.length ? state.queued[state.queued.length - 1] : state.direction` — hướng mới luôn so sánh với **phần tử CUỐI CÙNG** của hàng đợi (nếu hàng đợi rỗng thì so sánh với hướng đang đi).
- Nếu `dir === ref` → bỏ qua (no-op), trả `false`.
- Nếu `dir` là hướng đối diện của `ref` → **từ chối**, trả `false`, không đẩy vào hàng đợi.
- Nếu `state.queued.length >= 2` → **từ chối**, trả `false`.
- Nếu `status` không phải `'playing'` → trả `false`.
- Nếu hợp lệ → `state.queued.push(dir)`, trả `true`. **TUYỆT ĐỐI KHÔNG ghi đè `queued[0]`.**

Vì sao an toàn: phần tử thứ 2 luôn được validate so với phần tử thứ 1, và phần tử thứ 1 được áp dụng ở tick trước. Khi phần tử thứ 2 được áp dụng, hướng hiện tại đã bằng phần tử thứ 1 → phần tử thứ 2 không bao giờ là đảo 180° của hướng đang đi.

Truy vết chuỗi `Right → Up → Left` trong cùng 1 tick:
- `Up`: ref = `Right` (hàng đợi rỗng) → không đối diện → `queued = [Up]`.
- `Left`: ref = `Up` → `Left` không đối diện `Up` → `queued = [Up, Left]`.
- Tick 1: áp dụng `Up` (xoay 90°), `queued = [Left]`.
- Tick 2: áp dụng `Left` (xoay 90° từ `Up`) → rắn sống, không chết.

Truy vết `Right → Up → Down` trong cùng 1 tick: `Down` đối diện `Up` (phần tử cuối) → bị từ chối ⇒ rắn đi `Up` rồi tiếp `Right`, không bao giờ quay 180°.

## 7. `src/core/food.ts`
```ts
export function getFreeCells(snake: Cell[]): Cell[]
export function spawnFood(snake: Cell[], random: Random): Cell | null
```
- `getFreeCells` trả về MỌI ô 20x20 không nằm trên thân rắn. Độ dài phải bằng `400 - snake.length`.
- `spawnFood` chọn ngẫu nhiên 1 ô trong free cells (dùng `random`), trả `null` nếu không còn ô trống. Mồi **luôn** nằm trên ô trống, không bao giờ đè thân rắn.
- Duyệt ô theo thứ tự xác định (y tăng dần, x tăng dần) để kết quả deterministic với `random` cố định.

## 8. `src/core/score.ts`
```ts
export function readHighScore(storage: StorageLike): number
export function writeHighScore(storage: StorageLike, value: number): void
```
- `readHighScore`: đọc `HIGH_SCORE_KEY`, parse int, giá trị không hợp lệ/NaN → `0`. Nếu storage ném lỗi → trả `0` (không crash).
- `writeHighScore`: chỉ ghi khi `value` lớn hơn highScore đang lưu (không ghi đè highScore cũ bằng giá trị nhỏ hơn). Nếu storage ném lỗi → bỏ qua, không crash.

## 9. `src/platform/urlParams.ts`
```ts
export function parseTickMs(search: string): number
```
- Đọc `tickMs` từ query string (dùng `URLSearchParams`).
- Hợp lệ: parse được số > 0 → clamp vào `[MIN_TICK_MS=20, MAX_TICK_MS=5000]`.
- Không hợp lệ (thiếu param, `abc`, `0`, số âm, `NaN`) → `DEFAULT_TICK_MS = 150`.
- Hàm này phải test được trong Node không cần DOM (nhận `search` string, không tự đọc `window.location`).

## 10. Unit test bắt buộc (`tests/unit/`)

`engine.test.ts`:
- Khởi tạo: rắn dài 3, `status === 'start'`, `score === 0`, `tick === 0`, có `food` khác null.
- `step` khi `status` là `start` / `paused` / `gameover` → no-op (không đổi vị trí đầu, không tăng tick).
- Ăn mồi → `score` tăng 1, độ dài thân tăng 1.
- Đâm tường → `status === 'gameover'`, `deathReason === 'wall'`.
- Quay vào thân → `deathReason === 'self'`.
- Bước vào ô đuôi vừa được nhả ra (không ăn mồi) → KHÔNG chết.
- Bảng kín → `deathReason === 'filled'`, `food === null`. (Dựng state giả: rắn chiếm hết 400 ô.)
- HighScore cập nhật + được ghi vào storage khi kết thúc ván; điểm thấp hơn highScore cũ thì không ghi đè.
- `restart` → giữ `highScore`, reset `score`/`tick`/`snake`/`food`, `status === 'start'`.
- Deterministic: cùng `random` cố định + cùng chuỗi lệnh → cùng kết quả.

`food.test.ts`:
- Mồi không bao giờ trùng ô thân rắn.
- `getFreeCells` đếm đúng `400 - snake.length`.
- Với `random` trả về giá trị cố định → vị trí mồi xác định (assert đúng tọa độ mong đợi).
- `spawnFood` trả `null` khi bảng kín.
- Sau khi ăn mồi và thân dài lên, mồi mới không nằm trên thân đã lớn.

`input.test.ts`:
- `Right` → `Left` trong cùng 1 tick: `Left` bị từ chối, hướng không đổi, rắn không chết.
- `Right` → `Up` → `Left` trong cùng 1 tick: `queued` = `[Up, Left]`; sau tick 1 hướng = `up`, sau tick 2 hướng = `left`; rắn sống, không chết.
- `Right` → `Up` → `Down` trong cùng 1 tick: `Down` bị từ chối (`queued` chỉ còn `[Up]`).
- Hàng đợi tối đa 2: phím thứ 3 trong cùng tick bị bỏ.
- `dir === ref` → no-op.
- Hướng hợp lệ chỉ áp dụng ở tick kế tiếp (không đổi hướng tức thời).
- `applyDirection` khi `status !== 'playing'` → trả `false`.

`score.test.ts`:
- Đọc highScore từ `StorageLike` giả lập (Map).
- Điểm mới không ghi đè highScore cũ.
- Ghi đúng key `snake.highScore`.
- Storage ném lỗi ở cả `getItem` và `setItem` → không crash, trả giá trị an toàn.

`urlParams.test.ts`:
- `?tickMs=50` → 50; thiếu param → 150; `?tickMs=abc` → 150; `?tickMs=0` → 150; số âm → 150; `?tickMs=99999` → 5000; `?tickMs=10` → 20.

## 11. Định dạng code
- TypeScript strict, không `any` (trừ khi không tránh được thì dùng `unknown` + type guard).
- ESM, `import type` khi chỉ dùng kiểu.
- Comment tiếng Việt hoặc tiếng Anh đều được; giữ ngắn gọn, không comment thừa.
- Không dùng `enum` (dùng `const` object + `type`).
- Xuất named exports, không default export trong `src/core/**`.

## 12. Tiêu chí hoàn thành (báo cáo phải kèm bằng chứng)
1. `npm install` chạy sạch, `package-lock.json` được commit.
2. `npm test` → **100% pass**, in ra số test cụ thể.
3. `npx tsc --noEmit` → không lỗi.
4. `npm run build` → tạo ra `dist/` không lỗi (bằng chứng cho T2).
5. `src/core/**` không chứa chuỗi `window`, `document`, `localStorage`, `requestAnimationFrame`, `HTMLCanvasElement` (tự grep và trích kết quả).
6. Bảng 3 test case input buffer bắt buộc (`Right→Left`, `Right→Up→Left`, `Right→Up→Down`) có trong `input.test.ts`.
7. **Xác nhận tuân thủ ranh giới "sáng tạo mới":** bạn KHÔNG đọc/sao chép code từ `E:\Games\snake-master-base` hay `D:\Quang Anh\Downloads\snake-master-base (1)`.
8. Danh sách file đã tạo + commit message đã dùng.
9. Ghi rõ các lựa chọn thiết kế (vd: phiên bản vite/vitest/typescript bị pin vì sao).

## 13. Cách làm việc
- Làm trong worktree/branch hiện tại của bạn (đã có branch `feature/phase1-snake`).
- Commit gọn theo từng nhóm logic hợp lý, message tiếng Anh dạng `feat(core): ...`.
- KHÔNG push, KHÔNG mở PR (T3 làm việc đó).
- Nếu gặp điểm mơ hồ KHÔNG liên quan cốt lõi: chọn cách tối giản, ghi rõ trong báo cáo, tiếp tục.
- Nếu phát hiện mâu thuẫn trong spec này, hãy nêu rõ mâu thuẫn và lựa chọn của bạn trong báo cáo thay vì im lặng.
