# Task T3 — `purity.test.ts` + `README.md` + kiểm tra tổng thể + mở PR về `main`

## Bối cảnh
Repo: `D:\Code\Tutorial\mini-game-snake`. Phase 1 game Rắn Săn Mồi (Snake) trên web đã được implement xong:
- T1: toolchain (Vite + Vitest + TypeScript), toàn bộ `src/core/**`, `src/platform/urlParams.ts`, unit test core.
- T2: `src/platform/{storage,clock}.ts`, `src/ui/**`, `src/testBridge.ts`, `src/main.ts`, `index.html`.

Branch hiện tại: `feature/phase1-snake`. **Bạn là Task cuối (T3)**: thêm test bảo vệ ranh giới lớp, viết README làm hợp đồng cho Phase 2, kiểm tra toàn bộ, và **mở Pull Request về `main`**.

**ĐỌC TRƯỚC:** `docs/plan/PLAN-phase1-snake.md` (đặc biệt §2 và §7 — §7 là hợp đồng mà README phải mô tả chính xác) và toàn bộ code hiện có trong repo để viết README khớp với code thật.

## ⚠️ Ranh giới bắt buộc: SÁNG TẠO MỚI 100%
- Nguồn đầu vào DUY NHẤT là spec này + `docs/plan/PLAN-phase1-snake.md` + code trong repo.
- **TUYỆT ĐỐI KHÔNG** đọc, sao chép, port, hay "tham khảo" code từ `E:\Games\snake-master-base`, `D:\Quang Anh\Downloads\snake-master-base (1)`, hay dự án Snake/JS nào khác trên máy. Các chỗ đó bị cấm — kể cả chỉ để "đối chiếu README".
- Không dùng lại tên/naming của dự án cũ.
- Chỉ dependency được phép: `vite`, `vitest`, `typescript`. KHÔNG thêm jsdom/happy-dom/playwright.
- Không implement tính năng Phase 2 (Jev API, planner, server backend, replay JSON, benchmark CLI).

## File bạn được sở hữu (chỉ được tạo/sửa đúng các file này)
- `tests/unit/purity.test.ts` (mới)
- `README.md` (mới — hiện repo có README rỗng, thay thế nội dung)
- Chỉ sửa `package.json` nếu cần bổ sung/đổi script (ví dụ thêm `test:coverage` hoặc sửa `build`) — nêu rõ thay đổi trong báo cáo.

KHÔNG sửa `src/core/**`, `src/ui/**`, `src/platform/**`, `src/main.ts`, `src/testBridge.ts`, `index.html`, các test khác, `docs/**` — trừ khi bạn phát hiện lỗi thật sự chặn tiêu chí hoàn thành; khi đó sửa tối thiểu và nêu rõ trong báo cáo.

## 0.1 Quy tắc bắt buộc về encoding (rút ra từ T1)

- **Comment trong file code dùng tiếng Anh** (hoặc tiếng Việt KHÔNG dấu). **Chỉ `README.md` dùng tiếng Việt có dấu** — và khi viết xong phải **kiểm tra lại file bằng cách đọc UTF-8** để chắc chắn không bị hỏng ký tự (T1 đã dính lỗi này ở `vite.config.ts`: đọc UTF-8 ra là `thu?c v?`, `nA�n`). Cách kiểm tra: đọc file bằng `Get-Content -Encoding UTF8` trong PowerShell, hoặc `node -e "console.log(require('fs').readFileSync('README.md','utf8').slice(0,400))"` và soi kết quả. Nếu thấy ký tự hỏng (`?`, `�`) thì viết lại.
- Sau khi tạo `README.md`, **dán đoạn đầu file đã đọc UTF-8** vào báo cáo để chứng minh không hỏng encoding.

## 1. `tests/unit/purity.test.ts`
Mục đích: bảo vệ ranh giới "100% Core Logic tách khỏi Canvas/DOM" — tức là `src/core/**` phải test được mà không cần browser.

Yêu cầu:
- Đọc source của **mọi file `.ts` trong `src/core/`** bằng `node:fs` (`readdirSync` + `readFileSync`) lúc test chạy.
- Với mỗi file, assert nó **không chứa** các định danh DOM: `window`, `document`, `localStorage`, `requestAnimationFrame`, `HTMLCanvasElement`, `navigator`.
  - Cẩn thận tránh false positive do từ khóa xuất hiện trong comment hoặc chuỗi không liên quan — nếu gặp, hãy dùng regex có ranh giới từ (`\bwindow\b` v.v.) và báo cáo lại.
- Assert thêm: các file trong `src/core/` **không import** từ `src/ui/` hay `src/platform/` (quét dòng `import ... from '...'`).
- Assert `src/core/` có đủ các file lõi: `types.ts`, `constants.ts`, `random.ts`, `food.ts`, `engine.ts`, `input.ts`, `score.ts`.
- Test phải chạy được trong Vitest `environment: 'node'` (đã cấu hình sẵn ở T1). Dùng `node:path` / `node:fs` với `import.meta.url` để resolve đường dẫn `src/core` — đừng hardcode đường dẫn tuyệt đối.
- Báo cáo rõ tên file bị fail nếu có (message của assert phải chỉ ra đích danh).

## 2. `README.md`
README là **hợp đồng cho Phase 2** (harness Jev auto-test). Phải mô tả CHÍNH XÁC theo code thật đang có. Nội dung tối thiểu:

1. **Tên + mô tả ngắn**: Game Rắn Săn Mồi (Snake) trên web, lưới 20x20, TypeScript + Vite + HTML5 Canvas.
2. **Yêu cầu môi trường**: Node >= 20.19 (hoặc >= 22.12) — đọc từ `package.json`/`vite` engines thật; npm.
3. **Cài đặt & chạy**:
   - `npm install`
   - `npm run dev` (Vite dev server, URL mặc định http://localhost:5173 — kiểm tra lại port mặc định)
   - `npm run build` → `dist/`
   - `npm run preview` → serve bản build
   - `npm test`, `npm run test:watch`, `npm run typecheck`
4. **Điều khiển**: Arrow keys / WASD di chuyển, `Space` pause/resume, `R` restart nhanh. Nêu rõ phím nào làm gì.
5. **Bảng `data-testid`** — đúng 6 testid, mô tả từng cái dùng để làm gì:
   | testid | Ý nghĩa |
   |---|---|
   | `start-btn` | Nút bắt đầu ván (hiện khi status = start) |
   | `pause-btn` | Nút pause/resume (hiện khi playing và paused; nhãn Pause/Resume) |
   | `restart-btn` | Nút restart (luôn hiện) |
   | `score` | Điểm hiện tại |
   | `high-score` | Điểm cao nhất |
   | `game-status` | Trạng thái: `START`/`PLAYING`/`PAUSED`/`GAME OVER` (+ thuộc tính `data-status` viết thường) |
   (Ghi rõ `data-status` là `start|playing|paused|gameover`.)
6. **Schema `window.__SNAKE_STATE__`** — liệt kê từng field và kiểu của nó, dựa trên `src/testBridge.ts` thật:
   `status`, `score`, `highScore`, `direction`, `tick`, `deathReason`, `grid: {w,h}`, `snake` (mảng `{x,y}`, `[0]` = đầu), `food` (`{x,y}` hoặc `null`).
   Nêu rõ: đây là **getter chỉ-đọc**, trả về snapshot **deep-clone + đóng băng** (deep-frozen) mỗi lần đọc → harness không thể mutate state sống. Nêu rõ `random`/`storage` không được lộ.
7. **Tham số URL `?tickMs=<number>`**: điều khiển tốc độ tick (ms), mặc định 150, clamp khoảng [20, 5000]; ví dụ `http://localhost:5173/?tickMs=50` để chạy nhanh khi test, `?tickMs=500` để quan sát chậm.
8. **Luật chơi**: ăn mồi +1 điểm và thân dài thêm 1; thua khi đâm tường hoặc tự cắn thân; high score lưu trong `localStorage` (key đúng như code, đọc từ `src/core/constants.ts`); trạng thái Start/Playing/Pause/Game Over.
9. **Cấu trúc thư mục** (ngắn gọn): `src/core` (logic thuần TS, không DOM), `src/platform` (storage/clock/urlParams), `src/ui` (canvas render, HUD, keyboard), `src/main.ts` (composition root), `tests/unit`.
10. **Kiến trúc & quyết định thiết kế** ngắn: vì sao core tách khỏi DOM (unit test được, không cần browser), input buffer FIFO tối đa 2 chống đảo 180°.
11. **Lệnh test & trạng thái**: nêu rõ `npm test` chạy unit test ở môi trường Node (không cần browser, không cần jsdom).
12. **Ghi chú Phase 2**: mục tiêu là sẵn sàng cho harness Jev auto-test; Phase 2 sẽ bổ sung phần gọi model — Phase 1 **chưa** có.

Viết README bằng tiếng Việt (tiêu đề và mô tả có thể kèm tiếng Anh). Dùng Markdown gọn, có code block cho lệnh. Không bịa: **mọi tên field, tên testid, giá trị mặc định, port, key storage phải khớp 100% với code thật** — đọc code để xác nhận.

## 3. Kiểm tra toàn thể (chạy thật, dán kết quả vào báo cáo)
- `npm install` (nếu cần) → sạch, không lỗi.
- `npm test` → **100% pass**, nêu số test / số file test.
- `npx tsc --noEmit` (hoặc `npm run typecheck`) → không lỗi.
- `npm run build` → `dist/` tạo thành công, không lỗi.
- `npm run dev` → khởi động được; kiểm tra trang phục vụ được, `index.html` có 6 `data-testid`, script main được load (kiểm tra bằng `curl`/`Invoke-WebRequest` vào dev server hoặc đọc `dist/index.html` sau build). **Đóng dev server sau khi kiểm tra** (đừng để lại tiến trình treo).
- Nếu bạn có thể kiểm chứng runtime (ví dụ bằng trình duyệt/Playwright sẵn có), hãy xác nhận: bản vẽ canvas có đủ 4 thành phần phân biệt được, `window.__SNAKE_STATE__` tồn tại và là object đóng băng, `?tickMs=250` đổi nhịp. Nếu **không** kiểm chứng được runtime thì nói rõ là "chưa kiểm chứng runtime" thay vì khẳng định.

## 4. Mở Pull Request về `main`
- Commit thay đổi của T3 trên branch `feature/phase1-snake` (commit message dạng `test: add core purity test` và `docs: add README for Phase 2 harness contract`).
- Push branch lên origin: `git push -u origin feature/phase1-snake`.
- Mở PR về `main` bằng `gh pr create --base main --head feature/phase1-snake`. `gh` đã đăng nhập sẵn với tài khoản `nguyenad1905`.
- **Nội dung PR** (tiếng Việt) phải nêu:
  1. Phase 1 là sáng tạo mới 100%, không dùng lại code từ bất kỳ dự án cũ nào.
  2. Danh sách thay đổi chính theo 3 task T1/T2/T3.
  3. Bằng chứng: kết quả `npm test` (số test pass), `npm run build`, `npm run typecheck`.
  4. Checklist nghiệm thu: 6 `data-testid`; `window.__SNAKE_STATE__` deep-clone + frozen; `?tickMs`; input buffer FIFO chống đảo 180° (3 test case); `pause-btn` hiện ở cả `playing` và `paused`.
  5. Ghi rõ phần **chưa** làm (Phase 2): gọi Jev API, planner, replay JSON, benchmark.
- Sau khi mở PR, **đính kèm URL PR** vào báo cáo.
- KHÔNG merge PR. KHÔNG push thẳng lên `main`.

## 5. Checklist "sáng tạo mới" (bắt buộc có trong báo cáo)
- Liệt kê **toàn bộ file đã tạo/sửa** trong cả 3 task (đọc từ `git log --name-status origin/main..HEAD`).
- Xác nhận: **không** đọc/sao chép/port bất kỳ dòng code nào từ `E:\Games\snake-master-base`, `D:\Quang Anh\Downloads\snake-master-base (1)`, hay dự án Snake nào khác.
- Xác nhận: dependency cuối cùng chỉ gồm `vite`, `vitest`, `typescript` (+ `@types/node` nếu có) — in ra `package.json` `dependencies`/`devDependencies`.

## 6. Tiêu chí hoàn thành
1. `tests/unit/purity.test.ts` tồn tại và pass.
2. `README.md` đầy đủ 12 mục nêu trên, mọi chi tiết khớp code thật.
3. `npm test` 100% pass; `npm run typecheck` pass; `npm run build` pass.
4. PR đã mở về `main`, có URL.
5. Báo cáo có đủ: kết quả lệnh, checklist sáng tạo mới, danh sách file, URL PR.

## 7. Cách làm việc
- Làm trên branch `feature/phase1-snake` hiện tại.
- Commit gọn, message tiếng Anh dạng `test: ...` / `docs: ...`.
- Nếu gặp điểm mơ hồ: chọn cách tối giản, ghi rõ trong báo cáo, tiếp tục.
- Đảm bảo không để lại dev server / tiến trình treo sau khi kiểm tra.
