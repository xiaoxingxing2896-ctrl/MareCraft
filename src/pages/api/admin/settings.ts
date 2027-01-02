import type { APIContext, APIRoute } from 'astro';
import { csrfTokenFromRequest, hasRole, validateCsrf } from '../../../lib/auth/guards';
import { errorMessage, errorResponse, isHtmlRequest, json, readFields, stringField } from '../../../lib/http';
import { getSiteSettings, parseSiteSettingsInput, saveSiteSettings } from '../../../lib/site-settings';

function requireManager(context: APIContext): Response | null {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(context.locals.user.role, ['admin', 'owner'])) {
    return errorResponse(403, 'forbidden', '只有管理员与所有者可以修改站点配置。');
  }
  return null;
}

export const GET: APIRoute = async (context) => {
  const denied = requireManager(context);
  if (denied) return denied;
  try {
    return json({ settings: await getSiteSettings() });
  } catch (error) {
    console.error('Admin site settings load failed', error);
    return errorResponse(500, 'server_error', '站点配置暂时不可用。');
  }
};

export const POST: APIRoute = async (context) => {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const actor = context.locals.user;
  const session = context.locals.session;
  if (!actor || !session) {
    return html
      ? context.redirect('/account/login?redirect=/admin/settings', 303)
      : errorResponse(401, 'unauthorized', '请先登录。');
  }
  const fields = await readFields(context.request);
  const token = csrfTokenFromRequest(context.request, fields);
  if (!validateCsrf(context, token)) {
    return html
      ? context.redirect('/admin/settings?error=csrf', 303)
      : errorResponse(403, 'csrf', errorMessage('csrf'));
  }
  if (!hasRole(actor.role, ['admin', 'owner'])) {
    return html
      ? context.redirect('/admin/settings?error=forbidden', 303)
      : errorResponse(403, 'forbidden', '只有管理员与所有者可以修改站点配置。');
  }

  const parsed = parseSiteSettingsInput({
    name: stringField(fields, 'name'),
    eyebrow: stringField(fields, 'eyebrow'),
    tagline: stringField(fields, 'tagline'),
    description: stringField(fields, 'description'),
    serverAddress: stringField(fields, 'serverAddress'),
    serverVersion: stringField(fields, 'serverVersion'),
    serverJoinUrl: stringField(fields, 'serverJoinUrl'),
    addresses: stringField(fields, 'addresses'),
    mods: stringField(fields, 'mods'),
    qqGroupNumber: stringField(fields, 'qqGroupNumber'),
    qqGroupJoinUrl: stringField(fields, 'qqGroupJoinUrl'),
  });
  if (!parsed.settings) {
    return html
      ? context.redirect('/admin/settings?error=invalid_input', 303)
      : errorResponse(422, 'invalid_input', '请检查站点配置内容。', parsed.errors);
  }

  try {
    await saveSiteSettings(parsed.settings, actor.id);
    return html
      ? context.redirect('/admin/settings?saved=1', 303)
      : json({ settings: parsed.settings });
  } catch (error) {
    console.error('Admin site settings save failed', error);
    return html
      ? context.redirect('/admin/settings?error=server_error', 303)
      : errorResponse(500, 'server_error', '站点配置保存失败，请稍后重试。');
  }
};
