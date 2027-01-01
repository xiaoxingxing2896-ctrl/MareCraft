# MareCraft 测试报告

> 本文件按阶段追加实际测试结果。Phase 1–3 记录见下；Phase 4–7 完成后继续补充，最终报告在 Phase 8 收口。  
> 测试日期：2027-01-01（Asia/Shanghai）  
> 环境：Windows、Node.js v26.14.0、npm 11.21.3、Astro 7.4.4、`@astrojs/cloudflare` 14.4.11、Wrangler 4.177.0、Playwright 1.66.1、Microsoft Edge（`channel: msedge`）  
> 应用：本地 Cloudflare Worker 预览（`astro preview`）+ 本地 D1；`TEST_MODE=true`。

## 1. 测试范围与边界

- 本报告当前覆盖 Phase 1 基础设施/认证 MVP、Phase 2 门户页面与 Phase 3 地图/标注系统，不包含 Phase 4–6 尚未实现的业务页面。
- 测试账号：`owner@test.local`（owner）、`admin@test.local`（admin）、`user@test.local`（user）；测试密码由 `TEST_INIT_PASSWORD` 提供，本次采用文档默认值 `McMapTest123`。
- 测试数据库：`.wrangler/state` 中的本地 D1；通过 `wrangler d1 migrations apply DB --local` 建表，通过种子脚本写入账号。
- 测试站点只在本地 HTTP 启动，未部署到 Cloudflare；**本报告不包含线上部署、真实邮件或 HTTPS/Secure Cookie 的实际验证**。
- 未运行旧仓库的实现或测试；Phase 0 的审计结论见 `PROJECT_AUDIT.md`。

## 2. 执行命令

| 命令 | 作用 | 结果 |
|---|---|---|
| `npm install` | 安装锁定依赖（382 个包） | 成功 |
| `npm run check` | Astro/TypeScript 检查（37 个文件） | 0 errors、0 warnings、0 hints |
| `npm run build` | Astro 构建 Cloudflare Worker 产物 | 成功（server 构建完成） |
| `npm run db:migrate:local` | 应用 D1 初始迁移 `0001_initial.sql` | 25 条语句执行成功，1 个 migration 已应用 |
| `npm run db:seed:test` | 写入三个测试账号 | 成功 |
| `npm test` | Vitest 单元/逻辑测试 | 6 passed / 6 |
| `npx playwright test` | 已有本地预览上的 API + 浏览器测试 | 12 passed / 12 |
| `npm run test:e2e` | 干净流程：build → migrate → seed → Playwright | 12 passed / 12（47.4s） |
| `npm run dev`（临时端口 4322） | 验证 Astro 开发服务器可启动 | 启动约 92 秒后可用；`/api/health` 200 |

说明：`npm run test:e2e` 的 Playwright 配置会在 127.0.0.1:4321 启动预览 Worker；测试完成后由 Playwright 关闭。测试会话会重置三个种子账号的密码和会话。

## 3. 单元/逻辑测试（Vitest）

文件：`tests/unit/auth.test.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 证据 | 结论 |
|---|---|---|---|---|---|---|
| U1 | 不涉及账号 | 对密码 `McMapTest123` 执行 PBKDF2 哈希并验证 | 哈希不包含明文；正确密码返回 true；错误密码返回 false | 符合 | `npm test`：3 个 password hashing 用例通过 | 通过 |
| U2 | 不涉及账号 | 同一密码连续哈希两次 | 因随机盐而不同 | 符合 | Vitest 输出 | 通过 |
| U3 | 不涉及账号 | 用明文/非法格式字符串验证 | 返回 false，不抛异常 | 符合 | Vitest 输出 | 通过 |
| U4 | 不涉及账号 | 邮箱规范化与格式校验 | 去空格+转小写；非法邮箱拒绝 | 符合 | Vitest 输出 | 通过 |
| U5 | 不涉及账号 | 用户名格式校验 | 文档中的 `test_owner`、中文名通过；过短拒绝 | 符合 | Vitest 输出 | 通过 |
| U6 | 不涉及账号 | 密码策略 | 大小写+数字通过；缺项被拒 | 符合 | Vitest 输出 | 通过 |

## 4. API 测试（Playwright request）

文件：`tests/e2e/auth.api.spec.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 状态码/证据 | 结论 |
|---|---|---|---|---|---|---|
| A1 | 不涉及 | `GET /api/health` | 200；数据库 ok；testMode=true | 符合 | 200；`{status:"ok",database:"ok",testMode:true}` | 通过 |
| A2 | owner/admin/user | 依次以三个种子账号 POST `/api/auth/login`，再 GET `/api/auth/me` | 均 200；角色分别为 owner/admin/user | 符合 | 200；cookie 会话下 `/me` 返回对应角色 | 通过 |
| A3 | user | 登录后检查 `Set-Cookie`，再 GET `/api/auth/me` | Cookie 为 HttpOnly、SameSite=Lax、Path=/；后续请求保持身份 | 符合 | 200；`mc_session=…; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax` | 通过 |
| A4 | 未登录 | 直接 GET `/api/auth/me` | 401；错误码 unauthorized | 符合 | 401；`{"error":{"code":"unauthorized",...}}` | 通过 |
| A5 | 不涉及 | 使用错误密码登录，然后 GET `/api/auth/me` | 401；不创建会话 | 符合 | 401 invalid_credentials；随后 `/me` 401 | 通过 |
| A6 | 新注册 user | 弱密码注册；合法注册；重复邮箱注册；新账号登录 | 422 + password 字段；201；409 email_taken；登录 200 | 符合 | 422 / 201 / 409 / 200 | 通过 |
| A7 | owner | 登录；无 CSRF 退出；有 CSRF 退出；再 GET `/me` | 无 CSRF 403；有 CSRF 200；之后 401 | 符合 | 403 / 200 / 401 | 通过 |

## 5. 浏览器测试（Playwright + Edge）

文件：`tests/e2e/site.ui.spec.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 证据 | 结论 |
|---|---|---|---|---|---|---|
| B1 | 游客 | 打开 `/` | HTTP 200；中文语言；h1；主导航含地图/Wiki；显示 TEST MODE | 符合 | Playwright 4.0s 用例通过 | 通过 |
| B2 | 游客 | 打开主题菜单 → 深色 → reload → 系统 | `data-theme="dark"` 在刷新后保持；系统模式移除属性并写 `mc_theme=system` | 符合 | Playwright 8.5s 用例通过 | 通过 |
| B3 | owner | 通过原生表单登录 → 刷新 → 退出 → 再访问 `/account` | 登录后到 `/account`；Cookie 存在且 HttpOnly/SameSite=Lax；刷新仍登录；退出后跳回首页；`/account` 跳转登录 | 符合 | Playwright 6.9s；实际观察 cookie 属性 | 通过 |
| B4 | 游客/移动视口 | 390×844 打开移动菜单 | 主导航隐藏；折叠菜单出现；Wiki 链接和主题工具可见 | 符合 | Playwright 2.3s 用例通过 | 通过 |
| B5 | 游客 | 访问不存在路由 | HTTP 404；显示“没有路标”；提供返回首页 | 符合 | Playwright 2.3s 用例通过 | 通过 |

截图（Phase 1 基线，仅保留在本机工作区 `reports/phase-1/`，不进入 Git 提交）：

- `reports/phase-1/home-light.png`
- `reports/phase-1/home-dark.png`
- `reports/phase-1/home-mobile.png`

## 6. 手工冒烟记录（补充）

以下是在本地预览 Worker 上用 `curl.exe`/Node 执行的快速冒烟，不替代自动化测试：

| 项目 | 证据/结果 |
|---|---|
| 健康检查 | `GET /api/health` → 200；`testMode:true` |
| 原生表单登录（owner） | `POST /api/auth/login`（form + Accept: text/html）→ 303 `/account`，`Set-Cookie: mc_session=…; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax` |
| 账户页 | 带 Cookie GET `/account` → 200；包含“账户中心”、`test_owner`、“退出登录” |
| 退出后状态 | 退出 → 200；随后 `/api/auth/me` → 401 |
| 新账号注册/登录 | 201 注册；表单登录 → 303 `/account`；错误密码 → 303 回登录并带错误码 |
| 主题切换 | `POST /theme`（dark）→ 303 `/`；`Set-Cookie: mc_theme=dark; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax`；带该 Cookie 的首页包含 `data-theme="dark"` |
| 安全头 | 页面/API 响应含 CSP、X-Frame-Options、X-Content-Type-Options、Referrer-Policy、Permissions-Policy；HTML 带 `cache-control: private, no-store` |
| 404 | `/does-not-exist` → 404 |

## 7. 尚未验证/明确限制

1. **Secure Cookie**：本地 HTTP 下浏览器不会出现 Secure 标志；实现按 HTTPS 请求启用 Secure，但需要在 HTTPS 的 Cloudflare 测试站上再次验证。本轮不把这一项写成已通过。
2. **Cloudflare 实际部署**：未执行远程 `wrangler deploy`、未创建远程 D1/R2、未验证真实域名与 HTTPS（D-07 B：线上测试站后置）。
3. **真实邮件**：邮箱验证码、找回密码、重发、真实 provider 发信尚未实现（Phase 6）；测试模式固定验证码也尚未完整接入。
4. **限流/防爆破**：Phase 1 只做了密码哈希和基础校验，登录限流未实现。
5. **地图/上传/并发业务**：尚无地图、瓦片、帖子、Wiki、交通实现；相关上传限制、并发、XSS 与权限测试必须等对应阶段真实实现后再执行，不能以 Phase 1 结果代替。
6. **完整键盘/读屏/对比度审计**：当前有基础无障碍实现和移动端截图，但尚未做完整自动化 axe/读屏或人工键盘全流程验收。
7. **服务重启持久化**：D1 数据写入已验证，但“关闭并重新启动所有进程后仍存在”的专项测试待后续阶段补充。
8. **开发服务器启动时间**：本机 `astro dev` 首次优化约 92 秒才可用；功能可用，但会在验收文档中说明等待/改用 `npm run preview`。

## 8. Phase 1 结论

Phase 1 的**基础设施与认证 MVP 已完成本地实际测试**：Vitest 6/6、Playwright 12/12、Astro check 0 errors、Worker 构建成功。  
未完成的 Phase 2–6 功能、Secure/HTTPS/Cloudflare 线上验证、真实邮件与限流当时均未被标记为已完成。随后进入 Phase 2。

## 9. Phase 2（门户页面）

测试日期与 Phase 1 相同。新增范围：首页、服务器介绍、特别鸣谢、空状态/待补充提示、导航/页脚完整化、配置驱动的站点信息，以及内容页不加载客户端脚本。

### 9.1 执行结果

| 命令 | 结果 |
|---|---|
| `npm run check` | 48 个文件，0 errors、0 warnings、0 hints |
| `npm test` | 2 个测试文件，8/8 通过（新增 2 个感谢名单分组测试） |
| `npm run test:e2e` | 16/16 通过，55.4s；包含 build、D1 migration、seed 与 Playwright 预览 |
| `npm run build` | 成功（由 `npm run test:e2e` 内部执行） |

### 9.2 新增测试

文件：`tests/unit/thanks.test.ts`、`tests/e2e/portal.ui.spec.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 证据 | 结论 |
|---|---|---|---|---|---|---|
| U7 | 不涉及账号 | 打乱 A/B/C 与组内顺序后调用 `groupThanksMembers` | 按首字母 A-Z 分组，组内按名称排序 | 符合 | Vitest：thanks grouping 2/2 | 通过 |
| U8 | 不涉及账号 | 用 Z/A/M 输入验证不按输入顺序 | 输出 A/M/Z | 符合 | Vitest 输出 | 通过 |
| P2-1 | 游客 | 打开 `/`，检查服务器特色、四扇入口、近期建设、服务器信息、CTA | 200；3 张玩法示例卡、4 个入口卡、待补充字段；不出现“Phase 1”内部文案；CTA 指向 `/map`、`/about` | 符合 | Playwright 4.2s 用例；页面截图（本地） | 通过 |
| P2-2 | 游客 | 打开 `/about` | 200；横幅明确写“非服务器实拍”；3 张 DEMO 玩法卡；地址/版本字段显示待补充；GitHub 项目仓库链接正确 | 符合 | Playwright 4.2s 用例 | 通过 |
| P2-3 | 游客 | 打开 `/thanks` | 200；显示 DEMO 名单说明；首字母排序；12 个示例成员；3 个开源项目致谢卡（mc-map-server、RyuChan、Wan's Mcweb） | 符合 | Playwright 3.1s 用例 | 通过 |
| P2-4 | 游客 | 请求 `/`、`/about`、`/thanks` 的 HTML | 页面不包含 `<script>` 标签、不加载 unpkg/jsdelivr 外部脚本 | 符合 | Playwright 1.8s 用例 | 通过 |

### 9.3 视觉证据（本机，不进入 Git）

- `reports/phase-2/home-dark.png`
- `reports/phase-2/about-dark.png`
- `reports/phase-2/thanks-dark.png`
- `reports/phase-2/about-mobile.png`
- `reports/phase-2/thanks-mobile.png`

截图包含测试模式横幅与 DEMO 标注；这些截图仅保存在本机验收目录。

### 9.4 Phase 2 的边界

- 玩法卡片与成员名单是明确标注的示例数据，不代表真实服务器玩法或成员；
- 服务器地址、版本、加入链接仍为“待补充”；关于页横幅是品牌示例视觉，明确标注非服务器实拍；
- 首页“近期建设”目前展示空状态，真实帖子列表要等 Phase 4 的帖子/相册实现后再做有内容的验证；
- 地图、社区、交通、Wiki 页面仍是明确标注的建设中占位页，未冒充完成。

## 10. Phase 3（地图与标注）

测试日期：2027-01-01。新增范围：三维度地图、Leaflet 按视口加载、有效瓦片与覆盖层优先、七类标注、公开/私有权限、标注 CRUD API、CSRF、R2 瓦片读取与缓存、标注筛选/搜索、坐标跳转/光标坐标/中心读数、列表与地图双向高亮、DEMO 地图种子。

### 10.1 执行结果

| 命令 | 结果 |
|---|---|
| `npm run check` | 59 个文件，0 errors、0 warnings、0 hints；包含 `astro check` 与独立的客户端 `tsc -p tsconfig.client.json --noEmit` |
| `npm test` | 3 个测试文件，15/15 通过（新增 7 个标注校验测试） |
| `npm run db:seed:demo` | 生成并上传 15 张 1024×1024 DEMO PNG 到本地 R2；写入 12 条 DEMO 标注（11 公开、1 私有） |
| `npm run test:e2e` | 22/22 通过，1.1m；流程为 build → migrate → seed-test → seed-demo → Playwright |
| `npm run build` | 成功（由 `npm run test:e2e` 在干净流程中执行） |

### 10.2 新增测试与证据

文件：`tests/unit/markers.test.ts`、`tests/e2e/map.api.spec.ts`、`tests/e2e/map.ui.spec.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 证据 | 结论 |
|---|---|---|---|---|---|---|
| U9 | 不涉及账号 | 传入合法标注字段、首尾空格与 4 字符图标 | 字段被 trim，图标截断为 3 个字符，新标注 isDemo=false | 符合 | Vitest markers 7/7 | 通过 |
| U10 | 不涉及账号 | X/Z 使用数字字符串、整数 | 接受并转为整数；1.5、`abc`、`1e3`、超出安全整数均拒绝 | 符合 | Vitest | 通过 |
| U11 | 不涉及账号 | 空标题、超长标题/描述、未知维度/类别 | 返回对应字段错误且没有 value | 符合 | Vitest | 通过 |
| U12 | 不涉及账号 | `isPublic` 传字符串、缺省、布尔值 | 非布尔拒绝；缺省为新标注默认公开 | 符合 | Vitest | 通过 |
| U13 | 不涉及账号 | 图标含控制字符、4 个 emoji | 清理控制字符并按 3 个字符截断 | 符合 | Vitest | 通过 |
| U14 | 不涉及账号 | 仅更新 title，并尝试从输入传 isDemo | 保留原坐标/类别/描述/图标/公开状态；isDemo 只取数据库既有值 | 符合 | Vitest | 通过 |
| P3-API1 | 游客 | 请求主世界瓦片清单、读取有效瓦片图片并带 If-None-Match 复取；请求非法维度/不存在瓦片 | 清单 4 张有效瓦片；原点只返回 overlay，其他坐标保留 base；PNG 正确、长缓存/ETag；条件请求 304；非法维度 400、缺失 404 | 符合 | Playwright `map.api.spec.ts` 第 1 项 | 通过 |
| P3-API2 | 游客、user、admin、owner | 分别读取主世界标注与 user 的私有标注 | 游客 5 条公开、私有 404；user 看到自己的私有且仅该条可编辑；admin/owner 看到全部且可管理 | 符合 | Playwright 第 2 项 | 通过 |
| P3-API3 | user（另有 guest/admin 对照） | 缺 CSRF 新建、非法字段、正常新建、普通用户改他人标注、缺/错 CSRF 改删、改为私有、删除 | 403/422/201 正确；新标注 isDemo=false；改他人公开标注 403；缺/错 CSRF 403；改为私有后游客 404、admin 200；删除后 404 | 符合 | Playwright 第 3 项，测试数据已清理 | 通过 |
| P3-API4 | admin 创建私有、user/guest 访问、guest 未登录写入 | 读取/修改/删除他人私有标注与未登录写操作 | 普通用户与游客均 404；未登录写 401；admin 可读取/删除，测试数据已清理 | 符合 | Playwright 第 4 项 | 通过 |
| P3-UI1 | 游客 | 打开 `/map`，切换三维度，检查瓦片/标注、搜索、类别、公开/私有筛选、光标、负数坐标跳转、中心读数、重置、缩放/放大后的视口瓦片、列表→地图和地图→列表高亮 | 主世界 4 张有效瓦片（3 base + 1 overlay）、5 条公开标注；下界 3 条；搜索/筛选同步；坐标和中心读数正确；放大后只保留 1 张视口内 overlay；高亮与弹窗正确 | 符合 | Playwright `map.ui.spec.ts` 第 1 项；本地截图 | 通过 |
| P3-UI2 | user | 登录后检查“仅我的”和私有筛选，新增公开标注，编辑为私有并改标题/Z，再删除 | 初始可见 6 条（含自己的私有）；新增行 owner=test_user、isDemo=0、图标正确；编辑后 private=0 且私有筛选可见；删除后行消失 | 符合 | Playwright 第 2 项；测试数据已清理 | 通过 |

### 10.3 视觉证据（本机，不进入 Git）

- `reports/phase-3/map-light.png`
- `reports/phase-3/map-dark.png`
- `reports/phase-3/map-mobile.png`

截图包含 TEST MODE 横幅、DEMO 地图/标注与当前站点健康读数，只保存在本机验收目录。

### 10.4 Phase 3 的边界

- 地图瓦片和 12 条标注都是脚本生成的 DEMO 数据（标题/说明/徽标明确标注），不代表服务器真实地形、建筑或成员信息。
- 自动化已验证可见缩放按钮、放大后只保留视口内有效瓦片、鼠标光标坐标、键盘可用的坐标跳转与中心读数；**真实触屏双指缩放/拖动的物理设备验证尚未执行**，因此 MAP-05 保持“待测试”。
- 覆盖层优先读取规则已验证；正式的瓦片上传/替换/删除管理台、PNG 结构/尺寸/8MB 校验、并发 ETag 冲突与层选择删除属于 Phase 6，尚未实现。
- 本轮未部署 Cloudflare、未验证真实 D1/R2 远程资源、未接入 Minecraft 游戏服状态来源；站点健康显示的是真实 `/api/health` 站点+数据库结果，不是游戏服在线状态。

## 11. 当前结论

截至 Phase 3：Vitest 15/15、Playwright 22/22、Astro/客户端 TypeScript check 0 errors、Worker 构建成功。  
Phase 1 认证 MVP、Phase 2 门户页面与 Phase 3 地图/标注系统已本地实测；Phase 4 及之后的功能、触屏设备专项、Secure 本地不可见项、Cloudflare 线上部署、真实邮件/限流与游戏服状态仍未完成或未验证。
