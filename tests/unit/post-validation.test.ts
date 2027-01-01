import { describe, expect, it } from 'vitest';
import {
  MAX_POST_BODY,
  MAX_POST_TITLE,
  excerpt,
  parsePage,
  validatePostText,
} from '../../src/lib/post-validation';

describe('post text validation', () => {
  it('accepts and trims a valid title and body', () => {
    const result = validatePostText({ title: '  新农场  ', body: '  第一行\n第二行  ' });
    expect(result.errors).toEqual({});
    expect(result.value).toEqual({ title: '新农场', body: '第一行\n第二行' });
  });

  it('rejects empty, wrong-type and overlong text', () => {
    expect(validatePostText({ title: '   ', body: '正文' }).errors.title).toBeTruthy();
    expect(validatePostText({ title: '标题', body: '   ' }).errors.body).toBeTruthy();
    expect(validatePostText({ title: 12, body: ['bad'] }).errors.title).toBeTruthy();
    expect(validatePostText({ title: '标'.repeat(MAX_POST_TITLE + 1), body: '正文' }).errors.title).toBeTruthy();
    expect(validatePostText({ title: '标题', body: '文'.repeat(MAX_POST_BODY + 1) }).errors.body).toBeTruthy();
    expect(validatePostText({ title: '标'.repeat(MAX_POST_TITLE), body: '文'.repeat(MAX_POST_BODY) }).value).toBeTruthy();
  });

  it('supports partial updates using the existing post as the base', () => {
    const result = validatePostText({ title: '新标题' }, { title: '旧标题', body: '旧正文' });
    expect(result.errors).toEqual({});
    expect(result.value).toEqual({ title: '新标题', body: '旧正文' });
  });

  it('parses page numbers safely and summarizes text for excerpts', () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage('0')).toBe(1);
    expect(parsePage('-2')).toBe(1);
    expect(parsePage('abc')).toBe(1);
    expect(parsePage('3')).toBe(3);
    expect(parsePage('99999999999999999999')).toBe(1);
    expect(excerpt('  第一行\n\n第二行  ', 5)).toBe('第一行 第…');
    expect(excerpt('短文本', 10)).toBe('短文本');
  });
});
