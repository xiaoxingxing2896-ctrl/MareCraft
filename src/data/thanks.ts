export interface ThanksMember {
  name: string;
  initial: string;
}

// 演示名单：真实成员名单尚未确认时使用，页面会明确标注 DEMO。
export const demoThanksMembers: ThanksMember[] = [
  { name: '示例成员 A1', initial: 'A' },
  { name: '示例成员 A2', initial: 'A' },
  { name: '示例成员 B', initial: 'B' },
  { name: '示例成员 C', initial: 'C' },
  { name: '示例成员 D', initial: 'D' },
  { name: '示例成员 F', initial: 'F' },
  { name: '示例成员 H', initial: 'H' },
  { name: '示例成员 J', initial: 'J' },
  { name: '示例成员 Q', initial: 'Q' },
  { name: '示例成员 S', initial: 'S' },
  { name: '示例成员 Y', initial: 'Y' },
  { name: '示例成员 Z', initial: 'Z' },
];

export const openSourceCredits = [
  {
    name: 'mc-map-server',
    role: '前身项目参考：地图、标注与旧站功能说明',
    href: 'https://github.com/xiaoxingxing2896-ctrl/mc-map-server',
  },
  {
    name: 'RyuChan',
    role: '早期网站视觉与页面组织参考',
    href: 'https://github.com/kobaridev/RyuChan',
  },
  {
    name: "Wan's Mcweb",
    role: '早期站点模板与排版参考',
    href: 'https://github.com/wanwanjiean123/Wan-s-Mcweb',
  },
] as const;

