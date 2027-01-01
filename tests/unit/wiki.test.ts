import { describe, expect, it } from 'vitest';
import { markdownExcerpt, renderSafeMarkdown } from '../../src/lib/markdown';
import {
  escapeLike,
  isValidWikiSlug,
  isValidWikiSectionKey,
  validateWikiPageInput,
  validateWikiSection,
} from '../../src/lib/wiki-validation';

const validPage = {
  sectionKey: 'start',
  slug: 'test-page',
  title: '测试页面',
  navLabel: '测试',
  navShort: '测',
  bodyMd: '## 标题\n\n正文',
  sortOrder: 10,
};

describe('Wiki validation', () => {
  it('accepts valid slugs and section keys and rejects traversal-like input', () => {
    expect(isValidWikiSlug('start-01')).toBe(true);
    expect(isValidWikiSlug('../etc/passwd')).toBe(false);
    expect(isValidWikiSlug('UPPER')).toBe(false);
    expect(isValidWikiSectionKey('start')).toBe(true);
    expect(isValidWikiSectionKey('a')).toBe(false);
    expect(isValidWikiSectionKey('bad/key')).toBe(false);
    expect(escapeLike('100%_done\\')).toBe('100\\%\\_done\\\\');
  });

  it('validates page fields, types and limits', () => {
    expect(validateWikiPageInput(validPage).value).toMatchObject(validPage);
    expect(validateWikiPageInput({ ...validPage, slug: 'bad slug' }).errors.slug).toBeTruthy();
    expect(validateWikiPageInput({ ...validPage, title: '标'.repeat(121) }).errors.title).toBeTruthy();
    expect(validateWikiPageInput({ ...validPage, bodyMd: '' }).errors.bodyMd).toBeTruthy();
    expect(validateWikiPageInput({ ...validPage, bodyMd: 'x'.repeat(50001) }).errors.bodyMd).toBeTruthy();
    expect(validateWikiPageInput({ ...validPage, sortOrder: 'x' }).errors.sortOrder).toBeTruthy();
    expect(validateWikiPageInput({ ...validPage, sectionKey: '../../x' }).errors.sectionKey).toBeTruthy();
  });

  it('validates section labels, tags and ordering', () => {
    const section = { key: 'guides', label: '指南', shortLabel: '指南', tag: 'GUIDES', sortOrder: 9 };
    expect(validateWikiSection(section).value).toEqual(section);
    expect(validateWikiSection({ ...section, key: '0bad' }).errors.key).toBeTruthy();
    expect(validateWikiSection({ ...section, label: '' }).errors.label).toBeTruthy();
    expect(validateWikiSection({ ...section, sortOrder: 1001 }).errors.sortOrder).toBeTruthy();
  });
});

describe('safe Markdown rendering', () => {
  it('escapes raw HTML/script and downgrades body h1', () => {
    const html = renderSafeMarkdown('# 标题\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>');
    expect(html).toContain('<h2>标题</h2>');
    expect(html).not.toContain('<h1>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<img src=x');
  });

  it('allows only safe link protocols and marks external links', () => {
    const html = renderSafeMarkdown(
      '[安全](/wiki/start) [外部](https://example.com) [坏](javascript:alert(1)) [协议相对](//evil.example)',
    );
    expect(html).toContain('href="/wiki/start"');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="//evil.example"');
  });

  it('allows only local /media/wiki/ images', () => {
    const html = renderSafeMarkdown(
      '![本地](/media/wiki/demo-id)\n\n![外部](https://evil.example/x.png)\n\n![数据](data:image/png;base64,AAAA)',
    );
    expect(html).toContain('<img src="/media/wiki/demo-id"');
    expect(html).toContain('loading="lazy"');
    expect(html).not.toContain('https://evil.example/x.png"');
    expect(html).not.toContain('<img src="data:image/png');
    expect(html).toContain('外部');
  });

  it('uses plain text for excerpts and strips raw HTML before metadata/list use', () => {
    const excerpt = markdownExcerpt('# 标题\n\n<script>alert(1)</script> &lt; 正常正文 [链接](/wiki/start)');
    expect(excerpt).not.toContain('<script>');
    expect(excerpt).not.toContain('&lt;');
    expect(excerpt).toContain('正常正文');
  });
});
