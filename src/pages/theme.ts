import type { APIRoute } from 'astro';
import { errorResponse, readFields, safeNextPath, stringField } from '../lib/http';
import { THEME_COOKIE, themeCookieOptions } from '../lib/theme';

export const POST: APIRoute = async (context) => {
  const fields = await readFields(context.request);
  const mode = stringField(fields, 'mode');
  if (mode !== 'light' && mode !== 'dark' && mode !== 'system') {
    return errorResponse(400, 'invalid_input', '未知的主题选项。');
  }
  context.cookies.set(
    THEME_COOKIE,
    mode,
    themeCookieOptions(context.url.protocol === 'https:'),
  );
  return context.redirect(safeNextPath(stringField(fields, 'next'), '/'), 303);
};

