export type ManagedRole = 'user' | 'admin' | 'owner';

export interface RoleActor {
  id: string;
  role: ManagedRole;
}

export interface RoleTarget {
  id: string;
  role: ManagedRole;
}

export type RoleDecision =
  | { ok: true }
  | { ok: false; code: 'self' | 'forbidden' | 'last_owner'; message: string };

export function canChangeUserRole(
  actor: RoleActor,
  target: RoleTarget,
  newRole: ManagedRole,
  ownerCount: number,
): RoleDecision {
  if (actor.id === target.id) {
    return { ok: false, code: 'self', message: '不能修改自己的角色。' };
  }
  if (actor.role === 'owner') {
    if (target.role === 'owner' && newRole !== 'owner' && ownerCount <= 1) {
      return { ok: false, code: 'last_owner', message: '系统至少需要保留一个 owner。' };
    }
    return { ok: true };
  }
  if (actor.role === 'admin') {
    if (target.role !== 'user') {
      return { ok: false, code: 'forbidden', message: '管理员不能修改其他管理员或所有者的角色。' };
    }
    if (newRole === 'owner') {
      return { ok: false, code: 'forbidden', message: '管理员不能授予 owner 角色。' };
    }
    return { ok: true };
  }
  return { ok: false, code: 'forbidden', message: '你没有调整用户角色的权限。' };
}
