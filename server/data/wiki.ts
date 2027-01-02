import type { WikiArticle, WikiContent, WikiGroup } from '#shared/wiki'

const widgets: Record<string, WikiArticle['widget']> = {
  start: 'guide',
  facilities: 'facilities',
  'map/overview': 'map',
  'reference/changelog': 'transit',
  ne: 'transit',
  'ne/overview': 'lines',
  'ne/line': 'stations',
  'ne/map': 'transit'
}
const part = (heading: string, text: string, example?: string) =>
  ['## ' + heading, text, example && '```\n' + example + '\n```'].filter(Boolean).join('\n\n')
const page = (slug: string, title: string, description: string, ...sections: string[]): WikiArticle => ({
  path: '/wiki/' + slug,
  widget: widgets[slug] || 'article',
  title,
  description,
  markdown: sections.join('\n\n')
})
const command = (slug: string, name: string, summary: string, usage: string, example: string, tip: string) =>
  page('command' + (slug ? '/' + slug : ''), name, summary, part('如何使用', usage, example), part('使用提示', tip))

const groups: WikiGroup[] = [
  {
    name: '新手指南',
    icon: 'compass',
    description: '从连接服务器到安顿第一个家。',
    pages: [
      page(
        'start',
        '新手指南',
        '第一次来到 MareCraft，可以按顺序完成这五步。',
        part(
          '进服前',
          '从服务器公告确认当前游戏版本、地址和加入条件。网站账户用于发表记录，游戏内的身份验证按服务器提示完成。'
        ),
        part('进服后', '先记住出生点，再准备食物、床和基础工具。选好地点后记录坐标，确认附近没有其他玩家的工程。')
      ),
      page(
        'start/01-join',
        '加入服务器',
        '准备客户端并完成第一次连接。',
        part('检查版本', '在启动器中新建与服务器版本一致的配置。初次连接建议只启用公告要求的模组，以便判断连接问题。'),
        part(
          '添加服务器',
          '从游戏主菜单进入多人游戏，选择添加服务器，填入公告中的地址。连接后查看聊天栏中的注册或登录提示。'
        ),
        part('无法连接', '版本不符时检查启动配置。若提示尚未获得许可，向管理员提供游戏名和报错截图，勿附上密码。')
      ),
      page(
        'start/02-first-hour',
        '第一个小时',
        '找到出生点，建立临时补给点。',
        part('记下回程地点', '用 F3 记录维度与 XYZ 坐标。到达公共交通入口后，再记下站名，回程时可用线路图确认换乘。'),
        part('准备过夜', '收集木材、石料与食物，做一张床并在主世界设置复活点。路过公共农田时，把收获的作物补种好。')
      ),
      page(
        'start/03-rules',
        '共同建设',
        '开工前先确认边界和使用约定。',
        part('选址', '沿施工范围走一圈，检查告示牌、地下线路与预留区域。靠近其他工程时，先和建设者商量。'),
        part(
          '公共机器',
          '按现场说明使用。遇到停机或物品堆积，记下维度和坐标，请维护者处理。具体规则以最新服务器公告为准。'
        )
      ),
      page(
        'start/04-commands',
        '常用指令',
        '把回家、公共传送和玩家传送分开记。',
        part('公共地点', '输入 /warp 查看开放的传送点。地点名称以游戏列表为准。', '/warp'),
        part('个人地点', '先用 /sethome 保存位置，再用 /home 返回。使用 /homes 可以查看已保存的名字。', '/homes'),
        part('和朋友会合', '/tpa 请求前往对方身边，/tpahere 请求对方来你这里。先确认落脚点安全。')
      ),
      page(
        'start/05-where-to-ask',
        '寻求帮助',
        '描述问题时，提供对方可以复查的线索。',
        part(
          '找谁处理',
          '公共机器先看入口处的维护说明。连接问题在服务器交流渠道联系管理员。普通指令问题可先查阅指令目录。'
        ),
        part('描述现场', '附上时间、维度、坐标和操作步骤。如果有截图，请先遮住私聊与个人信息。')
      )
    ]
  },
  {
    name: '设施手册',
    icon: 'tools',
    description: '按区域、用途和开放状态查找设施。',
    pages: [
      page('facilities', '设施总表', '查看设施的位置、用途和使用说明。进入机器前请留意现场标识。'),
      page(
        'facilities/villager-hall',
        '村民交易所',
        '通过村民交易获得附魔书、工具与装备。',
        part('准备材料', '带上绿宝石、普通书和足够的背包空间。先找到标有目标附魔及等级的交易单元，再核对交易价格。'),
        part('补货与离开', '交易项出现红叉时等待村民补货。离开前关闭通道门，保留工作站与村民的位置。')
      ),
      page(
        'facilities/iron-farm',
        '铁农场',
        '了解铁锭的收集方式与常见停机原因。',
        part('收集', '先确认机器是否开放，按标识从输出端取用物品。分拣器中的占位物品需要留在原位。'),
        part('没有产出', '先查看仓储是否已满，再确认附近区块是否加载。不要移动床、村民或工作站。')
      ),
      page(
        'facilities/mob-farm',
        '刷怪与经验农场',
        '选择合适的维度和刷怪设施。',
        part('出发前', '修好武器、留出背包空间并存放贵重物品。到达后先看安全区和挂机点的标记。'),
        part('使用顺序', '确认上一位玩家已经结束操作。在指定位置处理怪物，离开前检查经验球和掉落物是否已清理。')
      ),
      page(
        'facilities/cobblestone',
        '刷石机',
        '在主城获取建筑石材。',
        part('开机之前', '查看输出箱的剩余容量，确认机器内部无人施工。若正在运行，先询问当前使用者。'),
        part('停止运行', '按现场标牌关机，等待最后一批石料进入收集区，再取出成品。发现堵塞请先联系维护者。')
      ),
      page(
        'facilities/07',
        '整理设施资料',
        '记录一台公共机器从入口到停机的完整流程。',
        part(
          '资料模板',
          '把入口与挂机点分开填写，并注明坐标所属的维度。',
          '设施名称和用途\n所在维度 / 入口 XYZ / 最近车站\n开放状态 / 维护者\n启动与停机步骤\n取用范围和注意事项'
        )
      )
    ]
  },
  {
    name: '地图与坐标',
    icon: 'map',
    description: '从设施示意图找到入口，读懂三轴坐标。',
    pages: [
      page(
        'map/overview',
        '设施分布图',
        '点击示意图上的标记查看对应指南。图中布局用于导航，实际距离请在游戏内确认。',
        part(
          '读取坐标',
          '在 Java 版按 F3，找到 XYZ 一行。X 向东增大，Y 表示高度，Z 向南增大。分享坐标时标明所在维度。',
          '主世界  X 120  Y 64  Z -80'
        ),
        part(
          '跨维度旅行',
          '主世界与下界常用 8 比 1 估算水平位置。将主世界的 X 和 Z 各除以 8 即可估算下界目标，Y 需要另选安全高度。'
        ),
        part('线路图坐标', '线路图中的坐标表示图面位置。游戏内导航请使用设施入口的 XYZ。')
      )
    ]
  },
  {
    name: '参考资料',
    icon: 'book-open',
    description: '查阅术语、装备建议和反馈模板。',
    pages: [
      page(
        'reference/glossary',
        '术语表',
        '服务器交流中常见的简称。',
        part('生电', '生存模式下利用红石、实体行为和游戏机制实现自动化。常见工程有农场、仓储系统和运输线路。'),
        part(
          '区块与加载',
          '区块的水平范围是 16 × 16 格。许多机器需要附近区块持续加载，并满足相应的实体或随机刻条件才能运转。'
        ),
        part('挂机点', '玩家停留以维持设施运行的位置。位置会影响刷怪范围与效率，优先使用标记好的平台。'),
        part('掉落物与分拣', '掉落物是尚未进入容器或背包的物品实体。分拣器按种类分配物品，内部保留的样品用于判断种类。')
      ),
      page(
        'reference/gear',
        '装备与附魔',
        '为长途探索和日常采集准备两套常用工具。',
        part('采集', '精准采集保留原方块，时运增加部分矿物的掉落量。这两项附魔互斥，适合分开准备两把镐。'),
        part('远行', '优先检查耐久度与食物，携带备用方块。探索下界时准备抗火药水，使用鞘翅前检查烟花和可降落区域。'),
        part(
          '维护装备',
          '经验修补会消耗经验球来恢复装备耐久。修复某件工具时，将它拿在手中并暂时卸下其他需要修复的装备。'
        )
      ),
      page(
        'reference/changelog',
        '变更记录',
        '追踪站点中的公开资料。',
        part('站点功能', '历程记录收录玩家发布的建设与旅行手记。交通条目根据已发布的线路图生成，当前版本可在本页查看。')
      ),
      page(
        'reference/report',
        '反馈与报错',
        '把复现问题所需的信息发给对应维护者。',
        part(
          '设施异常',
          '先记录现场状态，再联系设施负责人。',
          '发生时间：\n设施名与所在维度：\n入口 XYZ：\n操作步骤：\n实际现象：'
        ),
        part(
          'Wiki 勘误',
          '附上文章地址、段落及核对来源，发到服务器交流渠道。',
          '文章链接：\n需要更正的内容：\n建议改为：\n核对依据：'
        )
      )
    ]
  },
  {
    name: '服务器指令',
    icon: 'terminal',
    description: '查找指令用途和可复制的输入示例。',
    pages: [
      command(
        '',
        '/warp',
        '前往公共传送点。',
        '直接输入指令查看列表，指定名称后前往对应位置。',
        '/warp <地点名>',
        '将尖括号及其内容替换为列表中显示的名称。'
      ),
      command(
        'register',
        '/register',
        '按游戏提示注册角色。',
        '若首次登录时收到注册提示，在游戏中输入两次相同的新密码。',
        '/register <密码> <确认密码>',
        '只在游戏内指定的登录界面使用。为网站和游戏分别设置密码。'
      ),
      command(
        'login',
        '/login',
        '完成游戏内身份验证。',
        '进入服务器并看到登录提示后输入密码。',
        '/login <密码>',
        '登录前确认连接的服务器地址正确。'
      ),
      command(
        'home-homes',
        '/home 和 /homes',
        '查看并返回个人传送点。',
        '用 /homes 查看已保存的名字，再指定要去的地点。',
        '/home <名称>',
        '首次使用前需要通过 /sethome 保存位置。'
      ),
      command(
        'setwarp',
        '/setwarp',
        '为管理员提供公共传送点设置说明。',
        '在准备好的安全位置执行指令。',
        '/setwarp <地点名>',
        '需要相应权限。先检查已有名称，避免覆盖正在使用的传送点。'
      ),
      command(
        'sethome',
        '/sethome',
        '保存当前位置作为个人传送点。',
        '站在安全的实体方块上，面向希望返回时看到的方向。',
        '/sethome <名称>',
        '用 /homes 确认保存结果，传送点数量以游戏提示为准。'
      ),
      command(
        'tpa',
        '/tpa',
        '申请前往另一位玩家身边。',
        '先和对方确认目的地，再发送请求并等待回应。',
        '/tpa <玩家名>',
        '对方同意后，等待传送倒计时结束。'
      ),
      command(
        'tpahere',
        '/tpahere',
        '邀请另一位玩家到自己的位置。',
        '检查身边的落脚空间再发出邀请。',
        '/tpahere <玩家名>',
        '收到邀请时确认发送者和目的地，再按聊天栏提示操作。'
      )
    ]
  },
  {
    name: '下界交通',
    icon: 'swap',
    description: '查看已发布的线路、车站与换乘关系。',
    pages: [
      page(
        'ne',
        '交通系统简介',
        '线路和站点资料与站内交通图同步。',
        part(
          '规划行程',
          '先在站点目录查出发站和目的站，比较两站经过的线路。如果没有共同线路，在图上查找相交的换乘站。'
        ),
        part('分享目的地', '点击车站，使用复制定位链接。接收者打开链接时会直接看到该站的详情。')
      ),
      page('ne/overview', '线路概况', '按线路颜色和编号查询沿途车站。'),
      page('ne/line', '站点概况', '搜索站名、英文名或岔路口编号，点击结果在交通图中定位。'),
      page(
        'ne/map',
        '图例与告示牌',
        '地图上的形状区分站点类型，颜色区分线路。',
        part('圆形与虚线', '圆形代表普通车站，虚线圆表示暂未运营。出行前确认目的站已经开放。'),
        part('换乘与岔路', '中间带横条的长圆形是换乘站，带两道竖线的是岔路口。经过岔路时可对照编号和方向。')
      )
    ]
  }
]

export const defaultWiki: WikiContent = {
  title: '服务器 Wiki',
  description: '从第一次进服到寻找公共设施，按主题查阅 MareCraft 的游戏指南。',
  reportPath: '/wiki/reference/report',
  groups,
  points: [
    { label: '出生区', path: '/wiki/start/02-first-hour' },
    { label: '交易所', path: '/wiki/facilities/villager-hall' },
    { label: '经验农场', path: '/wiki/facilities/mob-farm' },
    { label: '铁农场', path: '/wiki/facilities/iron-farm' },
    { label: '刷石机', path: '/wiki/facilities/cobblestone' },
    { label: '下界交通', path: '/wiki/ne' }
  ],
  facilities: [
    {
      name: '村民交易所',
      area: '主城地下',
      coords: '23 / 65 / 589',
      status: '已开放',
      use: '附魔书、装备',
      path: '/wiki/facilities/villager-hall'
    },
    {
      name: '附魔房',
      area: '交易所内',
      coords: '',
      status: '已开放',
      use: '附魔台',
      path: '/wiki/facilities/villager-hall'
    },
    { name: '末地小黑塔', area: '末地', coords: '', status: '已开放', use: '经验', path: '/wiki/facilities/mob-farm' },
    {
      name: '猪人塔',
      area: '下界',
      coords: '',
      status: '已开放',
      use: '经验、黄金',
      path: '/wiki/facilities/mob-farm'
    },
    { name: '铁农场', area: '待补充', coords: '', status: '待补充', use: '铁锭', path: '/wiki/facilities/iron-farm' },
    {
      name: '刷怪塔',
      area: '待补充',
      coords: '',
      status: '待补充',
      use: '怪物掉落物',
      path: '/wiki/facilities/mob-farm'
    },
    {
      name: '刷石机',
      area: '主城广场',
      coords: '310 / 63 / 366',
      status: '已开放',
      use: '石料',
      path: '/wiki/facilities/cobblestone'
    }
  ]
}
