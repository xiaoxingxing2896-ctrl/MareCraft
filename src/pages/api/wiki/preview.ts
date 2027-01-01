import type { APIRoute } from 'astro';
import { errorResponse, json } from '../../../lib/http';
import { renderSafeMarkdown } from '../../../lib/markdown';
import { readWikiPayload, requireWikiWriteAccess } from '../../../lib/wiki-api';
import { MAX_WIKI_BODY } from '../../../lib/wiki-validation';

export const POST: APIRoute = async (context) => {
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的 Markdown。');
  const denied = requireWikiWriteAccess(context, payload.token);
  if (denied) return denied;
  const source = payload.data.bodyMd;
  if (typeof source !== 'string' || source.length > MAX_WIKI_BODY) {
    return errorResponse(422, 'invalid_input', '预览正文必须是受控长度的 Markdown 文本。');
  }
  return json({ html: renderSafeMarkdown(source) });
};

