# Task T2 — `src/platform/**` + `src/ui/**` + `src/testBridge.ts` + `src/main.ts` + `index.html`

## Bối cảnh
Repo: `D:\Code\Tutorial\mini-game-snake`. Phase 1 game Rắn Săn Mồi (Snake) trên web. Task T1 đã hoàn thành: toàn bộ `src/core/**` (engine, food, input buffer FIFO, score, random, types, constants), `src/platform/urlParams.ts`, toolchain Vite + Vitest + TypeScript, và unit test đã xanh. Branch `feature/phase1-snake` đã chứa T1.

Bạn làm **Task T2**: lớp platform + lớp UI (Canvas rendering) + entry point. T3 sẽ làm `purity.test.ts` + `README.md` + mở PR.

**ĐỌC TRƯỚC:** `docs/plan/PLAN-phase1-snake.md` (mục §2, §6, §7) và các file `src/core/*.ts` + `src/platform/urlParams.ts` hiện có trong repo để nắm đúng API đã có. API core đã được owner duyệt — **không sửa `src/core/**`** (trừ khi báo cáo một mâu thuẫn thật sự; khi đó nói rõ trong báo cáo, ưu tiên sửa phía UI).

## ⚠️ Ranh giới bắt buộc: SÁNG TẠO MỚI 100%
- Nguồn đầu vào DUY NHẤT là spec này + `docs/plan/PLAN-phase1-snake.md` + code `src/core/**` đã có trong repo.
- **TUYỆT ĐỐI KHÔNG** đọc, sao chép, port, hay "tham khảo" code từ `E:\Games\snake-master-base`, `D:\Quang Anh\Downloads\snake-master-base (1)`, hay dự án Snake/JS nào khác trên máy. Các chỗ đó bị cấm.
- Không dùng lại tên/naming của dự án cũ.
- Chỉ dependency được phép: `vite`, `vitest`, `typescript`. **KHÔNG** thêm jsdom/happy-dom/playwright/game engine/UI framework/CSS framework.
- Không implement sẵn tính năng Phase 2: không gọi Jev API, không planner, không server backend, không replay JSON, không benchmark CLI.
- Mọi dòng code phải do bạn viết mới.

## Yêu cầu sản phẩm (để hiểu ngữ cảnh)
Game Rắn Săn Mồi: lưới 20x20, điều khiển Arrow keys / WASD, `Space` = Pause, `R` = Restart nhanh. Ăn mồi tăng điểm và rắn dài thêm; thua khi đâm tường hoặc tự cắn thân. Trạng thái: Start / Playing / Pause / Game Over; lưu High Score bằng localStorage. Đồ họa Canvas màu phẳng, tương phản cao, phân biệt rõ Đầu rắn / Thân rắn / Mồi / Biên lưới để AI nhìn màn hình chính xác. `data-testid` cho nút và HUD. `window.__SNAKE_STATE__` chỉ-đọc để harness test đối chiếu kết quả. `?tickMs=<number>` trên URL để chỉnh tốc độ (mặc định ~150ms).

## File bạn được sở hữu (chỉ được tạo/sửa đúng các file này)
- `src/platform/storage.ts`
- `src/platform/clock.ts`
- `src/ui/colors.ts`
- `src/ui/renderer.ts`
- `src/ui/hud.ts`
- `src/ui/keyboard.ts`
- `src/ui/styles.css`
- `src/testBridge.ts`
- `src/main.ts`
- `index.html`

KHÔNG sửa `src/core/**`, `src/platform/urlParams.ts`, `tests/unit/**`, `package.json`, `README.md`, `docs/**`. T3 sở hữu `tests/unit/purity.test.ts` và `README.md`.

## 0.1 Quy tắc bắt buộc về encoding và độ đơn giản (rút ra từ T1)

- **Comment trong file code dùng tiếng Anh** (hoặc tiếng Việt KHÔNG dấu). Chỉ `README.md` (T3) dùng tiếng Việt có dấu. Lý do: file tiếng Việt có dấu từng bị hỏng encoding trong T1 (`vite.config.ts` đọc UTF-8 ra là `thu?c v?`, `nA�n`). Không lặp lại lỗi đó.
- **YAGNI trong config**: `vite.config.ts` phải tối giản. Không viết plugin ảo, không `fileExists()` runtime, không nhánh điều kiện phức tạp chỉ để "build được khi chưa có index.html". Nếu cần entry tạm, trỏ thẳng vào file thật.
- Nếu T1 đã để sẵn một `index.html` tối thiểu, T2 **viết lại file đó cho đầy đủ** (đây là file của T2, không phải xung đột — chỉ ghi đè nội dung, không tạo file trùng).

## 1. `src/platform/storage.ts`
- Xuất một `StorageLike` adapter gọi `window.localStorage`, nhưng **bọc trong try/catch**: nếu `localStorage` không tồn tại (chạy `file://`, private mode) hoặc ném lỗi → dùng fallback in-memory (Map). Game phải chạy được, không crash.
- Xuất hàm `createLocalStorageAdapter(): StorageLike` (hoặc tên tương đương, rõ ràng) trả về adapter đã an toàn.
- Interface `StorageLike` đã có sẵn trong `src/core/types.ts` — import từ đó, KHÔNG định nghĩa lại.

## 2. `src/platform/clock.ts`
- Vòng lặp game dùng `setTimeout` (KHÔNG `requestAnimationFrame` thuần, để nhịp tick không phụ thuộc FPS và đo latency ổn định).
- API gợi ý: `createClock({ tickMs, onTick })` trả về `{ start(), stop(), setTickMs(ms) }`. `start()` phải idempotent (gọi 2 lần không tạo 2 timer). `stop()` phải clear timer.
- `tickMs` nhận từ `parseTickMs(location.search)` (đã có sẵn ở `src/platform/urlParams.ts`).

## 3. `src/ui/colors.ts`
Palette phẳng, tương phản cao, phân biệt rõ theo màu **và** hình dạng (để AI nhìn chính xác):

| Thành phần | Màu | Ghi chú |
|---|---|---|
| Nền ô trống | `#111827` | ô đầy |
| Đường lưới | `#1f2937` | line 1px |
| Thân rắn | `#3b82f6` | xanh, bo góc bo tròn |
| Đầu rắn | `#facc15` | vàng, bo góc + 2 mắt đen |
| Mồi | `#ef4444` | đỏ, hình tròn |

Ba màu chính xanh/vàng/đỏ tách biệt rõ dưới cả mô hình thị giác và mô hình ẩm dụ.

## 4. `src/ui/renderer.ts`
- `export function draw(ctx: CanvasRenderingContext2D, state: GameState): void` — **không** tự tìm canvas, không đụng DOM khác ngoài việc vẽ lên `ctx` đã nhận.
- Canvas 600x600 px ⇒ ô 30px (20x20). Quy ước: `x` = cột (trái→phải), `y` = hàng (trên→dưới). Ô `(x, y)` nằm ở góc trên-trái `(x*cell, y*cell)`.
- Vẽ thứ tự: nền ô trống → đường lưới → thân rắn → đầu rắn → mồi.
- Vẽ đường lưới (biên lưới) rõ ràng để AI định vị được tọa độ.
- Đầu rắn vẽ khác biệt rõ: bo góc + 2 mắt đen, hướng mắt theo hướng đang đi (nếu dễ).
- `ctx.roundRect` có thể không có ở mọi trình duyệt cũ — dùng nó nhưng fallback vẽ `fillRect` nếu thiếu (hoặc tự vẽ bo góc). Không crash.
- Nếu `food === null` (bảng kín) thì không vẽ mồi.

## 5. `src/ui/hud.ts`
- Bind DOM theo `data-testid`: `start-btn`, `pause-btn`, `restart-btn`, `score`, `high-score`, `game-status`.
- `game-status`: text là đúng một trong `START | PLAYING | PAUSED | GAME OVER`; **kèm thuộc tính `data-status`** = `start|playing|paused|gameover` để test không phụ thuộc hoa/thường.
- **`pause-btn`: hiển thị ở CẢ trạng thái `playing` VÀ `paused`** — đây là yêu cầu đã được owner sửa từ bản đầu, không được quay lại. Nhãn đổi `Pause` ↔ `Resume` theo trạng thái (khi `paused` → nhãn là `Resume`).
- `start-btn`: hiển thị khi `status === 'start'`.
- `restart-btn`: luôn hiển thị.
- `score` hiển thị điểm hiện tại; `high-score` hiển thị high score.
- API gợi ý: `createHud(root: Document | HTMLElement)` trả về `{ update(state: GameState): void, onStart(cb), onPause(cb), onRestart(cb) }` — hoặc thiết kế tương đương, rõ ràng.

## 6. `src/ui/keyboard.ts`
- `ArrowUp`/`w`/`W` → `up`; `ArrowRight`/`d`/`D` → `right`; `ArrowDown`/`s`/`S` → `down`; `ArrowLeft`/`a`/`A` → `left`.
- `Space` → toggle pause/resume (và khi `status === 'start'` thì bắt đầu game).
- `r`/`R` → restart nhanh.
- `preventDefault()` cho các phím mũi tên và Space để không cuộn trang.
- Bỏ qua khi người dùng đang gõ vào `input`/`textarea`/`select` (nếu có).
- API gợi ý: `bindKeyboard({ onDirection(dir: Direction), onTogglePause(), onRestart() })` trả về hàm để hủy listener.

## 7. `src/testBridge.ts`
- Expose `window.__SNAKE_STATE__` bằng `Object.defineProperty(window, '__SNAKE_STATE__', { get, configurable: true })` — dùng **getter** để luôn trả trạng thái mới nhất.
- Giá trị trả về là **snapshot deep-clone**: `snake` và `food` phải được clone thày object mới (`{x, y}` / mảng mới) **TRƯỚC khi** `Object.freeze`. Đây là yêu cầu đã được owner sửa — tuyệt đối không trả tham chiếu tới state sống.
- Deep-freeze: object ngoài cùng, mảng `snake`, và từng ô trong `snake` đều bị `Object.freeze`.
- Nội dung snapshot: `{ status, score, highScore, direction, tick, deathReason, grid: { w, h }, snake, food }`.
- `grid.w`/`grid.h` = 20/20 (lấy từ `GRID_W`/`GRID_H` trong core).
- `random` và `storage` KHÔNG được lộ ra.
- API gợi ý: `export function exposeTestState(getState: () => GameState): void`.

## 8. `src/main.ts` (composition root)
- Parse `?tickMs=` bằng `parseTickMs(location.search)`.
- Tạo state: `createGame({ random: Math.random, storage: createLocalStorageAdapter() })`.
- Lấy `canvas` + `ctx`, tạo HUD, bind keyboard, tạo clock với `tickMs`.
- Vòng lặp: mỗi tick → `step(state)` → `draw(ctx, state)` → `hud.update(state)`.
- `Space` / nút `pause-btn` → toggle giữa `playing` và `paused` (dùng `pause()`/`resume()` từ core). Nút `start-btn` → `start(state)`. Nút `restart-btn` và phím `R` → `restart(state)` rồi vẽ lại ngay.
- Đăng ký `exposeTestState(() => state)`.
- Xử lý trạng thái game over: dừng clock, cập nhật HUD.

## 9. `index.html`
- Cấu trúc: HUD (điểm, high score, trạng thái), 3 nút (`start-btn`, `pause-btn`, `restart-btn`), và `<canvas>` (thêm `data-testid="board"` cho tiện).
- Mọi element cần testid phải có `data-testid` đúng chính tả: `start-btn`, `pause-btn`, `restart-btn`, `score`, `high-score`, `game-status`.
- Nạp `<script type="module" src="/src/main.ts">`.
- `<title>` hợp lý. Không nhúng thư viện ngoài.
- Link stylesheet tới `src/ui/styles.css` (Vite xử lý import CSS từ TS hoặc link trực tiếp — chọn cách nào build pass).

## 10. `src/ui/styles.css`
- Nền tối, layout rõ ràng: canvas vuông ở giữa, HUD ở trên, nút ở dưới hoặc cạnh.
- Nút có kích thước bấm được, focus rõ. Text tương phản tốt.
- Canvas: `image-rendering` mặc định, không méo. Không dùng CSS framework.

## 11. Tiêu chí hoàn thành (báo cáo phải kèm bằng chứng)
1. `npm test` vẫn **100% pass** (không phá test của T1).
2. `npm run build` → `dist/` tạo thành công, không lỗi.
3. `npx tsc --noEmit` → không lỗi.
4. Đủ **6** `data-testid` trong `index.html` với đúng chính tả.
5. `pause-btn` hiển thị ở CẢ `playing` VÀ `paused`, nhãn `Pause`/`Resume` đổi đúng.
6. `window.__SNAKE_STATE__` là getter trả snapshot đã deep-clone + freeze; không lộ `random`/`storage`.
7. `?tickMs=250` thay đổi được nhịp game.
8. `Space` toggle pause, `R` restart, Arrow/WASD điều khiển — đã kiểm chứng.
9. **Xác nhận tuân thủ ranh giới "sáng tạo mới"** (không đọc/sao chép dự án cũ).
10. Danh sách file đã tạo + commit message đã dùng.

## 12. Cách làm việc
- Làm trong worktree/branch hiện tại (branch `feature/phase1-snake`, đã có sẵn commit của T1).
- Commit gọn, message tiếng Anh dạng `feat(ui): ...`.
- KHÔNG push, KHÔNG mở PR (T3 làm việc đó).
- Nếu gặp điểm mơ hồ KHÔNG liên quan cốt lõi: chọn cách tối giản, ghi rõ trong báo cáo, tiếp tục.
- KHÔNG sửa `src/core/**` nếu không bắt buộc; nếu buộc phải sửa, nêu rõ lý do và phạm vi thay đổi trong báo cáo.
