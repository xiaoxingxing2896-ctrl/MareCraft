# MareCraft 重构交付说明

交付日期：2027-01-02（Asia/Shanghai）  
当前视觉改版分支：`redesign-server-portal`（基于 Phase 8 交付分支 `phase-8-delivery`；Phase 7 验收分支为 `84cb21d`；更早阶段分支见 `git log --all --oneline --decorate`）

本项目按已确认的 D-01~D-08 与 Phase 0 文档完成 Phase 1–8 的**本地实现、构建与验收文档**。D-07 B：没有 Cloudflare 线上账号、域名、生产 D1 id 和真实 Resend key，因此**没有线上测试站链接**；线上测试站、真实邮件、HTTPS/Secure 实测和生产远程清理保持待测试/受阻并已如实标注。

视觉方向参考 LeaderOS Minecraft demo 的 **Gale** 风格（深色蓝调游戏门户、全幅主视觉、深色卡片与蓝色强调），但不复用其图片、品牌、代码或字体素材；主视觉使用仓库内原创占位图 `public/images/gale-placeholder.svg`。

## 1. 现在就可以做什么

```powershell
npm install
npm run db:migrate:local
npm run db:seed:test
npm run db:seed:demo
npm run build
npm run preview -- --host 127.0.0.1 --port 4321
```

打开 `http://127.0.0.1:4321/`。测试账号：

| 角色 | 邮箱 | 密码 |
|---|---|---|
| owner | `owner@test.local` | `McMapTest123`（由 `TEST_INIT_PASSWORD` 控制） |
| admin | `admin@test.local` | 同上 |
| user | `user@test.local` | 同上 |

非程序员验收步骤见 [TESTING_GUIDE.md](TESTING_GUIDE.md)。本地 `.dev.vars` 需要设置 `TEST_MODE=true`；不要把本地文件提交到 Git。

## 2. 最终验收结果

| 命令/检查 | 最终结果 |
|---|---|
| `npm run check` | 142 个文件，0 errors / 0 warnings / 0 hints |
| `npm test` | 11 个测试文件，48/48 |
| `npm run test:e2e` | 74/74，约 8.9 分钟（2027-01-02 OPT-04 后复跑全量） |
| `npm run check:production:local` | 通过 |
| `npm run check:production` | 因 D1 仍是占位 id 按设计失败；替换真实生产 id 后应通过 |
| `wrangler deploy --dry-run` | 通过（95 模块，上传 1058.85 KiB / gzip 283.56 KiB） |
| axe WCAG 2 A/AA | 48 个页面/主题/视口组合，0 违规 |
| 内部链接爬取 | 90 个唯一 URL，0 断链 |

完整步骤、账号、预期/实际、HTTP 状态、边界和截图索引见 [TEST_REPORT.md](TEST_REPORT.md)。最终状态统计见 [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)：测试通过 163、待测试 6、受阻 1、开发中 0；另有 3 项额外可选加分（OPT-02、03、05）未开始（不影响基线）。OPT-01 在线玩家列表与 OPT-04 站点配置台已完成。

### 明确待测试/受阻项

| 编号 | 事项 | 原因 |
|---|---|---|
| AUTH-03 | 真实 Resend 投递 | 未提供真实 key/发件域名；只验证 TEST_MODE 与 mock 的 Resend 请求形状 |
| AUTH-09 / SEC-01 | HTTPS、Secure Cookie、HSTS 线上实测 | 本地 HTTP 无法观察 Secure；需真实 HTTPS 站点 |
| AUTH-14 / DEPLOY-06 | 生产远程清理测试账号、严格预检 | 未部署/未提供生产账号；清理脚本本地已验证 |
| DEPLOY-07 | 边缘 HTTP 压缩实测 | 本地 preview 不返回 `Content-Encoding`；Cloudflare 边缘行为需上线验证 |
| DEPLOY-05 | 可访问的 Cloudflare 测试站 | D-07 B 后置；仓库无生产域名/凭据 |

另外，实体触屏设备手感、真实游戏服在线状态、旧站真实 Wiki/瓦片/线路/成员素材尚未接入。后者的完整清单见 [UNCONNECTED_ASSETS.md](UNCONNECTED_ASSETS.md)。

## 3. 已交付功能

- **基础与门户**：Astro SSR + Cloudflare Workers/Assets、D1/R2、统一设计系统、响应式导航、浅色/深色主题、404、首页、服务器介绍、A-Z 特别鸣谢与 DEMO 标注。
- **地图与标注**：主世界/下界/末地三维度、Leaflet `CRS.Simple`、视口瓦片、覆盖层优先、R2 媒体读取、七类标注 CRUD、公开/私有权限、搜索/筛选、坐标跳转、列表/地图双向高亮、R2 瓦片读取与 ETag。
- **社区**：帖子分页、详情、创建/编辑/删除、严格文本校验、单图单请求、PNG/JPEG/WebP 内容解析、12 张/10MB 限制、灯箱、级联清理、R2 `posts/`。
- **交通**：9 条 DEMO 线路/23 站点 SVG 查看器、图例/站点详情/线路高亮/缩放平移/键盘、admin/owner 维护编辑、D1 版本冲突 409、JSON/SVG/PNG 导出。
- **Wiki/CMS**：6 栏目/30 页 DEMO 页面树、面包屑、移动目录、服务端搜索、设施筛选/可点击分布图、严格 Markdown、admin/owner 页面/导航/配图 CRUD、版本冲突、安全预览、R2 `wiki/`；新建/编辑页使用分栏 Markdown 编辑器（源码行号、21 个纯 SVG 图标工具栏按钮、实时安全预览、分栏/源码/预览/全屏、字数统计与滚动同步控制）。
- **账户与角色**：注册、邮箱验证/重发、忘记/重置密码、验证码过期/次数/一次性消费、用户名/密码修改、限流、会话撤销、登录会话旋转、用户列表与角色调整（不能改自己、admin 边界、至少保留一个 owner）。
- **站点配置（OPT-04）**：`/admin/settings`（仅 admin/owner，noindex）在线编辑站点名称/眉标/标语/简介、主服务器地址/版本/加入链接、地区节点、中文 Mod 链接与 QQ 群；配置写入 D1 `site_settings`（迁移 0003），公开页面与服务器状态读取最新配置，缺失时回退静态默认值；API 带角色、CSRF 与输入校验。
- **瓦片管理**：`/admin/tiles` 维度切换/统计/搜索、1024 PNG 严格解析、8MB、正负坐标文件名、本地预览、新增/替换 ETag 并发保护、同字节重传修订、覆盖层优先、删除确认、`tiles/uploads/` 隔离。
- **生产运维工具**：`check:production`、`db:cleanup:test`、部署 dry-run、R2 重试日志、DEMO/测试数据明确标识。
- **质量与文档**：axe 无障碍、键盘/减少动效、触屏仿真、缓存/安全头、内部链接爬取、重启持久化、R2 重试故障注入；测试指南、部署说明、状态跟踪、测试报告、设计系统、素材清单与交付索引。
- **服务器状态与连接信息**：首页右侧展示服务器状态——5 个地区节点分别显示在线状态与握手延迟（RainAPI 探测，服务端缓存 45 秒），在线人数单独显示（取首个在线节点）；在线玩家样本按可见玩家与匿名玩家分组，可用键盘折叠；首页不展示服务器地址、版本或 Mod 链接。关于页展示 5 个地区地址（浙江 zj、江苏 js、山东 sd、湖北 hb、香港 hk，域名 `worldeternal.xyz`；香港 20:00 开放）、版本 `26.2 Fabric`、6 个中文必备 Mod 链接（书架、聊天头像、架构 API、森罗物语：厨房、森罗物语：酒馆、Forge 配置接口移植）并支持点击复制。Hero「加入服务器」跳转到 `/about#join`，右侧「加入 QQ 官群」指向群 730743375 的 QQ 群卡片协议。
- **视觉改版**：Gale 风格深色蓝调皮肤、占位主视觉、蓝/深色卡片、管理页深色横幅、页脚深色门户样式；首页按 Gale 结构重排为全幅 Hero + 左侧内容流 / 右侧信息栏两栏布局；Hero 主按钮为「加入服务器」，「查看地图」位于服务器信息卡；主题控件只切换浅色/深色（无「跟随系统」，首次访问默认浅色）。

## 4. D-01~D-08 最终执行口径

| 决定 | 执行结果 |
|---|---|
| D-01 B | 七类标注含“基地”，不含“商店” |
| D-02 | 先做站点/API/D1 健康 `/api/health`；Minecraft 游戏服状态预留，不伪造在线 |
| D-03 B | 交通编辑由 admin/owner 保存到 D1（版本）、并保留 JSON/SVG/PNG 导出 |
| D-04 B | 未获逐项授权的旧素材不作为真实内容；Wiki/交通/地图/设施/成员均为明确 DEMO 或待补充 |
| D-05 A | 严格 Markdown，禁止原始 HTML；设施表/分布图由结构化数据渲染 |
| D-06 A | owner 可管理其他 owner，但不能改自己的角色；系统至少保留一个 owner |
| D-07 B | 本地与构建优先，Cloudflare 线上测试站后置；线上未验证项已列出 |
| D-08 A | 认证核心提前到 Phase 1；完整账户/管理台在 Phase 6 收口 |

## 5. 交付文件索引

| 文件 | 用途 |
|---|---|
| [README.md](README.md) | 原始任务/README 规格 |
| [REQUIREMENTS.md](REQUIREMENTS.md) | 逐项需求基线 |
| [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) | 需求—实现—测试状态与更新记录 |
| [TEST_REPORT.md](TEST_REPORT.md) | Phase 1–8 测试记录、证据、边界 |
| [TESTING_GUIDE.md](TESTING_GUIDE.md) | 非程序员本地验收指南 |
| [DEPLOYMENT.md](DEPLOYMENT.md) | 本地运行与 Cloudflare 部署、迁移、密钥、生产清理 |
| [UNCONNECTED_ASSETS.md](UNCONNECTED_ASSETS.md) | 尚未接入的真实素材与配置清单 |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | 设计 token、组件、主题、响应式与阶段检查 |
| [PROJECT_AUDIT.md](PROJECT_AUDIT.md) | Phase 0 审计与 D-01~D-08 确认记录 |
| `reports/phase-1` 至 `reports/phase-7`、`reports/redesign` | 各阶段本机截图、Gale 视觉改版截图与 Playwright 报告（不进入 Git） |

核心代码目录：`src/pages`（页面与 API）、`src/lib`（存储/校验/权限/渲染）、`src/components`、`src/scripts`、`migrations`、`scripts`、`tests`。

## 6. 已知风险与未接入项

1. **真实内容未接入**：已由用户补充 5 个地区服务器地址、版本 `26.2 Fabric`、6 个必备 Mod 与 QQ 官群 730743375；成员名单、真实地图/Wiki/线路/设施/社区资料仍未接入；上线前必须按 [UNCONNECTED_ASSETS.md](UNCONNECTED_ASSETS.md) 获取授权和提供数据，不得把 DEMO 写成真实。
2. **线上未验证**：没有 Cloudflare 测试站链接；HTTPS/Secure/HSTS、边缘压缩、生产 D1/R2、真实邮件与线上账号清理都需在生产环境完成并补记证据。
3. **R2 故障**：删除/替换重试有 mock 故障注入测试，但没有真实 R2 断网演练；对象清理失败会保留数据库记录/记录日志，需线上监控。
4. **依赖审计**：`@axe-core/playwright` 为开发依赖；`ws` 已 override 至 8.23.4；`npm audit` 仍余 6 项构建工具链公告（Astro 的 svgo/css-select/css-what/domutils，4 moderate、2 high），未采用会破坏版本的强制降级；上线前应跟随上游升级并复审计。
5. **外部状态接口**：首页实时状态依赖第三方 RainAPI（`rainapi.top`）与 DoH 解析 SRV/A；无 SLA，受其频率限制（10 次/30 秒）影响。服务端结果缓存 45 秒，并优先使用上次成功解析的 DNS；接口失败时节点显示「暂不可用」，不影响页面其余内容。需要更高稳定性时应替换为自建/官方状态 API。
5. **触屏与无障碍**：axe 48 组合 0 违规、CDP 触屏拖拽/双指缩放通过，但没有实体手机/平板手感验证、没有屏幕阅读器人工流程。
6. **Turnstile/可选扩展**：OPT-01 在线玩家列表已完成（首页状态卡内可折叠，按可见玩家与匿名玩家分组）；OPT-04 站点配置台已完成（`/admin/settings`，D1 持久化）。Turnstile（OPT-03）、2.5D/3D 地图（OPT-02）、时间线/更多首页模块（OPT-05）仍未开始，不阻塞已完成基线。

## 7. 最终核验命令

```powershell
npm run check
npm test
npm run test:e2e        # 约 8–9 分钟，会重置本地种子数据
npm run check:production:local
node scripts/run-with-temp.mjs wrangler deploy --dry-run --outdir .wrangler/dry-run
```

首次审阅建议先读 [TESTING_GUIDE.md](TESTING_GUIDE.md)，再按 [DEPLOYMENT.md](DEPLOYMENT.md) 决定是否进入生产部署。本文不把未提供的线上资源写成已完成。
