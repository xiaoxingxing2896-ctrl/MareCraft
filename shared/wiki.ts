import { z } from 'zod'

export const wikiWidgets = {
  article: '普通文章',
  guide: '同分类文章目录',
  facilities: '设施总表',
  map: '设施分布图',
  transit: '交通图版本',
  lines: '线路概况',
  stations: '站点概况'
}
export const wikiIcons = [
  'compass',
  'tools',
  'map',
  'book-open',
  'terminal',
  'swap',
  'help-circle',
  'flag',
  'star',
  'location',
  'notification',
  'folder'
] as const
export const facilityStates = ['已开放', '建设中', '待补充'] as const
export const wikiPath = /^\/wiki\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/
const name = z.string().trim().min(1).max(100)
const description = z.string().trim().max(500)
const path = z.string().max(160).regex(wikiPath)
const optionalLink = z.union([path, z.literal('')])
const article = z.object({
  path,
  title: name,
  description,
  widget: z.enum(Object.keys(wikiWidgets) as (keyof typeof wikiWidgets)[]),
  markdown: z.string().max(150000)
})
const group = z.object({
  name,
  description,
  icon: z.enum(wikiIcons),
  pages: z.array(article).max(500)
})
const facility = z.object({
  name,
  area: z.string().trim().max(100),
  use: z.string().trim().max(200),
  status: z.enum(facilityStates),
  coords: z
    .string()
    .trim()
    .max(60)
    .regex(/^(?:-?\d{1,8}\s*\/\s*-?\d{1,8}\s*\/\s*-?\d{1,8})?$/),
  path: optionalLink
})
const content = z.object({
  title: name,
  description,
  reportPath: optionalLink,
  groups: z.array(group).min(1).max(60),
  points: z.array(z.object({ label: name, path })).max(60),
  facilities: z.array(facility).max(500)
})
export type WikiContent = z.infer<typeof content>
export type WikiGroup = z.infer<typeof group>
export type WikiArticle = z.infer<typeof article>
export type WikiFacility = z.infer<typeof facility>
export interface WikiPublication {
  wiki: WikiContent
  revision: number
  updatedAt: string | null
}

const labels: Record<string, string> = {
  title: '标题',
  description: '简介',
  reportPath: '反馈与勘误链接',
  groups: '分类',
  name: '名称',
  icon: '图标',
  pages: '文章',
  path: '文章地址',
  widget: '页面组件',
  markdown: 'Markdown 正文',
  points: '分布图标记',
  label: '标记名称',
  facilities: '设施',
  coords: '坐标（X / Y / Z）',
  status: '状态',
  area: '区域',
  use: '用途'
}
export function parseWiki(value: unknown) {
  const result = content.safeParse(value)
  if (!result.success) {
    const field = result.error.issues[0]!.path.map(key =>
      typeof key === 'number' ? String(key + 1) : labels[String(key)]
    ).join(' ')
    throw new Error('请检查' + (field || ' Wiki 数据'))
  }
  const wiki = result.data
  const paths = new Set<string>()
  const names = new Set<string>()
  for (const group of wiki.groups) {
    if (names.has(group.name)) throw new Error('分类名称重复，请修改“' + group.name + '”')
    names.add(group.name)
    for (const page of group.pages) {
      if (paths.has(page.path)) throw new Error('文章地址重复，请修改 ' + page.path)
      paths.add(page.path)
    }
  }
  if (new Set(wiki.facilities.map(row => row.name)).size !== wiki.facilities.length) throw new Error('设施名称不能重复')
  for (const link of [wiki.reportPath, ...wiki.points.map(p => p.path), ...wiki.facilities.map(f => f.path)]) {
    if (link && !paths.has(link)) throw new Error('找不到关联文章 ' + link)
  }
  return wiki
}
