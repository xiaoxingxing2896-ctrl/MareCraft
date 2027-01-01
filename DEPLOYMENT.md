# MareCraft 运行与 Cloudflare 部署说明

本文覆盖本地运行、Cloudflare Workers + Assets 生产部署、D1/R2、环境变量、邮件、迁移、测试模式关闭和生产清理。线上测试站按 D-07 B 后置；**本文提供可执行步骤，不代表线上已部署**。

## 1. 技术结构

- Astro 7.5.8 SSR + `@astrojs/cloudflare` 14.4.11。
- Cloudflare Workers + Workers Static Assets，不使用 Pages。
- D1（绑定名 `DB`）保存用户、会话、验证码、限流、标注、帖子、交通、Wiki、设施和瓦片元数据。
- R2（绑定名 `MEDIA`）保存媒体：帖子 `posts/`、Wiki `wiki/`、DEMO 瓦片 `tiles/demo/`、上传瓦片 `tiles/uploads/`。
- 数据库会话 Cookie `mc_session` 为 `HttpOnly; SameSite=Lax`；HTTPS 请求自动设置 `Secure`。本地 HTTP 降级不设置 `Secure`。

选择 Workers + Assets 而非 Pages：静态资源由 Workers 的 Assets 绑定直接托管，SSR/API 与资源在同一 Worker 中处理，D1/R2 绑定和部署命令统一，适合本项目的会话、管理 API 与媒体路由。

## 2. 本地运行

```powershell
Copy-Item .dev.vars.example .dev.vars
npm install
npm run db:migrate:local
npm run db:seed:test
npm run db:seed:demo
npm run build
npm run preview -- --host 127.0.0.1 --port 4321
```

`.dev.vars` 示例：

```dotenv
TEST_MODE=true
TEST_INIT_PASSWORD=ReplaceMe-LocalTest-Passw0rd
# 生产/非测试模式才需要：
RESEND_API_KEY=
EMAIL_FROM=
# 可选：
# EMAIL_API_URL=
```

不要提交 `.dev.vars`。测试模式下验证码固定 `000000`，不会真实发信；三个测试账号见 [TESTING_GUIDE.md](TESTING_GUIDE.md)。

本地数据位于 `.wrangler/state`。`npm run db:cleanup:test` 会删除全部 `@test.local` 账号并清空限流表，仅用于本地/测试。

## 3. 生产前准备

### 3.1 登录 Cloudflare 并创建资源

```powershell
npx wrangler login
npx wrangler d1 create marecraft-db
npx wrangler r2 bucket create marecraft-media
```

把 `wrangler.jsonc` 中的 D1 占位 `database_id`（当前是 `7c9a1d2e-4f60-4b8a-9c31-2f5e6d7a8b9c`）替换为 `d1 create` 返回的真实 id。R2 绑定 `MEDIA` 与 D1 绑定 `DB` 已配置，若改名需同时修改 [src/lib/env.ts](src/lib/env.ts) 与所有使用处。

### 3.2 配置邮件服务

生产关闭测试模式后，注册/验证码/找回密码会真实调用 Resend 兼容 API。至少需要在 Cloudflare 设置两个 Worker secret：

```powershell
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM
# 只有使用兼容代理时才设置：
npx wrangler secret put EMAIL_API_URL
```

- `RESEND_API_KEY`：Resend API key，不要写入 Git、`wrangler.jsonc` 或前端。
- `EMAIL_FROM`：已在 Resend 验证的域名发件地址，例如 `MareCraft <noreply@example.com>`。
- `EMAIL_API_URL`：可选，覆盖 `https://api.resend.com/emails`。

真实邮件投递仍是 AUTH-03 的待测试项：本次本地只验证了 TEST_MODE 流程和 mock 的请求形状/失败处理，尚未用真实 key 发送。

### 3.3 数据库迁移与生产清理

把迁移应用到远程 D1：

```powershell
npx wrangler d1 migrations apply DB --remote
```

**不要把 `db:seed:test` 或 `db:seed:demo` 当作生产初始化步骤。**它们写入已知测试密码和 DEMO 示例内容。若确实要把 DEMO 内容作为演示数据，必须明确接受这是 DEMO，并在后续用真实资料替换。

若测试环境使用过三个已知测试账号或任何 `@test.local` 账号，正式上线前清理：

```powershell
npm run db:cleanup:test -- --remote --confirm-remote
```

该命令删除全部 `@test.local` 账号及其 ON DELETE CASCADE 内容，并清空限流表；远程执行必须显式确认。执行前请确认没有把真实账号放进这个测试域名。清理后重新运行迁移不需要，但需要创建/轮换真实管理员账号。

### 3.4 关闭测试模式并做生产预检

- 不要在 `wrangler.jsonc` 的 `vars` 中写 `TEST_MODE=true`。
- 不要把 `TEST_INIT_PASSWORD` 设置为生产 secret。
- 默认没有 `TEST_MODE` 时 `isTestMode()` 返回 false。

本地/仓库级预检：

```powershell
npm run check:production
```

当前仓库仍使用本地占位 D1 id，因此严格预检会按设计失败；替换真实 id 后应通过。该检查还会确认：`.dev.vars` 未被 Git 跟踪、示例配置没有真实值、代码扫描未命中常见密钥模式、`wrangler.jsonc` 没有测试账号/TEST_MODE/邮箱 key。

远程 checklist（本地脚本不会冒充已经验证远程）：

```powershell
npx wrangler secret list
npx wrangler d1 execute DB --remote --command "SELECT COUNT(*) AS n FROM users WHERE LOWER(email) LIKE '%@test.local';"
```

确认没有 `TEST_MODE`、`TEST_INIT_PASSWORD` secret；确认测试账号数量为 0；确认 `RESEND_API_KEY`/`EMAIL_FROM` 已存在。

## 4. 构建与部署

```powershell
npm run build
npm run deploy
```

`npm run deploy` 等价于构建后执行 `wrangler deploy`；首次部署前请先完成上面的数据库、R2、secret 和清理检查。也可以用：

```powershell
node scripts/run-with-temp.mjs wrangler deploy
```

仓库默认 `workers_dev: true`，会得到 `*.workers.dev` 地址。正式域名需在 Cloudflare Dashboard 或 `wrangler.jsonc` 配置 custom domain/route；DNS 与证书由 Cloudflare 处理。Worker 的请求 URL 为 `https:` 时会自动设置 Secure Cookie 并添加 HSTS。

### 生产域名/HTTPS 检查

部署后执行：

```powershell
curl.exe -I https://<你的域名>/
curl.exe -I -H "Accept-Encoding: br, gzip" https://<你的域名>/_astro/<asset>.css
```

应看到：

- `cache-control: private, no-store`（HTML）。
- `content-security-policy`、`x-content-type-options: nosniff`、`x-frame-options: DENY`、`referrer-policy`、`permissions-policy`。
- HTTPS 下 `strict-transport-security`。
- `Set-Cookie: mc_session=...; HttpOnly; SameSite=Lax; Secure`（登录时）。
- 静态 `_astro` 资产 `cache-control: public, max-age=31536000, immutable`。

本地 `astro preview` 不返回 `Content-Encoding`；边缘 HTTP 压缩属于 Cloudflare 平台行为，当前列为 DEPLOY-07 待线上验证项，不应把本地未压缩等同于线上压缩。 

## 5. 生产安全与运维

- 密钥只放 Cloudflare secret 或本地 `.dev.vars`；`.dev.vars.example` 只留占位。
- 不要使用 `GIT_SSL_NO_VERIFY`、不要关闭证书校验。
- 部署前备份 D1：`npx wrangler d1 export DB --remote --output backup.sql`（输出文件不要提交）。
- 查看 Worker 日志：`npx wrangler tail`。
- 回退代码：`npx wrangler rollback`（会回退 Worker 版本；D1 schema 迁移不一定回退，迁移前先备份）。
- R2 对象和 D1 记录删除会做重试/日志；本地上传替换、删除已测试，未做真实 R2 断网演练。
- 生产清理脚本与严格预检仍不替代人工确认：不要在生产执行 `db:seed:test`、`db:seed:demo` 或把测试密码写入 secret。

## 6. 当前线上阻断项（D-07 B）

- 尚未提供真实 Cloudflare 账号、域名、D1 生产 id、未配置真实 Resend key；因此没有线上测试站链接。
- DEPLOY-05（线上测试站）保持“受阻”，不能把本地截图当作线上验证。
- AUTH-03（真实邮件）、AUTH-09/SEC-01（HTTPS/Secure/HSTS 实测）、AUTH-14/DEPLOY-06（远程测试账号清理/生产预检）、DEPLOY-07（边缘压缩实测）保持“待测试”。
- 依赖审计剩余 6 项构建工具链公告来自 Astro 的 `svgo/css-select/css-what/domutils`；升级/override `ws` 后仍存在，未执行审计建议的破坏性降级。部署前请评估上游修复并重新审计。

## 7. 相关文档

- [README.md](README.md)：原始需求与任务书。
- [TESTING_GUIDE.md](TESTING_GUIDE.md)：非程序员验收指南。
- [TEST_REPORT.md](TEST_REPORT.md)：逐阶段测试记录与证据。
- [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)：逐项需求状态。
- [UNCONNECTED_ASSETS.md](UNCONNECTED_ASSETS.md)：待接入的真实服务器素材清单。
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)：视觉与组件规范。
