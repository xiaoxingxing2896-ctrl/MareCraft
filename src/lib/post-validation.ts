export const MAX_POST_TITLE = 80;
export const MAX_POST_BODY = 5000;
export const MAX_PHOTOS_PER_POST = 12;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const POST_PAGE_SIZE = 6;

export interface PostTextValues {
  title: string;
  body: string;
}

export interface PostTextValidation {
  value?: PostTextValues;
  errors: Record<string, string>;
}

export interface PostTextBase {
  title: string;
  body: string;
}

function countCharacters(value: string): number {
  return Array.from(value).length;
}

export function validatePostText(
  input: Partial<Record<'title' | 'body', unknown>>,
  base?: PostTextBase,
): PostTextValidation {
  const errors: Record<string, string> = {};
  let title: string | undefined;
  if (input.title !== undefined) {
    if (typeof input.title !== 'string') errors.title = '标题必须是文本。';
    else {
      title = input.title.trim();
      if (title.length === 0) errors.title = '标题不能为空。';
      else if (countCharacters(title) > MAX_POST_TITLE) errors.title = `标题最多 ${MAX_POST_TITLE} 个字符。`;
    }
  } else if (base) title = base.title;
  else errors.title = '缺少标题。';

  let body: string | undefined;
  if (input.body !== undefined) {
    if (typeof input.body !== 'string') errors.body = '正文必须是文本。';
    else {
      body = input.body.trim();
      if (body.length === 0) errors.body = '正文不能为空。';
      else if (countCharacters(body) > MAX_POST_BODY) errors.body = `正文最多 ${MAX_POST_BODY} 个字符。`;
    }
  } else if (base) body = base.body;
  else errors.body = '缺少正文。';

  if (Object.keys(errors).length > 0) return { errors };
  return { errors, value: { title: title as string, body: body as string } };
}

export function parsePage(value: string | null | undefined): number {
  if (!value || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

export function excerpt(value: string, max = 180): string {
  const characters = Array.from(value.replace(/\s+/g, ' ').trim());
  return characters.length > max ? `${characters.slice(0, max).join('')}…` : characters.join('');
}

