import type { APIRoute } from 'astro';
import { hasRole } from '../../../../lib/auth/guards';
import { errorResponse, json } from '../../../../lib/http';
import { listUsersForAdmin, serializeAdminUser } from '../../../../lib/users';

export const GET: APIRoute = async (context) => {
  if (!context.locals.user || !context.locals.session) {
    return errorResponse(401, 'unauthorized', '请先登录。');
  }
  if (!hasRole(context.locals.user.role, ['admin', 'owner'])) {
    return errorResponse(403, 'forbidden', '只有管理员与所有者可以查看用户列表。');
  }
  try {
    const users = await listUsersForAdmin();
    return json({ users: users.map(serializeAdminUser) });
  } catch (error) {
    console.error('Admin user list failed', error);
    return errorResponse(500, 'server_error', '用户列表暂时不可用。');
  }
};
