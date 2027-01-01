import type { APIRoute } from 'astro';
import { errorResponse, isHtmlRequest, json } from '../../../lib/http';
import {
  readWikiPayload,
  requireWikiWriteAccess,
  sectionInputFromData,
} from '../../../lib/wiki-api';
import {
  conflictCount,
  getWikiTree,
  saveWikiSections,
  type WikiSection,
} from '../../../lib/wiki-store';
import { validateWikiSection } from '../../../lib/wiki-validation';

async function sectionsForApi(): Promise<WikiSection[]> {
  return (await getWikiTree()).map((section) => ({
    key: section.key,
    label: section.label,
    short_label: section.short_label,
    tag: section.tag,
    sort_order: section.sort_order,
  }));
}

export const GET: APIRoute = async () => {
  try {
    return json({ sections: await sectionsForApi() });
  } catch (error) {
    console.error('Wiki nav read failed', error);
    return errorResponse(500, 'server_error', 'Wiki 导航暂时不可用。');
  }
};

export const PUT: APIRoute = async (context) => {
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的栏目参数。');
  const denied = requireWikiWriteAccess(context, payload.token);
  if (denied) return denied;
  if (!Array.isArray(payload.data.sections)) {
    return errorResponse(422, 'invalid_input', 'sections 必须是数组。');
  }
  try {
    const sections = payload.data.sections.map((item) =>
      validateWikiSection(sectionInputFromData(item as Record<string, unknown>)),
    );
    const invalid = sections.find((item) => !item.value);
    if (invalid) {
      return errorResponse(422, 'invalid_input', '请检查栏目内容。', invalid.errors);
    }
    const result = await saveWikiSections(
      sections.map((item) => item.value!).map((item) => ({
        key: item.key,
        label: item.label,
        shortLabel: item.shortLabel,
        tag: item.tag,
        sortOrder: item.sortOrder,
      })),
    );
    if (result.status !== 'ok') {
      return json(
        {
          error: {
            code: result.status === 'conflict' ? 'conflict' : 'invalid_input',
            message: result.status === 'conflict' ? '栏目仍有页面，不能删除。' : '栏目校验失败。',
            errors: result.errors,
          },
        },
        result.status === 'conflict' ? 409 : 422,
      );
    }
    return json({ sections: result.sections });
  } catch (error) {
    console.error('Wiki nav update failed', error);
    return errorResponse(500, 'server_error', 'Wiki 导航保存失败。');
  }
};

// Native HTML form fallback for the CMS nav forms.
export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const wantsHtml = isHtmlRequest(context.request, contentType);
  const payload = await readWikiPayload(context.request);
  if (!payload) return errorResponse(400, 'invalid_input', '请提交有效的栏目参数。');
  const denied = requireWikiWriteAccess(context, payload.token);
  if (denied) return denied;
  const intent = payload.data.intent;
  if (intent !== 'add' && intent !== 'update' && intent !== 'delete') {
    return errorResponse(422, 'invalid_input', '未知的栏目操作。');
  }

  try {
    const current = await sectionsForApi();
    if (intent === 'delete') {
      const key = typeof payload.data.key === 'string' ? payload.data.key : '';
      if (!current.some((section) => section.key === key)) return errorResponse(404, 'not_found', '栏目不存在。');
      const count = await conflictCount({ sectionKey: key });
      if (count.pages > 0) {
        if (wantsHtml) return context.redirect('/wiki/edit?error=section-pages', 303);
        return errorResponse(409, 'conflict', '栏目仍有页面，不能删除。');
      }
      const result = await saveWikiSections(
        current
          .filter((section) => section.key !== key)
          .map((section) => ({
            key: section.key,
            label: section.label,
            shortLabel: section.short_label,
            tag: section.tag,
            sortOrder: section.sort_order,
          })),
      );
      if (result.status !== 'ok') return errorResponse(409, 'conflict', '栏目删除失败。');
    } else {
      const validation = validateWikiSection(sectionInputFromData(payload.data));
      if (!validation.value) {
        if (wantsHtml) return context.redirect('/wiki/edit?error=section-validation', 303);
        return errorResponse(422, 'invalid_input', '请检查栏目内容。', validation.errors);
      }
      const value = validation.value;
      const exists = current.some((section) => section.key === value.key);
      if (intent === 'add' && exists) {
        if (wantsHtml) return context.redirect('/wiki/edit?error=section-duplicate', 303);
        return errorResponse(409, 'conflict', '栏目 key 已存在。');
      }
      if (intent === 'update' && !exists) {
        if (wantsHtml) return context.redirect('/wiki/edit?error=section-missing', 303);
        return errorResponse(404, 'not_found', '栏目不存在。');
      }
      const merged = current
        .filter((section) => section.key !== value.key)
        .map((section) => ({
          key: section.key,
          label: section.label,
          shortLabel: section.short_label,
          tag: section.tag,
          sortOrder: section.sort_order,
        }));
      merged.push({
        key: value.key,
        label: value.label,
        shortLabel: value.shortLabel,
        tag: value.tag,
        sortOrder: value.sortOrder,
      });
      const result = await saveWikiSections(merged);
      if (result.status !== 'ok') {
        if (wantsHtml) return context.redirect('/wiki/edit?error=section-save', 303);
        return errorResponse(422, 'invalid_input', '栏目保存失败。');
      }
    }
    if (wantsHtml) return context.redirect('/wiki/edit?saved=nav', 303);
    return json({ sections: await sectionsForApi() });
  } catch (error) {
    console.error('Wiki nav form update failed', error);
    return errorResponse(500, 'server_error', 'Wiki 导航保存失败。');
  }
};
