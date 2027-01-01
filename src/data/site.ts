export const site = {
  name: 'MareCraft',
  eyebrow: 'MARECRAFT / WORLD PORTAL',
  tagline: '把世界，建成故事。',
  description:
    'MareCraft 的世界门户：地图、Wiki、地狱交通、建设记录与社区，在这里汇成同一张世界地图。',
  // 真实资料尚未提供。空字符串会在页面中显示为“待补充”，不要用示例文字冒充。
  server: {
    address: '',
    version: '',
    joinUrl: '',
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
