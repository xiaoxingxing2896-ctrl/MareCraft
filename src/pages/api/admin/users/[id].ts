import type { APIContext, APIRoute } from 'astro';
import { runtimeEnv } from '../../../../lib/env';
import { csrfTokenFromRequest, hasRole, validateCsrf } from '../../../../lib/auth/guards';
import { isRole } from '../../../../lib/auth/validation';
import {
  errorMessage,
  errorResponse,
  isHtmlRequest,
  json,
  readFields,
  stringField,
} from '../../../../lib/http';
import { canChangeUserRole } from '../../../../lib/roles';
import {
  countOwners,
  findAdminUser,
  serializeAdminUser,
} from '../../../../lib/users';

async function changeRole(context: APIContext): Promise<Response> {
  const contentType = context.request.headers.get('content-type') ?? '';
  const html = isHtmlRequest(context.request, contentType);
  const fields = await readFields(context.request);
  const actor = context.locals.user;
  const session = context.locals.session;
  if (!actor || !session) {
    return html
      ? context.redirect('/account/login?redirect=/admin/users', 303)
      : errorResponse(401, 'unauthorized', '请先登录。');
  }
  const token = csrfTokenFromRequest(context.request, fields);
  if (!validateCsrf(context, token)) {
    return html
      ? context.redirect('/admin/users?error=csrf', 303)
      : errorResponse(403, 'csrf', errorMessage('csrf'));
  }
  const back = (code: string) => context.redirect(`/admin/users?error=${code}`, 303);
  if (!hasRole(actor.role, ['admin', 'owner'])) {
    return html ? back('forbidden') : errorResponse(403, 'forbidden', '只有管理员与所有者可以调整角色。');
  }

  const targetId = context.params.id;
  const newRole = stringField(fields, 'role');
  if (!targetId || !isRole(newRole)) {
    return html ? back('invalid_input') : errorResponse(422, 'invalid_input', '请选择有效角色。');
  }

  try {
    const target = await findAdminUser(targetId);
    if (!target) {
      return html ? back('not_found') : errorResponse(404, 'not_found', '用户不存在。');
    }
    const decision = canChangeUserRole(
      { id: actor.id, role: actor.role },
      { id: target.id, role: target.role },
      newRole,
      await countOwners(),
    );
    if (!decision.ok) {
      if (html) return back(decision.code);
      if (decision.code === 'last_owner') {
        return errorResponse(409, 'conflict', decision.message);
      }
      return errorResponse(403, 'forbidden', decision.message);
    }
    if (target.role === newRole) {
      return html ? context.redirect('/admin/users?updated=role', 303) : json({ user: serializeAdminUser(target) });
    }

    const now = new Date().toISOString();
    let statement: D1PreparedStatement;
    if (actor.role === 'owner') {
      if (target.role === 'owner' && newRole !== 'owner') {
        statement = runtimeEnv.DB.prepare(
          `UPDATE users SET role = ?, updated_at = ?
           WHERE id = ? AND role = ?
             AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'owner')
             AND (SELECT COUNT(*) FROM users WHERE role = 'owner') > 1`,
        ).bind(newRole, now, target.id, target.role, actor.id);
      } else {
        statement = runtimeEnv.DB.prepare(
          `UPDATE users SET role = ?, updated_at = ?
           WHERE id = ? AND role = ?
             AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'owner')`,
        ).bind(newRole, now, target.id, target.role, actor.id);
      }
    } else {
      statement = runtimeEnv.DB.prepare(
        `UPDATE users SET role = ?, updated_at = ?
         WHERE id = ? AND role = 'user' AND ? <> 'owner'
           AND EXISTS (SELECT 1 FROM users WHERE id = ? AND role = 'admin')`,
      ).bind(newRole, now, target.id, newRole, actor.id);
    }
    const result = await statement.run();
    if ((result.meta?.changes ?? 0) !== 1) {
      if (html) return back('conflict');
      return errorResponse(409, 'conflict', '目标角色或操作者权限已变化，请刷新后重试。');
    }
    const updated = await findAdminUser(target.id);
    if (!updated) return errorResponse(404, 'not_found', '用户不存在。');
    if (html) return context.redirect('/admin/users?updated=role', 303);
    return json({ user: serializeAdminUser(updated) });
  } catch (error) {
    console.error('Admin role change failed', error);
    if (html) return back('server_error');
    return errorResponse(500, 'server_error', '角色调整失败，请稍后重试。');
  }
}

export const PATCH: APIRoute = (context) => changeRole(context);
export const POST: APIRoute = (context) => changeRole(context);
