const notice = '> **DEMO 示例内容。** 真实服务器 Wiki 正文尚未确认授权；以下文字只用于演示栏目结构、链接、表格与搜索，不代表当前服务器规则。';

function md(...blocks) {
  return [notice, ...blocks].join('\n\n');
}

export const wikiSections = [
  { key: 'start', label: '新手线', short_label: '新手', tag: 'START', sort_order: 1 },
  { key: 'facilities', label: '设施手册', short_label: '设施', tag: 'FACILITIES', sort_order: 2 },
  { key: 'map', label: '地图与坐标准则', short_label: '地图', tag: 'MAP', sort_order: 3 },
  { key: 'reference', label: '参考资料', short_label: '参考', tag: 'REFERENCE', sort_order: 4 },
  { key: 'command', label: '服务器指令', short_label: '指令', tag: 'COMMAND', sort_order: 5 },
  { key: 'ne', label: '地狱交通文档', short_label: '地狱交通', tag: 'NETHER', sort_order: 6 },
];

export const wikiPages = [
  {
    section: 'start', slug: 'start', title: '新手线总览', nav_label: '新手线总览', nav_short: '总览', sort_order: 1,
    body_md: md(
      '## 从这里开始',
      '新手线把“第一次进入世界”拆成五个小步骤。每一页都只回答一个问题，读完后可以从底部进入下一篇。',
      '1. [如何加入服务器](/wiki/start-01)\n2. [主世界第一站](/wiki/start-02)\n3. [资源、食物与安全](/wiki/start-03)\n4. [认识地图与标注](/wiki/start-04)\n5. [遇到问题如何求助](/wiki/start-05)',
      '> 提示：这些步骤是 DEMO 示例，真实加入方式与服务器规则待管理员补充。',
    ),
  },
  {
    section: 'start', slug: 'start-01', title: '如何加入服务器', nav_label: '01 如何加入', nav_short: '01', sort_order: 2,
    body_md: md(
      '## 加入前需要准备',
      '- 确认游戏版本与服务器要求一致；真实地址与版本仍标记为“待补充”。',
      '- 准备一个常用邮箱，用于注册站点账号。',
      '- 阅读 [服务器介绍](/about) 与 [社区规则说明](/history)。',
      '## 注册与登录',
      '站点账号和游戏账号是两套身份。注册并登录后，才能发布建设记录、保存标注与参与 Wiki 维护。',
    ),
  },
  {
    section: 'start', slug: 'start-02', title: '主世界第一站', nav_label: '02 主世界第一站', nav_short: '02', sort_order: 3,
    body_md: md(
      '## 出生点附近',
      '示例路线从出生点出发，先认识公共道路、仓库与告示牌，再决定自己的第一个落脚点。',
      '- 不要在主路中央建造，给其他玩家留出通行和扩建空间。',
      '- 离开前记下坐标，并在 [Minecraft 地图](/map) 上确认方向。',
      '- 找到可用的公共设施后，回到 [设施总表](/wiki/facilities) 查看开放状态。',
    ),
  },
  {
    section: 'start', slug: 'start-03', title: '资源、食物与安全', nav_label: '03 资源与食物', nav_short: '03', sort_order: 4,
    body_md: md(
      '## 基础资源',
      '示例建议先建立稳定的食物来源，再考虑铁、红石与经验。不同资源点可能属于公共设施，也可能属于其他玩家的基地。',
      '| 需求 | 示例做法 | 注意事项 |\n| --- | --- | --- |\n| 食物 | 小型农田与储物箱 | 不要占用公共通道 |\n| 照明 | 火把、灯笼与围墙 | 避免影响邻近建筑 |\n| 工具 | 公共设施借用 | 使用后归位 |',
      '## 安全边界',
      '未经允许不要进入标为私有或正在施工的区域。私有标注只有作者和管理员可以管理。',
    ),
  },
  {
    section: 'start', slug: 'start-04', title: '认识地图与标注', nav_label: '04 地图与标注', nav_short: '04', sort_order: 5,
    body_md: md(
      '## 地图怎么读',
      '地图使用 Minecraft 的 X/Z 坐标，北向上、Z 向南。左侧列表可以搜索、按类别和可见性筛选，点击后会在地图上高亮。',
      '## 标注是什么',
      '标注有出生点、建筑、农场、矿洞、地标、基地、其他七类。公开标注所有人可见，私有标注只对作者和管理员可见。',
      '继续阅读：[如何阅读地图与标注](/wiki/map-reading)。',
    ),
  },
  {
    section: 'start', slug: 'start-05', title: '遇到问题如何求助', nav_label: '05 求助与反馈', nav_short: '05', sort_order: 6,
    body_md: md(
      '## 求助前先检查',
      '1. 是否登录了正确的账号？\n2. 是否在正确的地图维度？\n3. 是否把问题描述、发生时间与截图整理完整？',
      '## 反馈渠道',
      '当前示例频道在 [反馈与报错指南](/wiki/reference-feedback) 中说明。正式联系方式待管理员补充。',
      '> 如果只是操作问题，先看 [常见问题](/wiki/reference-faq)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities', title: '设施总表与分布图', nav_label: '设施总表', nav_short: '总表', sort_order: 1,
    body_md: md(
      '## 设施总表',
      '下面是 DEMO 设施手册的总表。可以按状态筛选或搜索设施名、区域与编号；页面下方的分布示意图可点击编号跳到对应设施说明。',
      '真实设施名称、状态、产出与负责人尚未确认，所有设施都标为示例。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-exchange', title: '交易所', nav_label: '交易所', nav_short: '交易', sort_order: 2,
    body_md: md(
      '## 交易所',
      '示例设施：用于村民交易与公共物资交换。真实位置、开放时间、交易规则与负责人待补充。',
      '- 状态口径：已开放 / 建设中 / 待补充。\n- 区域：主世界 · 中央平原（示例）。\n- 管理员：DEMO 值班组。',
      '返回 [设施总表](/wiki/facilities) 或 [查看全部设施分布图](/wiki/facilities#facility-map)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-iron-farm', title: '铁农场', nav_label: '铁农场', nav_short: '铁', sort_order: 3,
    body_md: md(
      '## 铁农场',
      '示例设施：公共铁锭产出点。实际效率、挂机规则与是否允许 AFK 待确认。',
      '请不要长时间占用挂机位，也不要破坏红石与漏斗结构。返回 [设施总表](/wiki/facilities)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-xp-farm', title: '经验农场', nav_label: '经验农场', nav_short: '经验', sort_order: 4,
    body_md: md(
      '## 经验农场',
      '示例设施：用于获取经验值的公共农场。正式开放状态、怪物类型与安全说明待补充。',
      '使用时请自带武器与食物，离开前关闭不必要的开关。返回 [设施总表](/wiki/facilities)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-cobblestone', title: '刷石机', nav_label: '刷石机', nav_short: '刷石', sort_order: 5,
    body_md: md(
      '## 刷石机',
      '示例设施：公共圆石来源。请按标识使用，不要改动活塞、岩浆和水流。',
      '正式位置与可用状态待管理员确认。返回 [设施总表](/wiki/facilities)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-tree-farm', title: '树场', nav_label: '树场', nav_short: '树', sort_order: 6,
    body_md: md(
      '## 树场',
      '示例设施：用于获取木头与树苗。目前示例状态为“建设中”，真实施工安排待补充。',
      '不要种植与服务器规则不符的植物。返回 [设施总表](/wiki/facilities)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-villager-hall', title: '村民交易厅', nav_label: '村民交易厅', nav_short: '村民', sort_order: 7,
    body_md: md(
      '## 村民交易厅',
      '示例设施：集中提供村民交易。真实村民职业、交易刷新规则与保护范围待补充。',
      '请勿随意破坏讲台或工作站。返回 [设施总表](/wiki/facilities)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-item-sorter', title: '物品分类系统', nav_label: '物品分类', nav_short: '分类', sort_order: 8,
    body_md: md(
      '## 物品分类系统',
      '示例设施：将公共仓库中的物品按类别分拣。目前示例状态为“待补充”，正式结构尚未设计。',
      '返回 [设施总表](/wiki/facilities) 或 [阅读地图与坐标准则](/wiki/map-overview)。',
    ),
  },
  {
    section: 'facilities', slug: 'facilities-guide', title: '设施建设与使用规范', nav_label: '建设规范', nav_short: '规范', sort_order: 9,
    body_md: md(
      '## 示例规范',
      '- 公共设施需要留出通道与维护空间。\n- 新增大型设施前先在地图标注或建设中记录中说明。\n- 使用后恢复开关、关门并归还工具。',
      '以上是 DEMO 示例，正式规则待管理员补充。',
    ),
  },
  {
    section: 'map', slug: 'map-overview', title: '地图与坐标准则', nav_label: '地图与坐标准则', nav_short: '地图', sort_order: 1,
    body_md: md(
      '## 坐标约定',
      'X 向东增大，Z 向南增大；地图上方为北。传送点与设施应写明维度、X、Y、Z，避免只写“在出生点附近”。',
      '地图页支持三维度切换、坐标跳转、按类别/可见性筛选和 “仅我的” 筛选。',
      '继续阅读：[如何阅读地图与标注](/wiki/map-reading)。',
    ),
  },
  {
    section: 'map', slug: 'map-reading', title: '如何阅读地图与标注', nav_label: '阅读地图与标注', nav_short: '阅读', sort_order: 2,
    body_md: md(
      '## 图例与颜色',
      '地图上的标注按七类显示颜色与符号；覆盖层优先于同坐标的底图。DEMO 瓦片只用于演示，不代表真实地形。',
      '## 标注管理',
      '登录用户可以新增、编辑、删除自己的标注。私有标注只有作者本人与管理员可见；公开标注所有人可浏览。',
      '返回 [地图页](/map) 或 [设施总表](/wiki/facilities)。',
    ),
  },
  {
    section: 'reference', slug: 'reference-glossary', title: '常用术语表', nav_label: '术语表', nav_short: '术语', sort_order: 1,
    body_md: md(
      '## 术语',
      '| 术语 | 示例解释 |\n| --- | --- |\n| 出生点 | 新玩家进入世界后的起点 |\n| 覆盖层 | 显示在基础地图之上的补充图层 |\n| 换乘站 | 属于两条或更多交通线路的站点 |\n| AFK | 暂时离开键盘或设备 |',
      '真实服务器的专有术语待补充。',
    ),
  },
  {
    section: 'reference', slug: 'reference-gear', title: '装备与附魔参考', nav_label: '装备与附魔', nav_short: '装备', sort_order: 2,
    body_md: md(
      '## 示例装备清单',
      '- 探索：食物、火把、方块、备用工具。\n- 交通：地图坐标、返回方式、紧急传送约定。\n- 建设：脚手架、储物箱、照明。',
      '正式装备要求与附魔限制尚未确认。',
    ),
  },
  {
    section: 'reference', slug: 'reference-changelog', title: '站点与服务器变更日志', nav_label: '变更日志', nav_short: '日志', sort_order: 3,
    body_md: md(
      '## 示例变更记录',
      '- 2027-01-01：建立 Wiki 栏目与 DEMO 页面结构。\n- 2027-01-01：接入安全 Markdown 与服务端搜索。',
      '真实更新日志待管理员维护。',
    ),
  },
  {
    section: 'reference', slug: 'reference-feedback', title: '反馈与报错指南', nav_label: '反馈与报错', nav_short: '反馈', sort_order: 4,
    body_md: md(
      '## 反馈时请提供',
      '1. 发生了什么、你期望什么。\n2. 页面地址或游戏坐标。\n3. 可复现步骤与截图。',
      '请勿在公开页面粘贴密码、会话令牌或其他敏感信息。',
    ),
  },
  {
    section: 'reference', slug: 'reference-faq', title: '常见问题', nav_label: '常见问题', nav_short: 'FAQ', sort_order: 5,
    body_md: md(
      '## 账号与页面',
      '**为什么看不到编辑入口？** Wiki 编辑只对管理员与所有者开放，且服务端会再次校验权限。',
      '**为什么地图没有真实服务器数据？** 真实地址、瓦片与标注尚未确认，当前页面明确显示 DEMO。',
      '**帖子图片为什么最多 12 张？** 这是当前实现的上限，单张图片需逐张上传。',
    ),
  },
  {
    section: 'command', slug: 'command-warp', title: '公共传送点（warp）', nav_label: 'warp', nav_short: 'warp', sort_order: 1,
    body_md: md(
      '## 公共传送',
      '示例命令：`/warp` 查看公共传送点，`/warp <名称>` 前往指定地点。',
      '以上命令为 DEMO 示例，实际命令、权限与可用名称以服务器配置为准。',
    ),
  },
  {
    section: 'command', slug: 'command-register', title: '注册与登录（register/login）', nav_label: 'register / login', nav_short: '登录', sort_order: 2,
    body_md: md(
      '## 游戏内账号',
      '示例命令：`/register` 注册、`/login` 登录。请使用与站点不同的强密码，不要复用邮箱密码。',
      '实际是否要求注册、登录超时与找回方式待确认。',
    ),
  },
  {
    section: 'command', slug: 'command-home', title: '家园传送（home）', nav_label: 'home', nav_short: 'home', sort_order: 3,
    body_md: md(
      '## 家园',
      '示例命令：`/sethome` 设置家园，`/home` 返回家园。正式数量上限与冷却时间待确认。',
      '不要把家园设在公共道路或他人建筑内部。',
    ),
  },
  {
    section: 'command', slug: 'command-tpa', title: '玩家间传送（tpa）', nav_label: 'tpa', nav_short: 'tpa', sort_order: 4,
    body_md: md(
      '## 玩家传送',
      '示例命令：`/tpa` 发送传送请求，`/tpaccept` 接受请求。只接受自己认识或确认过身份的玩家请求。',
      '实际权限与冷却时间以服务器配置为准。',
    ),
  },
  {
    section: 'command', slug: 'command-protect', title: '领地与保护', nav_label: '领地与保护', nav_short: '保护', sort_order: 5,
    body_md: md(
      '## 示例保护说明',
      '公共设施与私人基地可能使用不同的保护方式。请勿在未授权区域破坏、放火或改动红石。',
      '正式保护工具、申请流程与管理员介入方式待补充。',
    ),
  },
  {
    section: 'ne', slug: 'ne-system', title: '地狱交通系统概述', nav_label: '系统概述', nav_short: '系统', sort_order: 1,
    body_md: md(
      '## 示例系统',
      '地狱交通是把主世界地点映射到地狱坐标的公共路线网络。站点与线路结构可在 [地狱交通页](/transit) 查看。',
      '本页只介绍 DEMO 示例系统，真实线路规划待确认。',
    ),
  },
  {
    section: 'ne', slug: 'ne-lines', title: '线路说明', nav_label: '线路说明', nav_short: '线路', sort_order: 2,
    body_md: md(
      '## 示例线路',
      '当前示例包含 9 条线路，其中 7 条主线、2 条支线。每条线路使用颜色区分，换乘站会有外环。',
      '查看 [地狱交通图](/transit) 了解实时交互视图；真实线路名称与走向待补充。',
    ),
  },
  {
    section: 'ne', slug: 'ne-stations', title: '站点与换乘', nav_label: '站点与换乘', nav_short: '站点', sort_order: 3,
    body_md: md(
      '## 站点类型',
      '- 普通站：单个圆点，通常只属于一条线路。\n- 换乘站：多条线路共享，图上多一圈外环。\n- 岔路/支线节点：方形节点，用于支线连接。\n- 暂未运营：虚线边框。',
      '在 [地狱交通图](/transit) 点击站点可查看所属线路、状态与坐标。',
    ),
  },
];

export const demoFacilities = [
  { id: 'demo-facility-exchange', code: 'F01', name: '交易所', page_slug: 'facilities-exchange', region: '主世界 · 中央平原', x: 120, y: 64, z: 80, status: 'open', output: '绿宝石与村民交易', manager: 'DEMO 值班组', note: '示例设施，真实位置待补充。', map_x: 250, map_y: 180, sort_order: 1 },
  { id: 'demo-facility-iron-farm', code: 'F02', name: '铁农场', page_slug: 'facilities-iron-farm', region: '主世界 · 铁傀儡平台', x: 260, y: 70, z: -40, status: 'open', output: '铁锭', manager: 'DEMO 值班组', note: '示例设施，真实效率与 AFK 规则待补充。', map_x: 480, map_y: 150, sort_order: 2 },
  { id: 'demo-facility-xp-farm', code: 'F03', name: '经验农场', page_slug: 'facilities-xp-farm', region: '主世界 · 东侧平台', x: 540, y: 64, z: 160, status: 'open', output: '经验值', manager: 'DEMO 值班组', note: '示例设施，真实怪物类型待补充。', map_x: 720, map_y: 220, sort_order: 3 },
  { id: 'demo-facility-cobblestone', code: 'F04', name: '刷石机', page_slug: 'facilities-cobblestone', region: '主世界 · 西侧公共区', x: -180, y: 62, z: 120, status: 'open', output: '圆石', manager: 'DEMO 值班组', note: '示例设施。', map_x: 200, map_y: 430, sort_order: 4 },
  { id: 'demo-facility-tree-farm', code: 'F05', name: '树场', page_slug: 'facilities-tree-farm', region: '主世界 · 南区', x: 80, y: 64, z: 420, status: 'wip', output: '木头与树苗', manager: 'DEMO 值班组', note: '示例建设中设施。', map_x: 410, map_y: 470, sort_order: 5 },
  { id: 'demo-facility-villager-hall', code: 'F06', name: '村民交易厅', page_slug: 'facilities-villager-hall', region: '主世界 · 东南区', x: 360, y: 64, z: 320, status: 'wip', output: '村民交易', manager: 'DEMO 值班组', note: '示例建设中设施。', map_x: 650, map_y: 430, sort_order: 6 },
  { id: 'demo-facility-item-sorter', code: 'F07', name: '物品分类系统', page_slug: 'facilities-item-sorter', region: '主世界 · 仓库区', x: 620, y: 64, z: 260, status: 'todo', output: '待补充', manager: '待补充', note: '示例待补充设施。', map_x: 820, map_y: 380, sort_order: 7 },
];

