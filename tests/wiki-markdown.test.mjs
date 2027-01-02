import assert from 'node:assert/strict'
import test from 'node:test'
import { renderWikiMarkdown, wikiImageSources } from '../shared/wiki-markdown.ts'

test('Wiki publication only uses image URLs rendered by the Markdown parser', () => {
  const source = [
    '![插图](/one.png "说明")',
    '[![图片][photo]](/wiki/start)',
    '[photo]: /two.webp',
    '~~~\n![代码示例](/not-used.png)\n~~~',
    '[链接](/link.png)',
    '<img src="/html.png">',
    '![图片](data:image/png;base64,ab)'
  ].join('\n\n')
  assert.deepEqual([...wikiImageSources(source)], ['/one.png', '/two.webp'])
})

test('Wiki Markdown preserves section anchors, handles repeated titles and keeps example text intact', () => {
  const html = renderWikiMarkdown('## 提示\n\n**加粗**\n\n## 提示\n\n~~~\n/home <家>\n~~~')
  assert.match(html, /id="提示"><a href="#提示">/)
  assert.match(html, /id="提示-2"><a href="#提示-2">/)
  assert.match(html, /<strong>加粗<\/strong>/)
  assert.match(html, /aria-label="复制示例"/)
  assert.match(html, /<code>\/home &lt;家&gt;/)
  assert.match(renderWikiMarkdown('## 提示'), /id="提示"/)
})

test('Wiki Markdown handles links, tables and images and escapes embedded HTML', () => {
  const html = renderWikiMarkdown(
    [
      '## [站点目录](/wiki/ne/line)',
      '|位置|数值|\n|---|---|\n|起点|42|',
      '![示意图](/image.png)',
      '<script>alert(1)</script>',
      '[链接](javascript:alert(1))',
      '![图片](data:image/png;base64,ab)'
    ].join('\n\n')
  )
  assert.match(html, /<a href="\/wiki\/ne\/line">站点目录<\/a>/)
  assert.match(html, /<td>42<\/td>/)
  assert.match(html, /<img src="\/image.png" alt="示意图"/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script>|href="javascript:|src="data:/)
})
