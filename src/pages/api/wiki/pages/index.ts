import type { APIRoute } from 'astro';
import { errorResponse, isHtmlRequest, json } from '../../../../lib/http';
import {
  readWikiPayload,
  requireWikiWriteAccess,
  pageInputFromData,
} from '../../../../lib/wiki-api';
import { createWikiPage, getWikiTree } from '../../../../lib/wiki-store';
import { validateWikiPageInput } from '../../../../lib/wiki-validation';

export const GET: APIRoute = async () => {
  try {
    const tree = await getWikiTree();
    return json({
      sections: tree.map((section) => ({
        ...section,
        pages: section.pages.map((page) => ({
          id: page.id,
          slug: page.slug,
          title: page.title,
          nav_label: page.nav_label,
          nav_short: page.nav_short,
          version: page.version,
          is_demo: page.is_demo,
          sort_order: page.sort_order,
          updated_at: page.updated_at,
        })),
      })),
      totalPages: tree.reduce((total, section) => total + section.pages.length, 0),
    });
  } catch (error) {
    console.error('Wiki page list failed', error);
    return errorResponse(500, 'server_error', 'Wiki 目录暂时不可用。');
  }
};

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的页面参数。');
  const denied = requireWikiWriteAccess(context, payload.token);
  if (denied) return denied;

  const validation = validateWikiPageInput(pageInputFromData(payload.data));
  if (!validation.value) {
    if (wantsHtml) return context.redirect('/wiki/edit/new?error=validation', 303);
    return errorResponse(422, 'invalid_input', '请检查 Wiki 页面内容。', validation.errors);
  }
  try {
    const result = await createWikiPage(validation.value);
    if (!result.ok) {
      if (wantsHtml) {
        return context.redirect(
          result.reason === 'duplicate' ? '/wiki/edit/new?error=duplicate' : '/wiki/edit/new?error=section',
          303,
        );
      }
      return errorResponse(
        result.reason === 'duplicate' ? 409 : 422,
        'invalid_input',
        result.reason === 'duplicate' ? '这个 slug 已被使用。' : '所选栏目不存在。',
      );
    }
    if (wantsHtml) {
      return context.redirect(`/wiki/edit/${encodeURIComponent(result.page.slug)}?created=1`, 303);
    }
    return json({ page: result.page }, 201);
  } catch (error) {
    console.error('Wiki page create failed', error);
    return errorResponse(500, 'server_error', 'Wiki 页面创建失败。');
  }
};

