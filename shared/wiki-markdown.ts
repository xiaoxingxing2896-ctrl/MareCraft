import MarkdownIt from 'markdown-it'

// Only Markdown generates HTML. Keep raw HTML inert in both preview and published articles.
const md = new MarkdownIt({ html: false, breaks: true })
const validate = md.validateLink
md.validateLink = url => validate(url) && !/^data:/i.test(url)

for (const kind of ['fence', 'code_block']) {
  const render = md.renderer.rules[kind]!
  md.renderer.rules[kind] = (...args) =>
    '<div class="code-sample"><button type="button" aria-label="复制示例" class="copy-sample">复制</button>' +
    render(...args) +
    '</div>'
}

// Read the same image tokens that the public article will render, including reference-style images.
export function wikiImageSources(source: string) {
  const sources = new Set<string>()
  for (const token of md.parse(source, {})) {
    for (const child of token.children ?? []) {
      if (child.type !== 'image') continue
      const src = child.attrGet('src')
      if (typeof src === 'string') sources.add(src)
    }
  }
  return sources
}

export function renderWikiMarkdown(source: string) {
  const env = {}
  const tokens = md.parse(source, env)
  const used = new Set<string>()
  for (const [i, token] of tokens.entries()) {
    if (token.type !== 'heading_open') continue
    const inline = tokens[i + 1]!
    const title = md.renderer.renderInlineAsText(inline.children ?? [], md.options, env).trim()
    // Preserve existing Chinese anchors and keep arbitrary headings out of the global name space.
    const base = /^[\u3400-\u9fff]/.test(title) ? title : 'wiki-' + title
    let id = base
    for (let n = 2; used.has(id); n++) id = base + '-' + n
    used.add(id)
    token.attrSet('id', id)
    if (!inline.children?.some(t => t.type === 'link_open')) {
      const link = new MarkdownIt.Token('link_open', 'a', 1)
      link.attrSet('href', '#' + id)
      inline.children?.unshift(link)
      inline.children?.push(new MarkdownIt.Token('link_close', 'a', -1))
    }
  }
  return md.renderer.render(tokens, md.options, env)
}
