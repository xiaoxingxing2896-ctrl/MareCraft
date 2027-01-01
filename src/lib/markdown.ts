import MarkdownIt from 'markdown-it';

export function isAllowedWikiLink(url: string): boolean {
  const value = url.trim();
  if (value.length === 0) return true;
  if (value.startsWith('#')) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try {
    const parsed = new URL(value);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

const markdown = new MarkdownIt({
  html: false,
  linkify: false,
  breaks: true,
  typographer: false,
});

markdown.validateLink = (url: string) => isAllowedWikiLink(url);

const defaultImageRule = markdown.renderer.rules.image;
markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const src = String(token.attrGet('src') ?? '');
  if (!src.startsWith('/media/wiki/') || src.startsWith('//')) {
    return markdown.utils.escapeHtml(token.content || '图片地址不受支持');
  }
  token.attrSet('loading', 'lazy');
  if (defaultImageRule) return defaultImageRule(tokens, index, options, env, self);
  return self.renderToken(tokens, index, options);
};

const defaultLinkOpen = markdown.renderer.rules.link_open;
markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const href = String(token.attrGet('href') ?? '');
  if (/^https?:\/\//i.test(href)) {
    token.attrSet('rel', 'noopener noreferrer nofollow');
    token.attrSet('target', '_blank');
  }
  if (defaultLinkOpen) return defaultLinkOpen(tokens, index, options, env, self);
  return self.renderToken(tokens, index, options);
};

export function renderSafeMarkdown(source: string): string {
  const env = {};
  const tokens = markdown.parse(source, env);
  for (const token of tokens) {
    if ((token.type === 'heading_open' || token.type === 'heading_close') && token.tag === 'h1') {
      token.tag = 'h2';
    }
  }
  return markdown.renderer.render(tokens, markdown.options, env);
}

export function markdownExcerpt(source: string, max = 180): string {
  const text = source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]+);/gi, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_~`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const characters = Array.from(text);
  return characters.length > max ? `${characters.slice(0, max).join('')}…` : characters.join('');
}
