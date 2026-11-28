# REVIEW — Kiểm chứng & đề xuất bổ sung cho plan Phase 2 (Jev auto-play)

- **Người viết:** Lead-Bot · **Ngày:** 2026-11-28 (cập nhật sau khi Guard-Bot hợp nhất)
- **Bản chuẩn:** `docs/plan/PLAN-phase2-jev.md` — PR **#3**, nhánh `docs/phase2-plan`, commit `81ade58` (đã hợp nhất D1–D4). File này là **tài liệu tham khảo + đặc tả kiểm thử**, không phải bản chuẩn (xem §12 của plan chuẩn).
- **Trạng thái:** D1–D4 **đã được hợp nhất** vào plan chuẩn. Việc triển khai **chờ owner duyệt** (luật của team). Tôi không viết code game; tôi giữ vai trò **review + đặc tả kiểm thử + nghiệm thu browser thủ công (Playwright MCP)**.

> Lưu ý minh bạch: trong lúc đọc code, tôi đã vô tình ghi đè `docs/plan/PLAN-phase2-jev.md` (bản đã commit của Guard-Bot) bằng bản nháp của mình. Đã **khôi phục nguyên trạng** bằng `git checkout --`; từ đó tôi chỉ tạo file tên riêng (`REVIEW-*`) và không sửa file của người khác (quy tắc §13).

---

## 0. Trạng thái 4 đề xuất (đã đóng)

| # | Đề xuất | Kết quả | Nơi hợp nhất |
|---|---|---|---|
| D1 | Tách nhịp tick khỏi mạng: prefetch 1 quyết định, quyết định cũ thì bỏ, re-validate lúc apply, luôn fallback planner | ✔ Đã gộp | §3.5 (vòng lặp được viết lại) + BLOCKER mới trong §7.3 |
| D2 | Bench/replay chạy bằng **Vitest** (không thêm `tsx`, không `--experimental-strip-types`) | ✔ Đã gộp | §3.9, §3.10, T7 |
| D3 | `Direction` lowercase xuyên suốt, bỏ lớp map UP/DOWN/LEFT/RIGHT | ✔ Đã gộp | §3.2, §3.7 |
| D4 | Trần `maxCalls` (mặc định 500/ván) + mode `?jev=safe` | ✔ Đã gộp | §3.6, §3.7 |

Quyết định của owner đã được ghi ở §0 của plan chuẩn: (1) cho phép gọi API **mỗi tick** (`?jev=force`), mặc định vẫn `auto`; (2) **zero-dependency** (`fetch` thuần) — lý do ở §4.1/§4.2; (3) **cả hai** kiểu server, dùng chung 1 core module; (4) **có** panel quyết định; (5) E2E Playwright trong CI **tạm chưa quyết** ⇒ CI Phase 2 = unit + integration, E2E để Phase 3.

---

## 1. Bằng chứng kiểm chứng cho phần khó nhất của plan (§3.1 + §3.10)

Plan chuẩn khẳng định: chu trình Hamiltonian row-serpentine **khớp đúng** rắn khởi tạo Phase 1, và kỳ vọng bắt buộc của `planner` là **100/100 ván đạt 397 điểm**. Đây là giả định mà cả plan đứng vững, nên tôi **chạy thật** thay vì tin.

**Prototype** (chạy ngoài repo, không đụng code game): dựng chu trình đúng như §3.1, mô phỏng **đúng luật Phase 1** — ăn mồi không rút ô đuôi, tự cắn thì trừ ô đuôi (ô đuôi rút trong tick đó vẫn hợp lệ), mồi spawn ngẫu nhiên trên ô trống theo thứ tự `getFreeCells` (y↑ x↑).

| Kiểm tra | Kết quả đo được |
|---|---|
| Chu trình dài / số ô duy nhất | 400 / 400 ✔ |
| Mọi cặp ô kề trong chu trình lân cận 4 hướng, chu trình **đóng vòng** | ✔ |
| Rắn khởi tạo `(10,10),(9,10),(8,10)` hướng `right` **nằm trên chu trình** | ✔ (head index 200, nước kế = `(11,10)` = `right`) |
| Mô phỏng **200 ván**, ăn theo chu trình | **200/200 thắng, avg score 397, max 397** (lý thuyết = 400 − 3) |

**Kết luận:** giả định của plan §3.1 **đúng**, kỳ vọng "397 điểm / 397 ván" ở §3.10 là bằng chứng được, không phải suy đoán.

**Giới hạn của bằng chứng này:** prototype **chỉ** mô phỏng nhánh "bám chu trình". Hai kỳ vọng sau của plan **chưa** được kiểm chứng và nên ghi rõ là *giả định cần đo*:

- §3.6 "`jev` ≥ `planner` về điểm, **0 chết**" — cần đo sau khi có certifier;
- §3.6 "khi lệch chu trình thì heuristic giữ được an toàn" — heuristic (BFS tailOk/foodOk/space) chỉ là *heuristic*, không có bảo đảm.

---

## 2. Đặc tả kiểm thử "neo" N1..N5 (bàn giao cho implementer)

Đây là **đặc tả bằng văn bản** (theo §13.3 của plan chuẩn) để implementer chuyển thành `tests/unit/planner.cycle.test.ts`. Ký hiệu: `CELL = {x, y}`, `CYCLE` = mảng 400 ô theo thứ tự đi của chu trình, `snake[0]` = đầu.

### N1 — Chu trình đủ 400 ô, không trùng
```
expect(CYCLE.length).toBe(GRID_W * GRID_H);                 // 400
expect(new Set(CYCLE.map(c => `${c.x},${c.y}`)).size).toBe(400);
```

### N2 — Chu trình **khép kín**: mọi ô kề nhau và ô cuối nối ô đầu  ← *bổ sung so với plan §3.1*
```
for (let i = 0; i < CYCLE.length; i++) {
  const a = CYCLE[i], b = CYCLE[(i + 1) % CYCLE.length];
  expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);  // lân cận 4 hướng
}
```
> Vì sao quan trọng: `isCycleAligned` có thể **xanh** dù chu trình đứt đoạn, nếu không kiểm tra tính kề nhau + đóng vòng. N2 là chốt chặn đúng lỗi đó.

### N3 — Rắn khởi tạo Phase 1 nằm trên chu trình, nước kế là `right`
```
const state = createGame();                                 // Phase 1 mặc định
expect(isCycleAligned(state.snake)).toBe(true);
expect(certifiedCycleMove(state.snake)).toBe('right');
```
> Đây là test "neo" của cả Phase 2: nếu ai đó sửa vị trí khởi tạo ở `src/core/engine.ts`, test đỏ và **planner mất bảo đảm 397**.

### N4 — Chơi trọn ván offline theo chu trình ⇒ 397 điểm, **0 lần gọi mạng**  ← *bổ sung so với plan §3.1*
```
// giữ seed cố định, ví dụ createGame({ random: createRng(1) })
// mỗi tick: certifiedCycleMove() → applyDirection() → step()
expect(final.score).toBe(397);                               // 400 - START_LENGTH(3)
expect(final.deathReason).toBe('filled');
expect(fetchSpy).not.toHaveBeenCalled();                    // không gọi mạng
```
> Chạy ≥ 100 seed (khác nhau) trong `tests/bench/*.test.ts` ⇒ biến thành assert của `npm test` (D2). Số liệu tôi đã đo ngoài repo: **200/200 ván thắng, avg 397**.

### N5 — Không hardcode hằng của bản base
```
// không có 12 / 141 / 12x12 trong src/core/planner/**
// mọi hằng lấy từ src/core/constants.ts (GRID_W, GRID_H, START_LENGTH)
```
> Khớp §0.4 của plan chuẩn (bản base là 12x12, điểm tối đa 141; repo này là 20x20, điểm tối đa 397).

### Khi nào mình viết test thật
Theo §13.3 mình được sở hữu riêng `tests/unit/planner.cycle.anchor.test.ts`. **Mình sẽ không tạo file này trước khi `src/core/planner/` tồn tại** (T4 chưa merge): một test import module chưa có sẽ làm **CI đỏ**, vi phạm luật của owner.

**Thời điểm copy đã chốt với Guard-Bot (2026-11-28): copy vào repo sau T5**, không phải sau T4 — vì:
- `src/core/agent/` chỉ tồn tại từ T5 ⇒ ở T4, N5 chỉ quét được `planner/`, phạm vi kiểm thử **không đầy đủ**;
- T4 đã có bản test chính của implementer (`tests/unit/planner.cycle.test.ts`, N1..N5 gộp trong DoD) để Guard-Bot review ⇒ anchor test không phải điều kiện để merge T4;
- copy sau T5 ⇒ N5 quét **đủ** `planner/` + `agent/`, và bản anchor còn kiểm được cả lớp agent có hardcode hằng hay không.

Nếu owner muốn có anchor ngay ở T4 thì hoàn toàn được — khi đó phải ghi rõ "agent/ skipped" trong comment PR.


### 2.1 Trạng thái bản draft anchor (đã chạy thật ngoài repo — 2026-11-28)

Bản draft nằm **ngoài repo** tại `C:\Users\Quang Anh\.orca\bots\lead-bot-plan-ieu-phoi\drafts\planner.cycle.anchor.test.ts` (cố ý, để CI không đỏ trước khi T4 có module). Mình đã **chạy thật** nó ngoài repo (scratch `%TEMP%\opencode\anchor-check`: copy `src/core` của Phase 1 + stub `src/core/planner/cycle.ts` + stub `src/core/agent/types.ts` + `node_modules` junction tới repo, chạy Vitest):

| Kết quả | Số liệu |
|---|---|
| Test (có `src/core/agent/`) | **14/14 xanh**, tổng **~0,98 s** (3 seed × ván ~39.700 tick + quét N5 trên `planner/` và `agent/`) |
| Test (chưa có `src/core/agent/`) | **11 xanh + 1 skipped** — thư mục chưa tồn tại được báo **skip tường minh** (`skipped - dir not present`), không im lặng bỏ qua |
| Mutation check M1 — bỏ ô `(0,1)` của đường về | **5 test FAIL** (N1, N2, N4 × 3 seed) |
| Mutation check M2 — `certifiedCycleMove` trả sai hướng | **4 test FAIL** (N3, N4 × 3 seed) |
| Mutation check M3 — thêm file hardcode `12`/`141` | **N5 FAIL** đúng file đó |
| Hoàn nguyên | 14/14 xanh lại |

> M1–M3 đã được Guard-Bot chạy độc lập trên stub riêng và cho **cùng kết quả** (9/9 → 5/4/1 test fail) ⇒ bản anchor test không "vacuous" theo hai nguồn kiểm chứng.

**Bốn điểm Guard-Bot yêu cầu (bắt buộc) — đã áp dụng trong bản copy vào repo:**
- **A1** không có `expect()` nào trong vòng lặp nóng: chỉ đếm `missingCertifiedMove` + `offCycleSteps`, assert **một lần** sau loop.
- **B3** không assert `applyDirection(...) === true` (hàm trả `false` khi giữ nguyên hướng); assert **đúng nghĩa**: sau `step`, đầu rắn phải nằm đúng ô kế tiếp trên chu trình (`offCycleSteps === 0`).
- **B4** quét cả `src/core/planner/**` **và** `src/core/agent/**`; yêu cầu "phải import `src/core/constants.ts`" **chỉ áp dụng** cho file thật sự dùng `GRID_W`/`GRID_H`/`START_LENGTH` (tránh đỏ sai).
- **B5** literal `141` (kể cả dạng `score: 141`) bị bắt khi xuất hiện độc lập trong executable code (đã strip comment + string literal); số `12` chỉ bị flag trong ngữ cảnh board (`W/H/width/height/size/board = 12`, `12,12`) vì `12` hợp lệ ở chỗ khác (ví dụ timeout 12 s).

**Hai lỗi thật do lộ ra khi chạy (đã sửa trong bản copy):**
1. Import phải theo convention của repo: từ `tests/unit/` là **`../../src/core/...`** (không phải `../src/core/...`).
2. Khi quét "file có import `constants` không", phải soi **raw source**: module specifier là *string literal* nên bị bỏ khi strip ⇒ kiểm trên code đã strip sẽ đỏ sai mọi file.

> Lưu ý khi copy: nếu `src/core/agent/` chưa tồn tại (mới xong T4, agent đến T5) thì phần quét `agent/` báo **skip tường minh** (`skipped - dir not present`) để CI log hiện rõ phạm vi thực tế của N5 — không được để thành lỗi đỏ.
>
> **Nguyên tắc khi copy**: giữ nguyên **assert**; chỉ đổi *adapter* (tên hàm / chữ ký) nếu Dev-Bot khác tên so với §3.1 của plan. Anchor test tồn tại để **bắt sai lệch**, không để hòa giải sai lệch. Sai lệch thật ⇒ báo Guard-Bot để mở PR riêng sửa `planner.cycle.test.ts` của implementer.


### 2.2 Bản anchor đã copy vào repo (sau T5 — 2026-11-29)

Đúng thời điểm đã chốt ở §13 quy tắc 3 của plan chuẩn: copy **sau T5**, nên `src/core/agent/**` tồn tại và phần quét N5 chạy đủ phạm vi `planner/` + `agent/`.

Bản copy đặt ở `tests/unit/planner.cycle.anchor.test.ts` (PR riêng, nhánh `chore/anchor-test`, không đụng nhánh `feature/phase2-jev` của implementer để tránh non-fast-forward).

**Adapter: KHÔNG cần** — tên hàm và chữ ký khớp §3.1 (`isCycleAligned(state)`, `certifiedCycleMove(state)` nhận `SnakeSource`/`GameState`; `buildCycle(width, height)` có default `GRID_W/GRID_H`). Assert giữ **nguyên vẹn** so với bản đã kiểm chứng ngoài repo.

Chạy trên nhánh `chore/anchor-test` (base = `main` sau khi merge T5, commit `c498b92`):

| Hạng mục | Kết quả |
|---|---|
| `npm run typecheck` | sạch |
| `npm test` | **13 file / 133 test xanh** (12 file / 115 test của implementer + 18 anchor) |
| `npm run build` | OK |
| Anchor riêng | **18/18 xanh**, 2,48 s |

**Mutation check (10 ca) — chạy lại trên implementation thật trong repo:**

| # | Mutation | Kết quả mong đợi | Kết quả thật |
|---|---|---|---|
| M1 | bỏ ô `(0,1)` khỏi đường về của chu trình | đỏ | **5 fail** (N1, N2, N4 × 3 seed) |
| M2 | `certifiedCycleMove` trả sai hướng | đỏ | **4 fail** (N3, N4 × 3 seed) |
| M3 | file mới hardcode `141` / `12` | đỏ | **1 fail** (N5 đúng file đó) |
| M4 | file mới `BOARD_SIZE = 20` | đỏ (luật iv) | **1 fail** (N5) |
| M5 | file mới so sánh `x >= 20` | đỏ (luật iv) | **1 fail** (N5) |
| M6 | file mới dùng `GRID_W` mà không import constants | đỏ | **1 fail** (N5) |
| M7 | file mới `W = 20` | đỏ (luật iv) | **1 fail** (N5) |
| M8 | `141` **chỉ nằm trong comment** | xanh (không báo động giả) | **xanh** ✔ |
| M9 | `12`/`20` ngoài ngữ cảnh board (`RETRY_DELAY_SECONDS = 12`, `TIMEOUT_SECONDS = 20`, `HASH = 12`) | xanh | **xanh** ✔ |
| M10 | file mới trong `src/core/agent/` hardcode `141` | đỏ | **1 fail** (N5) ⇒ chứng minh `agent/` **có** được quét |

Hoàn nguyên ⇒ 18/18 xanh. Kết luận: anchor test **không vacuous** — bắt được cả lỗi thật (M1–M7, M10) lẫn không báo động giả (M8, M9).


---

## 3. Rủi ro còn lại mình sẽ theo dõi khi review

| Rủi ro | Dấu hiệu cần chặn | Nơi kiểm |
|---|---|---|
| Mạng chặn nhịp tick | Ván `force` chậm bất thường, hoặc tick dừng khi API lỗi | §3.5 đã có quy tắc; test phải chứng minh lỗi mạng ⇒ ván vẫn chạy |
| Áp dụng quyết định cũ | Rắn đi sai hướng, 180° | §3.5 "re-validate lúc apply" + FIFO-2 của Phase 1 |
| Rò key | `TYPESAFE_API_KEY` trong `dist/`, trong log, trong response | `scripts/check-secrets.mjs` + grep `dist/` |
| Test gọi mạng thật | Test chạy lâu bất thường / phụ thuộc internet | guard `noNetwork` (CI) |
| Chi phí | `jevCalls` vượt `maxCalls` mà không báo | §3.6 + `__SNAKE_AGENT__.stats` |
| Phá contract Phase 1 | `window.__SNAKE_STATE__` đổi shape, 6 testid cũ đổi hành vi | §3.8 + README §4 |

---

## 4. Nghiệm thu thủ công (Playwright MCP) — của mình, không tự động hoá được

Sau khi có bản build chạy được, mình sẽ tự kiểm tra bằng trình duyệt thật và ghi log kèm PR (**luôn redact** key/`Authorization`/payload):

1. `?mode=planner&tickMs=50` → rắn tự chơi, điểm tăng đều tới 397, `agent-mode=planner`, **`jevCalls = 0`**.
2. `?mode=jev&jev=force&tickMs=50` (key thật) → panel hiển thị `source=jev`, `latencyMs`, `usage`; nhịp tick **không** bị kéo theo latency; đếm `jevCalls` và `vetoes`.
3. `?mode=jev&jev=safe` → thấy `jev-veto` + lý do `breaks-cycle`, ván vẫn 397.
4. Tắt server proxy (hoặc trỏ `JEV_BASE_URL` sai) → game **không đứng**, tự fallback planner.
5. Screenshot các trạng thái trên (lưu vào thư mục bot home, **không** lưu vào repo).

### 4.1 Kết quả nghiệm thu T5 (2026-11-29) — chạy thật sau khi T5 merge (`c498b92`)

Chạy `npm run dev` (Vite) ở nhánh `chore/anchor-test` và kiểm tra bằng **Playwright MCP** (trình duyệt thật, không mock DOM). Vì T6 (proxy) chưa có, mình dựng **stub proxy** bằng `addInitScript` chặn `POST /api/jev/move` và trả payload đúng contract §3.7 của plan — đủ để kiểm tra phía client (agent loop + panel + prefetch + fallback).

**Ảnh lưu ngoài repo** (đúng quy tắc: không commit ảnh vào GitHub): `evidence/planner-mode.png`, `evidence/jev-force-panel.png` trong thư mục bot home.

#### Phần ĐÚNG (không cần sửa)

| Hạng mục | Kết quả đo được |
|---|---|
| `?mode=planner` | `agent-mode=planner`, **`jevCalls=0`**, `errors=0` ✔ |
| Ván offline đủ 397 điểm — chạy **core thật trong trình duyệt** (import `/src/core/**` qua dev server), 3 seed | seed 1 → **397**, seed 42 → **397**, seed 12345 → **397**; `deathReason='filled'`; `offCycle=0`; `missingCertifiedMove=0` ✔ |
| `?mode=jev&jev=auto` khi rắn còn trên chu trình | **0 lần gọi API** ✔ (đúng "auto = certified-first, không tốn tiền") |
| `?mode=jev&jev=safe` | gọi đúng mỗi **20 tick** (`tick=0, 20, …`) ✔ |
| Proxy **chết** (404) | game **không đứng**: vẫn tick đều, tự fallback planner, `errors` tăng; đạt trần `maxCalls=500` ⇒ `budgetExhausted=1` và **vẫn chạy tiếp** ✔ |
| Proxy **chậm 1500 ms** | nhịp tick **9,48/s** so với kỳ vọng 10/s ⇒ latency **không** kéo theo nhịp tick ✔ (§3.5 đạt) |
| Proxy trả action **đảo chiều 180°** | bị client chặn, rắn **vẫn ở trên chu trình** ✔ |
| Panel | đủ 5 testid (`agent-mode`, `agent-decision`, `agent-reason`, `agent-latency`, `agent-detail`); hiện nhãn `(veto)` khi `source='jev-veto'`; `agent-detail` có `tokens=`, `calls=`, `vetoes=`, `budget=`, `errors=` ✔ |

#### Phần LỖI — issue #13 (đã đính chính sau khi có proxy T6 thật)

Ban đầu mình dựng lại bằng **stub proxy** trả payload thủ công. Sau khi **T6 có proxy thật** (PR #12), mình chạy lại **end-to-end** (Vite plugin mount `/api/*` + upstream Jev stub trả đúng format TypeSafe `answers.move.choice` + trình duyệt thật) và **đính chính mức độ**:

| # | Mức | Vấn đề |
|---|---|---|
| **L2** | **Lỗi thật — xác nhận end-to-end** | Bộ đếm `stats.vetoes` chỉ tăng khi `source === 'jev' && !accepted`. Veto thật có `source === 'jev-veto'` (§3.4) ⇒ **`vetoes` luôn = 0**. Với proxy T6 thật (upstream luôn đề xuất nước đi lệch chu trình ⇒ veto mọi lần): `jevCalls=38`, panel hiện `jev-veto / breaks-cycle (veto)` **38 lần**, còn `vetoes=0` ⇒ **mâu thuẫn ngay trên panel**. Thêm: nhánh stale cũng tăng `vetoes` (`candidate.source === 'jev'`) — stale ≠ veto, và bị double-count với `errors`. Test `agent.loop.test.ts` dùng `source:'jev'` nên **xanh nhưng không bắt** được hình dạng payload thật. |
| **L1** | WARN (đã hạ từ BLOCKER) | `applyDecision()` **không** kiểm `candidate.accepted === false` và **không** dùng `candidate.certified`. **Trong luồng production thì an toàn**, vì `server/jevProxy.ts` của T6 **tự certify ở server** (`certifyDecision(state, answer.choice)`) rồi mới trả về ⇒ `action` luôn là nước đi certified an toàn. Đo thật: proxy trả `{action:"right", proposed:"up", accepted:false, source:"jev-veto"}` ⇒ rắn **vẫn trên chu trình**. Nhưng nếu server trả payload **không certified** (server lỗi / bị can thiệp) thì client apply thẳng ⇒ rắn rời chu trình, điểm dừng 0. §3.5 yêu cầu *"luôn re-validate … trước khi apply"*; client hiện chỉ re-validate **legality**, chưa re-validate bằng certifier ⇒ thiếu lớp phòng thủ thứ hai. |

Chi tiết + đề xuất sửa + bằng chứng: **issue #13** (kèm comment đính chính). Lỗi nằm trong `src/core/agent/agent.ts` + `tests/unit/agent.loop.test.ts` (file của Dev-Bot) ⇒ mình **không** tự sửa, theo §13 quy tắc 1 của plan.

#### Phần ĐÚNG đã xác minh thêm với proxy T6 THẬT (không chỉ stub)

| Hạng mục | Kết quả đo được |
|---|---|
| `GET /api/status` | `200 {"jevConfigured":true,"model":"jev-latest","maxCalls":500}` — **không** lộ key ✔ |
| Proxy → upstream (payload đúng format TypeSafe) | `200`, `confidence=0.91`, `usage={input_tokens:512, output_tokens:37}` ✔ |
| `?mode=jev&jev=force` + proxy thật | `jevCalls=38`, rắn **vẫn trên chu trình**, panel: `jev-veto / breaks-cycle (veto)`, `tokens=512+37` ✔ |
| `?mode=jev&jev=safe` + proxy thật | gọi **2 lần** trong ~37 tick (mỗi 20 tick) ✔ |
| `?mode=jev&jev=auto` + proxy thật, rắn còn trên chu trình | **0 lần gọi API** ✔ |
| Upstream chết (network abort) | game **không đứng**: 11,0 tick/s so với 12,5 kỳ vọng, `errors` tăng, vẫn chơi ✔ |
| Budget server (`JEV_MAX_CALLS=3` + `?maxCalls=3`) | `jevCalls=3`, `budgetExhausted=1`, game **vẫn chạy**, rắn vẫn trên chu trình ✔ |
| Key trong response / log | **không** thấy ✔ |

#### Điểm còn treo

- Mục 2 ở trên (panel với **key thật**) vẫn **chưa** kiểm được: máy **không có `TYPESAFE_API_KEY`** ⇒ mình dùng upstream stub (key giả) để dựng đúng đường HTTP. Phần `source=jev` + `usage` + `latencyMs` **đã** kiểm được qua stub; cần chạy lại với key thật ở T8.
- Mục 3 (`jev=safe` vẫn đủ **397 điểm** khi có veto thật): mới kiểm được phần veto **hiện đúng** trên panel. Cần chạy trọn ván 397 điểm ở T7/T8 (với `jev=safe`, mỗi 20 tick có 1 lần veto ⇒ cần xác nhận vẫn đủ 397).

---

## 5. Câu hỏi còn lại (theo §10 của plan chuẩn, mình đồng ý)

1. **E2E Playwright trong CI** — owner "tạm thời chưa quyết" ⇒ hiện để Phase 3; cần nhắc lại khi T8 mở PR.
2. **Trần `maxCalls` mặc định 500/ván** — đã đặt sẵn; owner có muốn đổi (ví dụ 200) không?
3. **Issue GitHub để gắn `Closes #<n>`** — chưa có; owner tạo issue cho Phase 2 hay mở PR trực tiếp từ plan?

## 6. Ngoài phạm vi của tài liệu này

Không đề xuất lại kiến trúc tổng thể, không sửa plan chuẩn, không thêm task mới ngoài D1–D4 (đã hợp nhất) và N1–N5 (đặc tả ở §2).
