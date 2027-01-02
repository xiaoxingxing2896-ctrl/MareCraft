# MareCraft 测试报告

> 本文件按阶段追加实际测试结果。Phase 1–8 记录见下，最终交付索引与未验证边界已列入。  
> 测试日期：2027-01-01（Asia/Shanghai）  
> 环境：Windows、Node.js v26.14.0、npm 11.21.3、Astro 7.5.8、`@astrojs/cloudflare` 14.4.11、Wrangler 4.177.0、Playwright 1.66.1、Microsoft Edge（`channel: msedge`）  
> 应用：本地 Cloudflare Worker 预览（`astro preview`）+ 本地 D1；`TEST_MODE=true`。

## 1. 测试范围与边界

- 本报告当前覆盖 Phase 1 基础设施/认证 MVP、Phase 2 门户页面、Phase 3 地图/标注、Phase 4 社区/图片/交通、Phase 5 Wiki/CMS、Phase 6 账户/角色/瓦片管理与 Phase 7 综合验收；真实邮件投递、HTTPS/边缘压缩、生产远程预检与 Cloudflare 线上站点仍未验证（D-07 B）。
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

## 11. Phase 4（社区、图片与地狱交通）

测试日期：2027-01-01。新增范围：公开图文流/分页/详情/新建/编辑/删除；作者、admin、owner 管理权限；单图单请求上传；PNG/JPEG/WebP 严格解析；标题/正文和图片上限；R2 清理与缓存；XSS/CSRF；响应式网格与灯箱；9 条 DEMO 线路交通查看器、站点详情/高亮/缩放平移/键盘；维护模式节点编辑、D1 版本冲突和 JSON/SVG/PNG 导出。

### 11.1 执行结果

| 命令/操作 | 结果 |
|---|---|
| `npm run check` | 83 个文件，0 errors、0 warnings、0 hints；包含独立客户端 TypeScript 检查 |
| `npm test` | 6 个测试文件，26/26 通过；新增帖子校验 4 项、图片解析 4 项、交通校验/渲染 3 项 |
| `npm run db:seed:demo` | 15 张地图瓦片、12 条标注、9 条 DEMO 交通线路/23 个站点；交通文档写入 D1 版本 v1 |
| `npm run test:e2e` | 34/34 通过，2.4m；包含 build → migrate → seed-test → seed-demo → Playwright |
| `npm run build` | 成功；小脚本保持外部模块，严格 CSP 下无内联脚本拦截 |

### 11.2 新增测试与证据

文件：`tests/unit/post-validation.test.ts`、`tests/unit/image.test.ts`、`tests/unit/transit.test.ts`、`tests/e2e/posts.api.spec.ts`、`tests/e2e/posts.ui.spec.ts`、`tests/e2e/transit.api.spec.ts`、`tests/e2e/transit.ui.spec.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 结论 |
|---|---|---|---|---|---|
| U15–U18 | 不涉及账号 | 帖子标题 80/81、正文 5000/5001、空/类型错误、部分更新与分页参数 | 边界正确；类型错误和超限返回字段错误 | 符合 | 通过 |
| U19–U22 | 不涉及账号 | 读取真实 PNG/JPEG/WebP 尺寸；修改 CRC、截断、空、0 尺寸、错误 RIFF/VP8 签名、超大字节 | 合法格式取到宽高；空/截断/畸形/0 尺寸/超大全部拒绝 | 符合 | 通过 |
| U23–U25 | 不涉及账号 | 9 条 DEMO 线路校验；孤立站点/过短线路/重复站点/非法颜色/越界；SVG 名称转义 | DEMO 通过校验；非法数据拒绝；SVG 输出转义且带 DEMO 标记 | 符合 | 通过 |
| P4-API1 | 游客、user | 游客发帖；缺 CSRF；标题/正文超限；两张图同请求；伪造 PNG、SVG、超大文件；真实 PNG/JPEG/WebP | 游客 401、缺 CSRF 403、字段错误 422；伪造 SVG/超限/多图拒绝；合法三格式 201 并返回 32×24 | 符合 | 通过 |
| P4-API2 | user、admin、owner | 跨用户编辑/删除/删图；admin 和 owner 管理；版本递增；缺 CSRF；PATCH 非法文本 | 普通用户 403；admin/owner 200；版本递增；缺 CSRF 403；非法 422 | 符合 | 通过 |
| P4-API3 | user、游客 | 连续追加 12 张、第 13 张、两张同请求、删一图、再追加、删帖 | 第 13 张 422；单图规则 422；删除后剩余 11，再追加回到 12；删帖后帖子与所有图片 URL 404 | 符合 | 通过 |
| P4-UI1 | 游客 | `/history` 列表、7 篇分页、最新在前、深链接第 2 页、列表 HTML 不含 script、含 script/img 的用户文本 | 6 篇/第 1 页、第 2 页最深旧记录、无脚本、XSS 文本按纯文本显示、无 alert | 符合 | 通过 |
| P4-UI2 | user | 上传伪 PNG 失败后检查标题/正文/文件与预览仍在；更换真 PNG 创建；详情 XSS；灯箱打开/关闭 | 失败保留输入并显示错误；创建成功；文本不执行；灯箱 1/1 打开并关闭 | 符合 | 通过 |
| P4-UI3 | user | 编辑标题/正文并保存；追加 JPEG；详情灯箱 1/2→2/2→1/2；删一张图；整帖删除 | 保存版本递增；追加成功；切换/关闭正确；删图旧 URL 404；删帖后剩余图片 URL 与帖子 API 404 | 符合 | 通过 |
| P4-UI4 | user、390px 视口 | 窄屏打开灯箱、切换下一张、关闭；检查灯箱宽度 | 灯箱宽度不超过 390px，切换/关闭控件可用 | 符合 | 通过 |
| P4-TAPI1 | 游客、user、admin | GET 交通文档；游客/user/缺 CSRF 写；非法版本；移除仍被引用站点 | GET 200、9 线/23 站/DEMO；写 401/403；非法 422；数据未变 | 符合 | 通过 |
| P4-TAPI2 | admin、owner、游客 | admin 保存改名和坐标；public 读取；owner 用旧版本保存；owner 用最新版本恢复 | version+1、updatedBy=test_admin；旧版本 409 currentVersion 正确；owner 恢复成功 | 符合 | 通过 |
| P4-TUI1 | 游客、user | 9 线/23 站/4 图例；站点详情、换乘/支线/未开放；悬停与选中线路高亮；缩放按钮、滚轮、鼠标拖动、键盘平移/缩放、复位；普通 user `?edit=1` | 公开页无编辑入口；中央枢纽 5 条高亮/4 条淡化；北门 3 条高亮；缩放/平移/复位/键盘正确；user 无维护编辑器 | 符合 | 通过 |
| P4-TUI2 | admin | 维护模式新增节点、改名、删除、撤销、拖动节点；保存；外部账号制造新版本后再次保存 | 节点可增删/拖动/撤销；保存版本 +1 且 D1 含新节点、线路引用和坐标；陈旧保存显示冲突与服务器版本；未保存编辑保留 | 符合 | 通过 |
| P4-TUI3 | admin | 新增并改名节点但不保存，导出 JSON、SVG、PNG | JSON 含新节点；SVG 含新节点/9 号线/DEMO/viewBox；PNG 签名正确，尺寸 2000×1360 | 符合 | 通过 |

### 11.3 上传、删除与缓存的细节证据

- 图片读取接口在每次请求时先查 D1 图片记录，再读 R2；记录删除后返回 404。测试使用 Playwright `APIRequestContext` 和新建请求访问旧 URL，确认删图/删帖后返回 404。
- 帖子图片响应为 `Cache-Control: public, max-age=86400, stale-while-revalidate=0` 并带 ETag/304。**服务端删除后，新的请求立即 404；已经被浏览器缓存的副本可能保留到 24h 过期**；要立即验证应使用新浏览器上下文、禁用缓存或 `APIRequestContext`。该边界已写入设计系统与状态表。
- R2 删除按对象重试 2 次，并记录失败 key/attempt；整帖删除若部分失败，会删除成功对象的 D1 行、保留失败对象及其记录并返回 500 供重试；该故障分支只做了代码审查，**未做 R2 故障注入**。

### 11.4 视觉证据（本机，不进入 Git）

- `reports/phase-4/community-feed.png`
- `reports/phase-4/community-detail.png`
- `reports/phase-4/transit-viewer.png`
- `reports/phase-4/transit-editor.png`

### 11.5 Phase 4 的边界

- 社区测试生成的真实测试帖子与图片都在测试结束时清理；地图/交通仍是明确 DEMO 示例，不代表真实服务器内容。
- 灯箱与社区上传/编辑器脚本按页加载；免费/公开列表页仍保持 0 JS。
- 交通触屏双指手势代码已实现，但只在桌面浏览器用鼠标/键盘/滚轮验证；未做真实触屏设备专项。
- R2 故障注入、异常网络下的大文件上传中断、真实邮件/限流、Secure Cookie HTTPS、Cloudflare 线上部署均未验证。

## 13. Phase 5（Wiki 与 CMS）

测试日期：2027-01-01。新增范围：6 栏目/30 页 DEMO Wiki、服务端目录树与面包屑、移动目录、服务端搜索、设施总表状态/关键词筛选、可点击设施分布图、严格 Markdown 安全渲染、admin/owner CMS、页面与栏目 CRUD、版本冲突、安全预览、Wiki 配图上传/删除与 R2 隔离。

### 13.1 执行结果

| 命令/操作 | 结果 |
|---|---|
| `npm run check` | 106 个文件，0 errors、0 warnings、0 hints |
| `npm test` | 7 个测试文件，34/34 通过；新增 Wiki/安全 Markdown 7 项与 GIF 解析 1 项 |
| `npm run db:migrate:local` | 应用 `0002_wiki_page_order.sql`，新增 `wiki_pages.sort_order` |
| `npm run db:seed:demo` | 新增 30 个 DEMO Wiki 页面、6 个栏目与 7 个 DEMO 设施 |
| `npm run test:e2e` | 40/40 通过，3.2m；含 Wiki API/UI 6 项、Phase 1–4 回归 |
| `npm run build` | 成功；Wiki 阅读页/列表页无客户端脚本 |

### 13.2 新增测试与证据

文件：`tests/unit/wiki.test.ts`、`tests/e2e/wiki.api.spec.ts`、`tests/e2e/wiki.ui.spec.ts`

| # | 账号/角色 | 步骤 | 预期 | 实际 | 结论 |
|---|---|---|---|---|---|
| U26–U33 | 不涉及账号 | slug/栏目 key 正则与路径穿越；页面字段/长度/类型；栏目校验；`escapeLike`；原始 HTML/script、`javascript:`、协议相对链接、外部/data 图片、标题降级与 excerpt 清理 | 合法通过，非法拒绝；输出只转义文本、无危险 href/src；h1 降级 h2 | 符合 | 通过 |
| P5-API1 | 游客、user、admin | 写请求身份/CSRF/非法字段；创建含原始 HTML 的页面；重复 slug；更新、旧版本保存、错误版本删除；公开页 HTML 检查 | 401/403/422/201/409 正确；公开页只有 `&lt;script&gt;`，无可执行 script 或 `javascript:` href；版本递增与 409 | 符合 | 通过 |
| P5-API2 | admin | 新增/改名/短名/标签/排序/删除栏目；仍有页面时删除栏目；删除设施概览页 | 栏目更新在返回值与排序生效；新页面继承改名后的 section_label；非空栏目 409；设施概览页 409 | 符合 | 通过 |
| P5-API3 | 游客、user、admin | 安全预览；PNG/JPEG/WebP/GIF 上传；伪造/SVG/4MB 以上拒绝；媒体读取 ETag/304；引用图片删除；删页后再删图 | 预览转义；四格式真实尺寸入库；响应不含 objectKey；`/media/wiki/` 类型正确；引用图片 409；删除后旧 URL 404 | 符合 | 通过 |
| P5-UI1 | 游客、390px | Wiki 首页 6 栏目/30 页/无 script；文章面包屑/当前页高亮；搜索页；404；移动目录 | 6 栏目与 30 页面；文章页 0 script；搜索命中页面与设施；移动目录展开并能看到页面链接 | 符合 | 通过 |
| P5-UI2 | 游客 | 设施总表 7 条；按关键词/状态筛选；点击分布图 F02；设施页返回分布图 | 筛选结果 1/2 条正确；F02 跳转到铁农场；返回 `/wiki/facilities#facility-map` 可见 | 符合 | 通过 |
| P5-UI3 | guest/user/admin | 游客 `/wiki/edit` 重定向；登录 admin；CMS noindex；Markdown 预览；通过 UI 创建页面；上传/删除 Wiki 图片；查看公开页面 | CMS meta 与 X-Robots-Tag 为 noindex；预览显示 h2、原始 script 被转义、无危险链接；创建/上传/删图/公开页可见；公开页 0 script | 符合 | 通过 |

### 13.3 安全与边界证据

- Wiki 阅读页、列表页和公开搜索页均由服务端渲染；浏览器中无 `<script>`。Markdown 使用 `html:false`、拒绝 `javascript:`/协议相对链接、仅允许 `/media/wiki/` 图片；默认标题降级避免重复 h1。
- CMS 页面设置 `meta robots=noindex,nofollow` 与 `X-Robots-Tag`。所有页面/栏目/图片写 API 均在服务端重新校验登录态、实时 admin/owner 角色与 CSRF。
- 页面版本以条件 UPDATE（`WHERE slug=? AND version=?`）保护，旧版本返回 409 `currentVersion`；编辑脚本在保存失败时保留当前输入并提示复制/刷新/合并。
- 设施总表页作为设施分布图入口受删除保护；被设施工序引用的页面也被服务端阻止删除。栏目仍有页面时 409，不能级联误删 Wiki。
- Wiki 图片写入 R2 的 `wiki/` 前缀，媒体路由按 D1 记录读取图片；删除后服务端新请求 404。浏览器缓存边界与帖子图片相同（`max-age=86400`）。R2 删除失败的重试/日志仅做了代码审查，未做故障注入。
- 旧仓库真实 Wiki 正文与图片仍未获逐项授权，当前全部为 DEMO 示例内容；CMS API 可创建真实页面，但没有执行旧站正文批量导入。

### 13.4 视觉证据（本机，不进入 Git）

- `reports/phase-5/wiki-home.png`
- `reports/phase-5/wiki-facilities.png`
- `reports/phase-5/wiki-edit.png`

## 14. Phase 6（账户、角色与瓦片管理）

测试日期：2027-01-01。新增范围：邮箱验证与重发、忘记/重置密码、账户中心、修改用户名/密码、当前密码校验、其他会话撤销、登录/注册/验证/找回/重置限流；用户列表与角色调整、D-06 A 边界、即时生效与条件更新；`/admin/tiles` 维度统计/搜索/本地预览/上传/替换/删除确认；1024 PNG 与坐标校验、8MB 限制、ETag 并发保护、覆盖层优先与 R2 隔离；测试账号清理和生产预检脚本。

### 14.1 执行结果

| 命令/操作 | 结果 |
|---|---|
| `npm run check` | 137 个文件，0 errors、0 warnings、0 hints |
| `npm test` | 10 个测试文件，45/45 通过；新增角色规则 4、瓦片校验 3、邮件配置 4，共 11 项单元测试 |
| `npm run build` | 成功；Worker 与客户端瓦片管理脚本均构建 |
| `npm run test:e2e` | 60/60 通过，5.1m；含 Phase 6 新增 20 项 API/UI 测试与 Phase 1–5 回归 |
| `npm run db:cleanup:test` | 本地清理后 `@test.local` 账号 0、DEMO 标注 0；随后 `db:seed:test && db:seed:demo` 恢复 3 个账号、12 条标注、15 张瓦片 |
| `npm run check:production:local` | 通过；确认 `.dev.vars` 忽略、示例配置无真实值、密钥模式扫描无命中 |
| `npm run check:production` | 严格模式因 D1 仍为本地占位 `database_id` 失败（预期）；远程生产部署按 D-07 B 后置 |

### 14.2 新增测试与证据

文件：`tests/unit/roles.test.ts`、`tests/unit/tile-validation.test.ts`、`tests/unit/email.test.ts`、`tests/e2e/account.api.spec.ts`、`tests/e2e/account.ui.spec.ts`、`tests/e2e/admin-users.api.spec.ts`、`tests/e2e/admin-users.ui.spec.ts`、`tests/e2e/admin-tiles.api.spec.ts`、`tests/e2e/admin-tiles.ui.spec.ts`。

| # | 账号/角色 | 步骤 | 预期 | 实际 | 结论 |
|---|---|---|---|---|---|
| U34–U37 | 不涉及账号 | 角色规则纯函数：自己、owner/另一个 owner、最后 owner、admin 管理 user/admin/owner、普通用户 | 规则与 D-06 A 一致 | 符合 | 通过 |
| U38–U40 | 不涉及账号 | 瓦片文件名正负坐标/非法名；真实 1024 PNG；空/8MB+/512/伪造/损坏文件 | 合法通过，非法给出明确 code | 符合 | 通过 |
| U41–U44 | 不涉及账号 | 邮件未配置、TEST_MODE 跳过、Resend 请求形状、provider 500/网络异常 | 未配置明确失败；TEST_MODE 不发信；Resend 字段正确；失败不伪装成功 | 符合（fetch mock） | 通过 |
| P6-API1 | 新注册账号、owner | 注册后未验证 403；错误码 5 次；验证码耗尽；重发；重新验证后登录 | 验证码 5 次失败上限、重发后旧码/耗尽码失效、一次性消费、登录成功 | 符合 | 通过 |
| P6-API2 | 新注册账号、多会话 | 忘记密码、重置、旧密码/旧会话、重置码复用；修改用户名（验证当前密码）与改名后帖子归属；修改密码撤销其他会话 | 重置后旧密码与全部会话失效；改名后用户 id/帖子 authorId 不变；其他会话 401；当前会话保留 | 符合 | 通过 |
| P6-API3 | 多个独立 IP/未知邮箱 | 登录 20 次后 429；注册、验证、重置尝试限流；验证码请求/找回限流；未知邮箱通用响应 | 429 `rate_limited`；未知邮箱返回通用成功且不含 testCode | 符合 | 通过 |
| P6-API4 | guest、user、admin、owner | 用户列表；owner 自改 403；CSRF/非法角色/404；admin 改 owner/admin、授予 owner；admin 提升 user 后失去管理该目标；owner 升降另一个 owner | 服务端 401/403/422/404；角色变更即时生效；条件更新保留 owner；测试清理恢复种子角色 | 符合 | 通过 |
| P6-API5 | guest、user、admin、owner | 瓦片 GET/POST/DELETE；非法名/尺寸/内容/坐标/层级/世界；替换 ETag；覆盖层优先；删除顺序；同内容重传 | 4xx 错误明确；ETag 过期/缺失 409；覆盖层替换地图清单；基础层删除 409；同内容重传仍生成新版本 | 符合；首轮暴露 ABA 后已修复 | 通过 |
| P6-API6 | admin、owner | 同坐标并发创建；同 ETag 并发替换；地图清单和媒体读取 | 仅一个成功，另一个 409；仅一条记录；ETag/304 与覆盖层读取正确 | 符合 | 通过 |
| P6-UI1 | 新注册账号 | 注册→未验证登录 403→验证码→登录；修改用户名/密码；退出后用新密码登录 | 页面提示、跳转、Cookie 会话与数据变更一致 | 符合 | 通过 |
| P6-UI2 | 新注册账号 | 忘记密码页发送测试码、重置页设置新密码、登录 | TEST_MODE 显示 `000000`；重置成功并登录 | 符合 | 通过 |
| P6-UI3 | owner | 账户中心管理入口 | 用户/瓦片/Wiki/交通四个入口可见 | 符合 | 通过 |
| P6-UI4 | guest、user、owner | 用户管理 noindex/403/列表；owner 不能改自己；UI 提升/降回普通用户 | meta 与 X-Robots-Tag 为 noindex；角色变更即时显示；最终恢复 | 符合 | 通过 |
| P6-UI5 | guest、user、owner | 瓦片管理 403/noindex；本地文件名与 512 尺寸错误；预览、上传、搜索、替换、覆盖层、删除取消/确认 | 本地错误与按钮禁用；新增/替换反馈；搜索命中；覆盖层时基础层删除禁用；确认后删除成功 | 符合 | 通过 |

### 14.3 安全、并发与边界证据

- **验证码**：6 位、10 分钟有效、最多 5 次失败、条件 UPDATE 一次性消费；重发先删除未消费旧码。TEST_MODE 固定 `000000` 且不真实发信；生产模式使用 Resend 兼容 API，缺少 `RESEND_API_KEY`/`EMAIL_FROM` 返回明确 503，不伪装成功。真实外部投递未执行（unit 只验证请求形状与失败路径）。
- **会话**：密码修改保留当前会话并删除同一用户的其他会话；重置密码删除该用户全部会话；登录时删除当前已存在会话后创建新会话。测试覆盖前两项及会话跨请求失效；登录会话固定防护保留为 AUTH-19“待测试”。
- **限流（本地 D1，固定窗口，原子 UPSERT）**：登录每邮箱+IP 20 次/15 分钟、IP 300 次/15 分钟；注册每 IP 20 次/小时；验证码请求每邮箱+IP 5 次/15 分钟、IP 30 次/15 分钟；验证尝试每邮箱+IP 10 次/15 分钟、IP 60 次/15 分钟；找回每邮箱+IP 5 次/15 分钟、IP 30 次/15 分钟；重置每邮箱+IP 10 次/15 分钟、IP 60 次/15 分钟；账户修改每用户+IP 20 次/15 分钟。E2E 已验证登录、注册、验证码请求/尝试、找回与重置的 429，以及未知邮箱通用响应。
- **角色保护**：`canChangeUserRole` 先拒绝自己、admin 管理 admin/owner、admin 授予 owner；角色 UPDATE 带 actor 当前角色、target 原角色和最后 owner 条件，冲突返回 409 或 403。目标用户的已有会话在下一次请求即读取新角色。
- **瓦片**：只接受真实 PNG（签名、块 CRC、IHDR/IDAT/IEND）、1024×1024、≤8MB；坐标从 `x<X>_z<Z>.png` 解析并校验范围，表单坐标若提供必须一致。每次上传生成独立 R2 key 与修订 ETag，替换必须携带旧 ETag；条件 UPDATE 失败时删除新对象并 409。全量回归首轮发现“上传相同字节导致 ETag 不变、并发替换双双成功”的 ABA 问题，改为“上传 id + 内容哈希”的修订 ETag 后，同内容重传与并发替换测试均通过。
- **覆盖层与删除**：基础层与覆盖层独立存储，地图清单同坐标优先 overlay；删除基础层前服务端检查 overlay 并拒绝，UI 同时禁用基础层删除按钮。HTML 删除必须在确认对话框后提交 `confirm=1`；API DELETE 以明确请求为确认语义。
- **R2 与缓存**：上传对象位于 `tiles/uploads/{world}/{layer}/`，与帖子、Wiki 前缀隔离；媒体响应 `image/png`、一年 immutable 缓存、ETag/304；替换后旧对象删除失败会记录日志但不阻塞新对象生效。未做 R2 故障注入。
- **清理与预检**：`check:production:local` 确认 `.dev.vars` 被忽略、工作树无已跟踪凭据、`.dev.vars.example` 仅占位值、`wrangler.jsonc` 不含 TEST_MODE/测试账号/邮箱 key；严格模式要求真实 D1 id。清理脚本会删除全部 `@test.local` 账号及其级联内容，并清空限流表；远程执行需要 `--remote --confirm-remote`，本次未执行。

### 14.4 视觉证据（本机，不进入 Git）

- `reports/phase-6/account.png`
- `reports/phase-6/admin-users.png`
- `reports/phase-6/admin-tiles.png`

## 15. Phase 7（综合验收）

测试日期：2027-01-01 至 2027-01-02。新增范围：自动化无障碍、键盘与减少动效、地图/交通触屏仿真、安全头与缓存、内部链接、Worker 重启持久化、R2 失败重试、上传 413/415、依赖审计与生产构建干跑。

### 15.1 执行结果

| 命令/操作 | 结果 |
|---|---|
| `npm run check` | 142 个文件，0 errors、0 warnings、0 hints |
| `npm test` | 11 个测试文件，48/48 通过；Phase 7 新增 R2 重试 3 项 |
| `npm run build` | 成功（Astro 7.5.8 + Cloudflare adapter） |
| `npm run test:e2e` | 72/72 通过，8.6m；新增 12 项 Phase 7 E2E |
| `npm run check:production:local` | 通过；严格预检仍因 D1 占位 id 按设计失败 |
| `wrangler deploy --dry-run` | 通过；95 个模块，Worker 上传体积 1058.85 KiB / gzip 283.56 KiB |
| 内部链接爬取 | 90 个唯一 URL，0 个 4xx/5xx；队列自然结束 |
| 服务重启持久化 | 重启前创建帖子，重启后新进程读取成功，随后 API 删除 200 |
| `npm audit --omit=dev`（官方 registry） | 修复 `ws` 后仍余 6 项构建工具链公告（4 moderate、2 high）；未执行破坏性降级 |

### 15.2 新增测试与证据

文件：`tests/e2e/accessibility.ui.spec.ts`、`tests/e2e/map-touch.ui.spec.ts`、`tests/e2e/acceptance.api.spec.ts`、`tests/e2e/acceptance.ui.spec.ts`、`tests/unit/r2-retry.test.ts`。

| # | 账号/角色 | 步骤 | 预期 | 实际 | 结论 |
|---|---|---|---|---|---|
| U45–U47 | 不涉及账号 | mock R2：帖子/ Wiki /瓦片删除首次失败后重试；永久失败返回 failed/false | 可恢复失败重试成功；永久失败正确报告 | 符合 | 通过 |
| A11Y-1 | guest | 13 个公开页面 × light/dark 运行 axe WCAG A/AA | 0 违规 | 26 个组合 0 违规 | 通过 |
| A11Y-2 | owner | 6 个账户/管理页面 × light/dark 运行 axe | 0 违规 | 12 个组合 0 违规 | 通过 |
| A11Y-3 | owner | 390px 下 7 个关键页面运行 axe | 0 违规 | 7 个组合 0 违规 | 通过 |
| KEY-1 | guest | Tab 聚焦 skip link、Enter 展开移动菜单；reduced-motion 下检查滚动/过渡 | 跳过链接可见可用、菜单可键盘展开、动效压缩 | 符合 | 通过 |
| SEC-UI | guest | Wiki 搜索输入 `<script>` 字符串 | 只按文本转义显示，不执行脚本/弹窗 | 无 script 节点、无 dialog | 通过 |
| HOME-1 | user | 创建真实帖子后访问首页；删除后刷新 | 首页近期建设显示非 DEMO 帖子，删除后恢复空状态 | 符合 | 通过 |
| REDIR-1 | guest | 登录页导航登录链接带/不带 redirect | 保留目标，不把登录页自身再次嵌套进 redirect | 符合；修复前会递归增长 | 通过 |
| TOUCH-1 | guest | CDP 触屏单指拖动、双指张开、地图复位；缩放后点击可见标记 | 地图中心/缩放变化，标记仍可点开详情，复位恢复 | 符合 | 通过 |
| TOUCH-2 | guest | CDP 触屏拖动/双指缩放交通 SVG、复位并点击站点 | pan/zoom 变化，站点详情可打开 | 符合 | 通过 |
| HEADER-1 | guest | 检查 HTML/API/静态资源响应头 | CSP、nosniff、X-Frame、Referrer、Permissions 完整；HTML no-store；资产 immutable | 符合 | 通过 |
| PERSIST-1 | user | 创建帖子→停止预览→重新启动→读取→删除 | 重启后帖子仍在且可清理 | 符合 | 通过 |
| AUTH-ROTATE | user | 同浏览器连续登录两次，旧 Cookie 再请求 /me | 旧会话失效，新会话保留 | 符合 | 通过 |

### 15.3 本轮发现并修复的问题

- **无障碍**：品牌链接 `aria-label` 与可见文字不匹配；浅色主题下测试横幅、DEMO 徽标、Wiki 树标签、管理员徽标等对比度不足；交通 SVG 路线组 `aria-label` 无允许的 ARIA 角色；地图定位按钮名称不匹配。修复后 45 个页面/主题/视口组合 0 违规。
- **登录 redirect 递归**：登录页的导航登录链接把当前登录 URL 再编码进 `redirect`，会形成无限增长的 URL；已改为保留原目标或回退 `/account`，并加回归测试。
- **上传状态码**：文件过大与不支持类型由笼统 422 细分为 413/415；业务字段、尺寸、坐标、数量仍为 422。影响帖子、Wiki 配图与瓦片 API，相关断言已更新。
- **服务启动/构建**：Astro 从 7.4.4 升级到 7.5.8；通过 override 将 `ws` 固定到 8.23.4。`npm audit` 剩余 6 项来自构建链 `svgo/css-select/css-what/domutils`，`--force` 给出的建议是破坏性降级，未执行。
- **触屏测试**：发现交通 SVG 的触控点若落在站点热区会正确进入站点拖动而不会平移；测试改为选取远离站点热区的空白区域，未修改产品逻辑。实体触屏设备仍未验证。

### 15.4 验收边界

- axe 仅覆盖 WCAG 2 A/AA 标签，未做 AAA、完整屏幕阅读器手工流程或全部移动设备矩阵。
- 触屏为 Chromium CDP 仿真，非实体触摸屏；交通站点拖拽在真实设备上的手感未验证。
- 服务重启持久化在本地 D1 上人工验证；R2 重试为 mock 故障注入，未做整站 R2 断网演练。
- 本地 HTTP 预览不返回 `Content-Encoding`；Cloudflare 边缘压缩与 HTTPS/HSTS/Secure Cookie 需线上验证。
- 生产严格预检因占位 D1 id 失败；远程测试账号清理、Resend 实际投递未执行（D-07 B）。

### 15.5 视觉证据（本机，不进入 Git）

- `reports/phase-7/home-light.png`
- `reports/phase-7/home-dark.png`
- `reports/phase-7/wiki-dark.png`
- `reports/phase-7/account-dark.png`
- `reports/phase-7/home-mobile.png`
- `reports/phase-7/admin-tiles-mobile.png`

## 16. Phase 8（交付文档与最终核验）

Phase 8 未新增业务代码、数据库迁移或 E2E 断言，完成以下交付文档：

- `DELIVERY.md`：最终交付入口、功能清单、D-01~D-08 执行口径、文件索引、待测试/受阻项。
- `TESTING_GUIDE.md`：非程序员的本地启动、账号、浏览器开发者工具、角色切换、上传/删除判断与常见错误说明。
- `DEPLOYMENT.md`：本地运行、Cloudflare Workers/Assets、D1/R2、Resend secrets、迁移、域名/HTTPS、生产清理、回滚与线上检查清单。
- `UNCONNECTED_ASSETS.md`：真实服务器、地图/瓦片、社区、交通、Wiki/设施、成员、邮件与 Cloudflare 资源待提供清单。
- `README.md` 增加交付入口；`IMPLEMENTATION_STATUS.md` 与 `DESIGN_SYSTEM.md` 完成最终状态/阶段检查。

最终文档核验：`npm run check`（142 文件，0 errors）、`npm test`（48/48）、Phase 7 最终代码上的 `npm run test:e2e`（72/72，8.5m）、`npm run check:production:local`（通过）、`wrangler deploy --dry-run`（通过）。状态收口为测试通过 161、待测试 6、受阻 1、开发中 0、未开始 5（仅额外可选加分 OPT-01~05）。

交付文档没有把未提供的 Cloudflare 线上站点、真实 Resend 投递、HTTPS/Secure 实测、远程生产清理和边缘压缩写成已完成；它们分别保留在 AUTH-03/09/14、SEC-01、DEPLOY-06/07 与受阻的 DEPLOY-05。

## 17. Gale 风格视觉改版

参考 `demo.leaderos.net/games/minecraft` 的 Gale 主题进行纯视觉改版，未修改路由、API、D1/R2、权限、上传、编辑或数据存储逻辑。实现文件：

- [src/styles/portal-skin.css](src/styles/portal-skin.css)：Gale 风格深色蓝调、Header/Hero/卡片/按钮/管理页横幅/页脚覆盖样式。
- [public/images/gale-placeholder.svg](public/images/gale-placeholder.svg)：原创抽象方块场景占位图，不是服务器实拍。
- [src/components/ThemeSwitcher.astro](src/components/ThemeSwitcher.astro)：主题改为单按钮浅/深切换；无 `mc_theme` Cookie 或旧 `system` Cookie 时默认浅色，点击写 `mc_theme`；2027-01-02 按用户要求移除「跟随系统」。
- [src/pages/index.astro](src/pages/index.astro)：按 Gale 结构重排首页——全幅 Hero（增加“DEMO · 占位主视觉”标识和占位图说明）下方改为两栏：左侧内容流（带图玩法卡 + 近期建设），右侧信息栏（服务器信息 + 四个入口卡）；移除旧右侧世界网格面板，四个门户、玩法卡、近期建设、服务器信息全部保留。
- [src/layouts/BaseLayout.astro](src/layouts/BaseLayout.astro)：加载视觉皮肤并更新 `theme-color`。

2027-01-02 增量调整（入口与编辑器）：Hero 主按钮改为「加入服务器」，点击跳转到 `/about#join` 的连接信息页；「查看地图」移至右侧服务器信息卡，「了解服务器」按钮移除；同步更新 `REQUIREMENTS.md` / `IMPLEMENTATION_STATUS.md` 的 HOME-01 口径。Wiki 编辑器随后改为分栏 Markdown 编辑器（详见下方最新调整）。

2027-01-02 增量调整（服务器资料、复制与主题）：用户补充 5 个地区节点（浙江 `zj`、江苏 `js`、山东 `sd`、湖北 `hb`、香港 `hk`，域名 `worldeternal.xyz`；香港 20:00 开放）、版本 `26.2 Fabric` 与 6 个必备 Mod。数据写入 [src/data/site.ts](src/data/site.ts)，关于页通过 [src/components/ServerAddressList.astro](src/components/ServerAddressList.astro) 展示可点击复制的地址（首页不展示服务器地址）；[src/scripts/copy-address.ts](src/scripts/copy-address.ts) 使用 Clipboard API 并在失败时回退 `execCommand('copy')`，提供按钮文字与 `role=status` 提示。主题按钮移除「跟随系统」，只切换浅色/深色，默认浅色；未修改保存/预览/业务 API/权限。

2027-01-02 最新调整（当前状态）：Hero「加入服务器」右侧新增「加入 QQ 官群」按钮（群号 730743375，`mqqapi://card/show_pslcard?...` 群卡片协议，需已安装 QQ；仅凭群号无法生成带 key 的 `qm.qq.com` 官方分享链接）。首页右侧改为实时服务器状态：服务端经 DoH 解析各节点 SRV/A 后调用 RainAPI（`rainapi.top/api/mc_server`），5 个地区节点分别显示在线/离线/暂不可用与握手延迟（ms），当前在线人数单独显示（取首个在线节点）；结果缓存 45 秒，首页仍为 0 JS，首页不展示服务器地址、版本或 Mod 链接。关于页保留 5 个地区地址、版本 `26.2 Fabric`、6 个中文 Modrinth 链接与点击复制（Clipboard API + `execCommand` 回退）。Wiki 新建/编辑页改为分栏 Markdown 编辑器：左侧源码带行号，右侧通过现有 `/api/wiki/preview` 实时安全预览；工具栏共 21 个纯 SVG 图标按钮（16 个格式动作 + 分栏/源码/预览/全屏/帮助），全部带 `title` 与 `aria-label`；支持字数统计、上次保存时间、滚动同步开关与回到顶部；仍为原生 JS，无新依赖，未改保存 API/权限。管理员可在 `/admin/settings` 在线编辑站点介绍、主服务器地址/版本/加入链接、地区节点、Mod 链接与 QQ 群；配置写入 D1 `site_settings`（迁移 0003），公开页面与服务器状态读取最新配置并在缺失时回退默认值。交互样式修复 ghost hover 被皮肤覆盖的问题，主按钮保持渐变并过渡 `filter`/`box-shadow`，按钮/主题/工具栏/Mod 链接统一过渡；玩法卡片增加过渡、上浮、图片缩放与标题变色，并尊重 `prefers-reduced-motion`。

验证结果：`npm run check`（150 文件，0 errors）、`npm test`（48/48）、`npm run test:e2e`（74/74，最终全量）、axe 48 个页面/主题/视口组合 0 违规。新增/调整的站点 UI 测试验证：

- 首次访问无主题 Cookie 时默认 `data-theme="light"`（即使系统为深色）且不写 Cookie；旧 `system` Cookie 也回退浅色；按钮不出现「跟随系统」。
- 单按钮在浅色/深色之间切换；Cookie 与刷新持久化正确。
- 移动菜单仍显示主题按钮；其他既有功能测试全部通过。
- 首页 Hero 为「加入服务器」+「加入 QQ 官群」两个按钮：前者指向 `/about#join`，后者为群 730743375 的 `mqqapi://` 群卡片链接；侧栏「查看地图」仍指向 `/map`，页面不再有「了解服务器」。
- 首页右侧展示 5 个节点的状态/延迟与单独的在线人数，不展示服务器地址、版本或 Mod 链接；关于页展示 5 个地区地址、版本、6 个中文 Modrinth 链接与香港 20:00 开放备注，点击地址后剪贴板写入对应域名并显示「已复制」。
- 首页与 `/thanks` 保持 0 JS；关于页仅加载同源 `/_astro/` 复制地址小脚本，无内联脚本与外部 CDN。
- Wiki 编辑器验证：工具栏 21 个按钮全部为纯 SVG 图标（无可见文字）、均带 `title` 与 `aria-label`；工具栏把选区包成粗体/链接、行首插入 Markdown 标题；行号、字数统计随输入更新；实时预览转义 `<script>` 并过滤 `javascript:` 链接；分栏/源码/预览切换、全屏/Esc、帮助面板与滚动同步开关可用；后续创建、上传/删除配图流程不变。
- OPT-01 验证：首页服务器状态卡内 `<details>` 可用键盘展开，在线玩家样本按可见玩家 / 匿名玩家 × N 分组，最多 20 人；无样本时显示说明；首页保持 0 JS；portal.ui 与 axe 无障碍回归通过。
- OPT-04 验证：`/admin/settings` 仅 admin/owner 可访问（普通用户 API 403，游客跳转登录，noindex）；owner 通过 UI 修改站点标语与服务器版本后，首页与关于页立即读取新值；配置可恢复，非法 QQ 群号返回 422；页面 chrome 与表单纳入 axe 扫描（共 48 组合）。

视觉证据（本机，不进入 Git）：`reports/redesign/home-light.png`、`reports/redesign/home-dark.png`、`reports/redesign/home-mobile-light.png`、`reports/redesign/about-dark.png`、`reports/redesign/about-mobile-light.png`、`reports/redesign/wiki-dark.png`、`reports/redesign/wiki-editor-light.png`、`reports/redesign/map-dark.png`、`reports/redesign/account-dark.png`。

边界：占位主视觉不是实际服务器素材；真实服务器图片仍待授权/提供；Gale 仅作为视觉参考，未复用 LeaderOS 的品牌、图片、字体或代码。

## 18. 当前结论

截至 Gale 视觉改版：Vitest 48/48、Playwright 74/74、Astro/客户端 TypeScript check 0 errors、Worker 构建与部署干跑成功。  
Phase 1–8 本地实现、综合验收与交付文档已完成；真实 Resend 投递、HTTPS/Secure Cookie、边缘压缩、远程生产清理与 Cloudflare 线上站点仍未验证。AUTH-03/09/14、SEC-01、DEPLOY-06/07 保持“待测试”，DEPLOY-05 受阻，OPT-01 在线玩家列表与 OPT-04 站点配置台已完成，OPT-02、03、05 为额外可选加分且未开始；最终口径见 `IMPLEMENTATION_STATUS.md` 与 `DELIVERY.md`。
