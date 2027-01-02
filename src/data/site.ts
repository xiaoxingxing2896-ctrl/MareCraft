export const site = {
  name: 'MareCraft',
  eyebrow: 'MARECRAFT / WORLD PORTAL',
  tagline: '把世界，建成故事。',
  description:
    'MareCraft 的世界门户：地图、Wiki、地狱交通、建设记录与社区，在这里汇成同一张世界地图。',
  // 管理员补充的服务器资料；空字段仍在页面中回退为“待补充”。
  server: {
    address: 'zj.worldeternal.xyz',
    version: '26.2 Fabric',
    joinUrl: '',
    addresses: [
      { region: '浙江', host: 'zj.worldeternal.xyz' },
      { region: '江苏', host: 'js.worldeternal.xyz' },
      { region: '山东', host: 'sd.worldeternal.xyz' },
      { region: '湖北', host: 'hb.worldeternal.xyz' },
      { region: '香港', host: 'hk.worldeternal.xyz', note: '20:00 开放' },
    ],
    mods: [
      { name: '书架', url: 'https://modrinth.com/mod/bookshelf-lib' },
      { name: '聊天头像', url: 'https://modrinth.com/mod/chat-heads' },
      { name: '架构 API', url: 'https://modrinth.com/mod/architectury-api' },
      { name: '森罗物语：厨房', url: 'https://modrinth.com/mod/kaleidoscope-cookery' },
      { name: '森罗物语：酒馆', url: 'https://modrinth.com/mod/kaleidoscopetavern' },
      { name: 'Forge 配置接口移植', url: 'https://modrinth.com/mod/forge-config-api-port' },
    ],
  },
  community: {
    qqGroupNumber: '730743375',
    qqGroupJoinUrl:
      'mqqapi://card/show_pslcard?src_type=internal&version=1&uin=730743375&card_type=group&source=qrcode',
  },
} as const;

export const navItems = [
  { href: '/', label: '首页' },
  { href: '/about', label: '服务器介绍' },
  { href: '/map', label: '地图' },
  { href: '/history', label: '社区' },
  { href: '/transit', label: '地狱交通' },
  { href: '/wiki', label: 'Wiki' },
  { href: '/thanks', label: '特别鸣谢' },
] as const;

export const roleLabels = {
  user: '玩家',
  admin: '管理员',
  owner: '所有者',
} as const;

export const gameplayExamples = [
  {
    key: 'explore',
    title: '探索',
    copy: '从出生点出发，沿着共同走过的路，找到农场、地标和朋友的家。',
  },
  {
    key: 'build',
    title: '建造',
    copy: '把想法变成可以走进去的空间，也把每一次改动留在建设记录里。',
  },
  {
    key: 'gather',
    title: '相聚',
    copy: '在地图、Wiki 与交通图之间，把共同生活的细节慢慢补齐。',
  },
] as const;

export const relatedLinks = [
  {
    label: 'GitHub 项目仓库',
    href: 'https://github.com/xiaoxingxing2896-ctrl/MareCraft',
    note: '查看网站重构的需求与源码。',
  },
] as const;
