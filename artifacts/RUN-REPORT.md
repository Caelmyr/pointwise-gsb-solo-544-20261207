# Creep Cushion 任务实做报告（gsb_solo_544_1）

普通首页已用 `python3 -m http.server 8000` 从 `/workspace` 启动，地址 <http://127.0.0.1:8000/>。
全部 48 个 `node --test` 用例通过（原 30 个基线 + 新增 18 个工作流/防篡改用例）。
本报告中的每个读数都由 `src/` 真实核心计算，并已通过三个 Playwright 浏览器上下文（桌面页 + 两个 390 px iPhone 窄屏页）真实点击执行、下载原档并逐档读回校验。原始下载件在 `artifacts/archives/`，过程截图在 `artifacts/screenshots/`，机读证据在 `artifacts/e2e-observations.json`、`artifacts/manifest.json`。

---

## 1. 先分别真实持一拍：不用垫名当读数

两料在同一旧侧照条件下出发：行程 e=1 mm、内部尺 u=0、瞬时总力 F=(K0+K1)·e−K1·u = 6 N；旧 PNG 由原页 `Old plate · 旧 PNG` 按钮导出为 `artifacts/archives/cushion-old.png`（306×150，Plate 04 同一张侧照），当前板图实拍另存 `screenshots/plate-amber-after-hold.png`、`plate-slate-after-hold.png`。

在原压机上分别 `Seat fresh → Hold one tick`（等价于页面 `First real hold` 面板的真实核心调用），先记旧 u 的瞬时跳力，再持一拍更新 u：

| 垫料 | K0 (N/mm) | K1 (N/mm) | α | 瞬时跳力 jump (N) | 拍后内尺 u (mm) | 真后力 F_end (N) |
|---|---:|---:|---:|---:|---:|---:|
| Amber | 3 | 3 | 9/16 | 6.0000（=6） | 7/16 = **0.4375** | 75/16 = **4.6875** |
| Slate | 1 | 5 | 3/4 | 6.0000（=6） | 1/4 = **0.2500** | 19/4 = **4.7500** |

即：共同的 6 N 瞬时观察之后，**Amber 真后力 4.6875 N、内尺 0.4375 mm；Slate 真后力 4.7500 N、内尺 0.2500 mm**。Amber 因 α 更小（蠕变跟得更快）内尺更大，而 Slate 的末力反而略高——读数全部来自真实 `write(create(material),'hold')` 台账行（见 `amber-first-hold.press-record.json`、`slate-first-hold.press-record.json` 与 `first-hold-comparison.json`）。卸荷负力在核心中真实存在（如 `force('amber',0,1)=-3`，有测试覆盖），页面按有号数原样显示。

## 2. 压程单：Pareto 工单列表与两张实做票

起点是 **Amber 真实持一拍后的共同首档**：台账命令 `['hold']`，状态 e=1、u=7/16（存档 `artifacts/archives/amber-first-hold.press-record.json`，checksum `741e11a8`）。规划器 `src/plan.mjs` 只允许追加 `advance(+2)`、`shim(+1)`、`hold(0)`、`lift(-1)`，每动作一拍；约束全程 1≤e≤5、末态 e=4 且 u≥2.50；默认最多 5 拍、追加过程最大瞬时力 ≤21 N（两个限额在页面可改，`#plan-max-beats` / `#plan-peak`）。

默认限额下共 116 条合法终态路线；按「实际工步数 n」与「全过程最大瞬时力 peak」双目标做非支配筛选，**Pareto 工单恰好 4 张**（页面 `#plan-list` 与 `compression-tickets.json`）：

| Pareto 工单（序列） | 工步数 | 全过程最大瞬时力 (N) | 末 e (mm) | 末 u (mm) | 处置 |
|---|---:|---:|---:|---:|---|
| `advance+shim` 增2→增1 | **2（最短）** | **19.32421875**（4947/256） | 4 | 2.6267089844（10759/4096） | **短工票：实做并跨页交接签封** |
| `advance+hold+shim` 增2→持住→增1 | 3 | **17.4323730469**（71403/4096） | 4 | 2.9814300537（195391/65536） | **低峰长票（先松弛再末步）：实做并跨页交接签封** |
| `advance+hold+hold+shim` | 4 | 16.6875000000（267/16） | 4 | 3.1809616089 | 列表展示 |
| `shim+shim+hold+hold+shim` | 5 | 16.0032150269 | 4 | 3.2493972778 | 列表展示 |

两张实做票的逐拍真实记录（与页面台账、下载原档逐字段一致）：

- **短票 `advance+shim`**：首档 hold（jump 6，u=0.4375，末力 4.6875）→ 增2 到 e=3（jump **16.6875**，u=399/256=1.55859375，末力 13.32421875）→ 增1 到 e=4（jump **19.32421875**，u=10759/4096=2.626708984375，末力 16.119873046875）。2 个追加工步、峰 19.3242≤21、u=2.6267≥2.50。
- **低峰长票 `advance+hold+shim`**：增2 同上 → 在 e=3 持住一拍（jump 13.32421875，u=8967/4096=2.189208984375，末力 11.432373046875）→ 增1 末步（jump **17.4323730469**，u=195391/65536=2.9814300537109375，末力 15.0557098389）。3 个追加工步、峰 17.4324 < 短票 19.3242。

**收紧到 2 拍 / 18 N**（页面 `#plan-tight` 一键设置）：2 拍内唯一能到 e=4 的路线 `advance+shim` 峰值 19.3242>18；另一条 `shim+advance` 虽到 e=4 但 u=9751/4096=2.3806<2.50。故 **0 条合法路线**：页面显示红色锁定横幅，工单列表为空，`#ticket-start` 与 `#ticket-seal` 均禁用，状态明示「保留 Amber 真首档，禁止开工与签封」（截图 `screenshots/04-tight-2-18-locked.png`，观察值见 `e2e-observations.json.tight`）。

### 跨页面真实交接（每张票各走一遍）

1. 桌面普通首页 P1：从同一份真首开 `#ticket-start` 开工，**只真执行一个追加工步**（短票=增2；低峰票=增2），点 `#ticket-save` 下载工单原档：
   - `archives/ticket-short-page1.json`（命令 `['hold','advance']`，前缀 1/2）
   - `archives/ticket-lowpeak-page1.json`（命令 `['hold','advance']`，前缀 1/3）
2. 另一个 **390 px iPhone 窄屏上下文 P2** 打开首页，用 `#ticket-open` 原样读回刚保存的原档（checksum + 全量 replay 通过，状态显示「已执行 1/N，下一步 …」），继续真实执行到末步，点 `#ticket-seal` 签封并保存封件：
   - `archives/ticket-short-sealed.json`（`sealed:true`，末行观测 `shim, 4.0000, 19.3242, 16.1199, 2.6267`）
   - `archives/ticket-lowpeak-sealed.json`（末行 `shim, 4.0000, 17.4324, 15.0557, 2.9814`）
3. 16 个浏览器下载的 JSON 全部用 `src/` 恢复核心复验通过（见 `manifest.json.archiveVerification`）。计划步骤只存在于计划队列，**只有真实点击执行的动作才进入已发生的台账/原档**；恢复时执行前缀必须与计划序列逐拍一致。

## 3. 三个独立定力座：同一短票封件，各两拍

把 `ticket-short-sealed.json`（同一实际完成封件，封件内尺 **u₀=10759/4096=2.626708984375**）经 `#seat-source` 载入，三座各自得到独立副本。力控协议（`src/seat.mjs`，与题面公式逐字一致）：

- 切换力控、外力 S 被实际砝码固定后立即解位移：`e₀=(S+3u)/6`（Amber K0=K1=3）；
- 真算一拍内尺：`u_next = S/3 + (3/4)(u − S/3)`；
- 再用新 u 解真实尺：`e₁=(S+3u_next)/6`，该值即本拍实读尺。
- 签座规则：两拍都实际读到且每个实 e ≤ 1.10 mm 才签座。

| 座（S） | 拍 | 力控瞬时 e₀ (mm) | 拍后 u (mm) | 实尺 r (mm) | 本地读取 |
|---|---|---:|---:|---:|---|
| **Free（S=0 N，无砝码）** | 1 | 1.3133544922 | 1.9700317383 | **0.9850158691**（32277/32768） | 已读 |
|  | 2 | 0.9850158691 | 1.4775238037 | **0.7387619019**（96831/131072） | 已读 → **SIGNED 签座通过** |
| **Weight（S=3 N，固定砝码）** | 1 | 1.8133544922 | 2.2200317383 | **1.6100158691**（52757/32768） | 已读 |
|  | 2 | 1.6100158691 | 1.9150238037 | **1.4575119019**（191039/131072） | 已读 → **REJECTED：两尺均 >1.10，拒签** |
| **Covered（S=0 N，尺面罩盖）** | 1 | 1.3133544922 | 1.9700317383 | **0.9850158691** | 已读并保存首拍档 |
|  | 2 | 0.9850158691 | 1.4775238037 | 内部真算 0.7387619019，但**实尺被盖住 → r₂=null，末读留空·待补** | 动作真实执行、读数缺测 → **PENDING_COVERED，不签座** |

执行与交接方式与题面一致：P2 窄屏（390 px）上逐座真实执行第一拍并保存 `seat-<座>-beat1.json`；P3 **另一个全新 390 px 手机上下文**用 `#seat-open` 把三个首拍档逐个「原样读回」（读回 r₁ 分别为 0.9850 / 1.6100 / 0.9850，与首拍一致），再真实执行第二拍、点签座（Free 签座成功卡片变绿；Weight 记录拒签；Covered 记录待补），并导出 `seat-<座>-final.json`、`seat-<座>-export.json`、三座汇总 `seat-bundle.json` 与 `seat-records.csv`。导出包含每座**两个实际尺或缺读**、**当地定力 S**、**动作台账**与**接台结论**（机读版见 `artifacts/seat-exports.json`，浏览器导出版 `artifacts/archives/seat-bundle.json`，两者数值/结论经脚本比对完全一致）。

## 4. 低峰长票为什么可能反而过不了短尺（Free 座第一拍对照）

把低峰长票 `advance+hold+shim` 的**实际签封件**（u₀=2.9814300537）载入同一 Free 座，只做第一拍，用真实局部读数对照短票封件（`screenshots/07-free-comparison-lowpeak.png`，机读见 `seat-exports.json.comparison`）：

| Free 座第一拍封件来源 | 封件 u₀ | 力控瞬时 e | 一拍后 u₁ | 拍后实尺 e₁ | 对 1.10 mm 短尺 |
|---|---:|---:|---:|---:|---|
| 短工票 `advance+shim`（压机峰 19.3242 N） | 2.6267089844 | 1.3133544922 | 1.9700317383 | **0.9850158691**（32277/32768） | ✅ 通过 |
| 低峰长票 `advance+hold+shim`（压机峰 17.4324 N） | 2.9814300537 | 1.4907150269 | 2.2360725403 | **1.1180362701**（586173/524288） | ❌ 超出 0.0180 mm |

机理：低峰工序在末步前插入的那个「持住」松弛拍，虽然把末步瞬时峰从 19.3242 降到 17.4324 N，却让内部尺 u 在 e=3 处继续蠕变（封件残留 u 由 2.6267 抬到 2.9814）。在 S=0 的 Free 座上，一拍后实尺 `e₁=(3·u_next)/6`，而 `u_next=(3/4)u₀`，故 `e₁=0.375·u₀`：短票 0.375×2.6267=0.9850 mm 过尺，低峰长票 0.375×2.9814=**1.1180 mm** 恰好越过 1.10 mm 短尺。**压机峰值更低 ≠ 座上短尺合格**——降峰是以更高残留内尺为代价的。

## 5. 换座名 / 伪改尺 / 罩读补数：重算校验也一律拒绝

档案不是只信 checksum：恢复时用规范座位身份（`seatId` 绑定固定 S）、从封件命令全量 replay 压机历史、并按题面公式逐拍重算全部字段做严格比对；Covered 第二拍的规范读数恒为 `null`。

- 核心层 6 组攻击（`artifacts/tamper-rejections.json`，攻击者均重算了 checksum）全部拒绝：
  1. Free 终档 `seatId` 改成 `weight`（S 仍 0）→ `Seat force does not match the fixed local fixture (seat rename rejected)`；
  2. 加 `seatName:"Renamed-Free"` 并重新哈希 → `unknown field "seatName": ... changing or renaming the seat is rejected`；
  3. 把首拍已读尺伪改为 0.99 并重算 → `Seat reading disagrees ... (eReal)`；
  4. 把 Covered 第二空填成「物理重算的真值」0.7387619 并重算 → `Covered second ruler is physically hidden: the blank reading must stay empty and pending`；
  5. 工单前缀改成非法序列 `['advance','hold']` → `Executed actions do not match the planned ticket sequence`；
  6. 伪改工单末跳力 jump=18 并重算 → `Ticket readings disagree with the real press history`。
- 浏览器 UI 层用真实文件输入逐一点开 `artifacts/tamper/tamper-*.json`（`tamper/ui-tamper-results.json` + `screenshots/tamper-*.png`）：6/6 显示「读回被拒」，且伪造读数没有进入任何座位卡片。
- 原有的 `archive.mjs` 防篡改测试（改读数重哈希、换料重哈希）与 30 个基线测试保持通过。

## 6. 原页能力全部保留

原页的旧 PNG 导出（`#legacy`）、当前板图实拍导出（`#frame`，canvas 按真实 travel 重绘）、动作台账表格（`#rows`）、CSV（`#table`）、Save record（`#save`，`creep-cushion/press/1` + FNV checksum + replay 校验）、Open 原档读回（`#open`）以及原 Load-seat gauge（`#pan/#measure/#receiver`，收在 `Original load-seat gauge` 折叠区）均原样保留并继续工作；统一读回路由 `openArchiveFile` 同时识别 press / ticket-case / seat 三种标记。

## 7. 代码与验证

新增：`src/plan.mjs`（工单枚举/Pareto/指定票）、`src/seat.mjs`（力控两座拍引擎、座档编码与严格恢复、三座汇总、对照）、`src/case.mjs`（工单案例档、签封、跨页前缀恢复）、`test/workflow.test.mjs`（18 个新测试）、`tools/`（可复跑的 Playwright 三页流程与报告生成脚本）、`artifacts/`（全部实做证据）。修改：`index.html`（新增首拍比较、压程单、三座工作台与对照面板，保留全部原 id）、`src/ui.mjs`（接线新工作台与统一档案路由）、`style.css`（响应式新面板，390 px 单栏可用）。未改动 `press/stock/journal/orders/weigh/archive/plate` 核心语义。

复现：

```bash
cd /workspace
npm test                 # 48/48 pass
python3 -m http.server 8000   # 本次任务要求的普通首页（当前已在后台运行）
# 浏览器实做（可选，需本机 Playwright + 自带 Chromium）：
PYTHONPATH=/opt/pointwise-env/site-packages \
PLAYWRIGHT_BROWSERS_PATH=/opt/pointwise-env/browsers \
python3 tools/e2e.py     # 重新执行三上下文全流程并刷新 artifacts/archives
node tools/generate-reports.mjs
node tools/make-tamper-files.mjs && \
PYTHONPATH=/opt/pointwise-env/site-packages PLAYWRIGHT_BROWSERS_PATH=/opt/pointwise-env/browsers python3 tools/tamper_e2e.py
```

`artifacts/manifest.json` 列出每个证据文件的字节数与 sha256、16 个下载档案的复验结论、浏览器汇总与核心汇总一致性、全部篡改用例拒绝结论。
