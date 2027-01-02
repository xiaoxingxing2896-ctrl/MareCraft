# MareCraft 本地测试指南

本指南给不熟悉代码的评审者使用：它说明如何启动本地站点、登录三个测试账号、判断页面和接口是否真的工作，以及如何查看 HTTP 状态码与 Cookie。这里的“测试站”只在本机运行，**不是已经部署的 Cloudflare 线上站点**（D-07 B：线上测试站后置）。

## 1. 你需要准备什么

- Windows、macOS 或 Linux 电脑。
- Node.js **22.23.4 或更新版本**；本项目实际在 Node.js 26.14.0 上验证。
- npm。
- 项目目录。不要把 `.dev.vars`、`wrangler` 令牌或任何真实密钥发给别人或提交到 Git。

在项目根目录打开终端（Windows 可用 PowerShell）。

## 2. 第一次启动

1. 安装依赖：

   ```powershell
   npm install
   ```

2. 创建本地环境文件。复制 `.dev.vars.example` 为 `.dev.vars`。示例内容如下；本地使用固定测试密码即可：

   ```dotenv
   TEST_MODE=true
   TEST_INIT_PASSWORD=ReplaceMe-LocalTest-Passw0rd
   ```

   如果你把 `TEST_INIT_PASSWORD` 改成别的值，三个测试账号的密码也会随之变成该值。下面的示例统一使用仓库文档的默认密码 **`McMapTest123`**；为简化体验，可以直接在本地 `.dev.vars` 中写：

   ```dotenv
   TEST_MODE=true
   TEST_INIT_PASSWORD=McMapTest123
   ```

   真实邮件发送在测试模式下被跳过，不会向任何邮箱发信；测试验证码固定为 `000000`。

3. 建本地数据库并写入测试账号和 DEMO 示例地形数据：

   ```powershell
   npm run db:migrate:local
   npm run db:seed:test
   npm run db:seed:demo
   ```

4. 构建并启动本地 Worker 预览：

   ```powershell
   npm run build
   npm run preview -- --host 127.0.0.1 --port 4321
   ```

   终端出现 `Local http://127.0.0.1:4321/` 后，用浏览器打开这个地址。按 `Ctrl+C` 停止。

`npm run dev` 也可以用于开发，但本机首次启动可能较慢；验收建议使用上面的 `build + preview`，它与最终构建更接近。

## 3. 三个测试账号

在 `/account/login` 登录。密码由 `TEST_INIT_PASSWORD` 决定；若你没有修改，就是 `McMapTest123`。

| 角色 | 邮箱 | 用户名 | 用途 |
|---|---|---|---|
| 所有者 owner | `owner@test.local` | `test_owner` | 查看全部、管理 owner/admin/user、Wiki/交通/瓦片管理 |
| 管理员 admin | `admin@test.local` | `test_admin` | 管理普通用户、瓦片、Wiki、交通；不能改 admin/owner 的角色 |
| 普通玩家 user | `user@test.local` | `test_user` | 发帖、维护自己的标注、验证普通用户的管理接口会被拒绝 |

测试账号仅供本地和测试环境使用。正式上线前必须关闭 `TEST_MODE`，并删除或轮换这些账号和密码。详见 [DEPLOYMENT.md](DEPLOYMENT.md)。

## 4. 用页面走一遍主要流程

### 4.0 首页与服务器信息

1. 打开 `/`，点击 Hero 的“加入服务器”，应跳到 `/about#join` 的连接信息；右侧“加入 QQ 官群”指向群号 730743375 的 QQ 群卡片协议（需已安装 QQ）。
2. 首页右侧显示服务器状态：5 个地区节点分别显示在线/离线/暂不可用与握手延迟（单位 ms），在线人数单独显示（当前人数 / 上限）。不展示版本、Mod 或服务器地址；状态结果服务端缓存 45 秒，刷新页面更新。延迟是 RainAPI 到节点的握手耗时，不是玩家客户端延迟；接口限流或失败时节点显示“暂不可用”。
3. 打开 `/about#join`：应看到 5 个地区地址（浙江、江苏、山东、湖北、香港；香港 20:00 开放）、版本 `26.2 Fabric` 与 6 个中文 Modrinth 链接（书架、聊天头像、架构 API、森罗物语：厨房、森罗物语：酒馆、Forge 配置接口移植）。点击任一地址，剪贴板应得到对应域名，按钮文字变为“已复制”并出现状态提示。

### 4.1 注册与邮箱验证

1. 退出当前账号，打开 `/account/register`。
2. 输入新用户名、邮箱和强密码（至少 8 位，含大小写字母和数字）。
3. 提交后进入 `/account/verify-email`。测试模式页面会明确显示验证码 `000000`。
4. 输入 `000000`。验证成功后才能登录。
5. 打开 `/account`，可以修改用户名与密码；修改密码会撤销其他设备上的登录会话。
6. 打开 `/account/forgot-password`，输入已注册邮箱，测试模式可得到重置码 `000000`，再用它重置密码。

### 4.2 普通玩家

1. 用 `user@test.local` 登录。
2. 打开 `/history` → “发布建设记录”，写标题/正文，并可上传一张图片。上传失败时，观察表单是否保留输入和文件。
3. 打开 `/map`，在标注面板新增一条标注；刷新页面后确认仍在。
4. 打开 `/admin/users` 或 `/admin/tiles`：页面应给出 403 / 无权访问的提示，而不是正常的管理表格。
5. 退出登录，打开 `/map`，确认不能通过直接请求写入标注（见下面的浏览器开发者工具方法）。

### 4.3 管理员

1. 用 `admin@test.local` 登录。
2. 打开 `/admin/users`：可以看到用户列表、角色和验证状态；可以调整普通用户，不能修改自己，也不能修改其他 admin/owner 或授予 owner。
3. 打开 `/admin/tiles`：切换主世界/下界/末地，查看瓦片数量；尝试上传一个 `1024×1024` PNG，文件名必须形如 `x0_z0.png`。页面会先显示本地预览，再发送上传。
4. 打开 `/wiki/edit` 和 `/transit?edit=1`：应能进入维护界面。退出登录后这些入口不应出现。
5. 在 Wiki 新建或编辑页，Markdown 编辑器左侧为带行号的源码、右侧为服务端安全预览；工具栏是纯 SVG 图标按钮（悬停/聚焦可看到名称），可插入标题、粗体、斜体、删除线、引用、代码、图片、链接、代码块、表格、列表与任务，底栏可切换滚动同步/回到顶部；视图可切换分栏、源码、预览、全屏（Esc 退出），帮助图标显示语法速查。
6. 打开 `/admin/settings`：可修改站点介绍、主服务器地址/版本/加入链接、地区节点、Mod 链接与 QQ 群；保存后首页与关于页应立即读取新配置，非法输入会返回错误提示。

### 4.4 所有者

1. 用 `owner@test.local` 登录，打开 `/account`：应看到用户管理、瓦片管理、Wiki 编辑、交通维护、站点配置五个快捷入口。
2. 在 `/admin/users` 中把一个普通用户提升为 admin，再用该用户登录确认权限即时生效；结束后恢复原角色。
3. 在 `/admin/tiles` 中，如果同一坐标同时有基础层和覆盖层，界面会禁用基础层删除并提示先删覆盖层；删除操作会弹出浏览器确认框。

## 5. 用浏览器开发者工具验证真假

按 `F12`（或右键 → 检查）打开开发者工具。推荐看 **Network（网络）** 与 **Application（应用）** 面板。

### 5.1 查看请求与 HTTP 状态码

1. 打开 Network 面板，勾选 **Preserve log**。
2. 在页面上点“保存”“上传”或“删除”。
3. 观察新出现的请求：
   - 方法：`POST`、`PATCH`、`DELETE` 等。
   - 状态码：
     - `200` / `201`：成功。
     - `303`：表单提交成功后的重定向。
     - `400` / `422`：输入或业务校验失败，查看响应里的 `error.message`。
     - `401`：没有登录。
     - `403`：已登录但当前角色/所有权不允许，或缺少 CSRF 令牌。
     - `404`：资源不存在，或私有资源不向当前用户公开。
     - `409`：版本/ETag 冲突，刷新后再试。
     - `413`：文件超过大小限制。
     - `415`：文件类型不是真实支持的格式。
     - `429`：操作过于频繁，请稍后再试。
     - `500` / `503`：服务器故障或外部服务未配置。
4. 点开请求的 **Response**，看返回的是成功 JSON 还是错误 JSON；不要只看页面是否弹出了“保存成功”。
5. 表单请求通常返回 `303` 后跳到页面；`303` 本身不代表后端一定完成，要再刷新页面或重新请求确认数据仍在。

### 5.2 检查 Cookie 与会话

1. 打开 Application → Storage → Cookies → `http://127.0.0.1:4321`。
2. 登录后应看到 `mc_session`：
   - `HttpOnly`：是。
   - `SameSite`：`Lax`。
   - `Path`：`/`。
   - `Secure`：本地 HTTP 环境为否；HTTPS 线上应为是。本地浏览器无法模拟线上证书，Secure/HTTPS 验收要等线上。
3. 刷新页面，仍应保持登录。
4. 退出登录后，`mc_session` 应消失；再请求 `/api/auth/me` 查看 Network 应返回 `401`。
5. 主题按钮位于页头，显示 `主题 · 浅色` / `主题 · 深色`。第一次访问没有主题 Cookie 时默认浅色；单击按钮在浅色与深色之间切换，刷新后保持选择。对应 Cookie 为 `mc_theme`。

### 5.3 用直接请求切换角色检查权限

如果页面隐藏了按钮，但直接调用 API 仍然成功，就是权限漏洞。可在浏览器 Console 里先读取当前 CSRF，再用 `fetch` 发送 JSON。更简单的方法是使用自动化测试中的 `newSession()`，或安装浏览器 REST 工具。

例如，登录普通用户后，在 Console 中：

```js
const me = await fetch('/api/auth/me').then(r => r.json());
const response = await fetch('/api/admin/users', {
  headers: { accept: 'application/json', 'x-csrf-token': me.csrfToken }
});
console.log(response.status, await response.text());
```

普通用户应看到 `403`；未登录调用应看到 `401`。写入请求缺少 `x-csrf-token` 时应看到 `403`，不应因为界面按钮存在就直接成功。

## 6. 判断“页面正常”还是“后端真的实现”

可以用下面四个检查：

1. **看请求是否发出**：点击按钮后，Network 中必须有对应 API 请求。
2. **看状态码与响应**：`404`、`405`、`501` 或返回 JSON 错误，说明该动作没有真正实现/被拒绝。
3. **刷新后再看**：如果刷新后数据消失、图片不可访问或角色恢复，后端可能只改了前端状态。
4. **换账号再试**：普通用户的私有标注/草稿，另一个普通用户不应看到；直接访问管理 API 应被拒绝。管理员不能修改 admin/owner，不能授予 owner；任何账号都不能修改自己的角色。

本项目的业务操作都落到本地 D1/R2，不使用 `localStorage` 保存业务数据。地图/交通/Wiki/设施中的 DEMO 字样表示示例内容，不代表真实服务器数据。

## 7. 自动测试

在项目根目录运行：

```powershell
npm run check
npm test
npm run test:e2e
```

- `npm run check`：Astro 与客户端 TypeScript 检查。
- `npm test`：Vitest 单元/逻辑测试，约几秒。
- `npm run test:e2e`：构建、迁移、写入测试/DEMO 种子并运行 Playwright；当前共 74 项，完整跑一次约 8–10 分钟（其中三轮 axe 无障碍扫描约 2 分钟）。它会重置本地数据库，请不要在保存了重要本地数据的库上运行。

其他可选命令：

```powershell
npm run check:production:local   # 本地仓库/配置卫生检查
npm run check:production         # 严格生产预检；占位 D1 时按设计失败
npm run db:cleanup:test          # 删除全部 @test.local 账号及级联测试数据
```

`db:cleanup:test` 会清空本地 `@test.local` 账号和它们拥有的数据，并清空限流表；它仅用于本地/测试环境。远程执行需要 `--remote --confirm-remote`，不要在不清楚后果时运行。

## 8. 截图与证据

各阶段截图位于 `reports/phase-1` 到 `reports/phase-7`（本机文件，通常不进入 Git）。自动化 HTML 报告输出到 `reports/playwright`。完整执行记录、步骤、状态码和边界见 [TEST_REPORT.md](TEST_REPORT.md)。

## 9. 常见问题

- **访问 4321 连接失败**：确认 `npm run preview` 仍在运行，且端口没有被占用。
- **登录 401**：检查邮箱/密码；若改过 `TEST_INIT_PASSWORD`，使用新值。若连续失败超过 20 次/15 分钟/同邮箱同 IP，等待窗口结束或运行 `npm run db:seed:test` 重置本地限流表。
- **登录 403 `email_not_verified`**：新注册账号必须先到 `/account/verify-email` 输入验证码；测试模式是 `000000`。
- **上传报错 413/415**：413 是文件过大；415 是内容不是真 PNG/JPEG/WebP/GIF（瓦片只接受 PNG）。检查文件本身，不要只改扩展名或 MIME。
- **编辑/删除报 409**：数据已被别人更新；刷新页面再操作。
- **端口被占用**：换端口启动，例如 `npm run preview -- --host 127.0.0.1 --port 4322`，并打开对应地址。
- **邮件没有收到**：本地测试模式不会发真实邮件；生产 Resend 配置与真实投递仍是待验证项（AUTH-03/AUTH-16）。
- **没有线上测试站链接**：D-07 B 决定先完成本地与构建验证，Cloudflare 线上站点后置；不能把本指南的本地截图当作线上验收。

## 10. 当前明确未验证的内容

- 真实 Resend 邮件投递。
- HTTPS/Secure Cookie 与 HSTS 线上验收。
- Cloudflare 线上测试站与远程 D1/R2 生产部署。
- Cloudflare 边缘 HTTP 压缩。
- 生产环境远程清理测试账号与密钥复核。
- 实体触屏设备上的双指手势手感；当前使用 Chromium 触屏仿真验证交互。
- 真实游戏服在线玩家/状态来源。

这些边界同样列在 [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) 和 [DELIVERY.md](DELIVERY.md) 中。
