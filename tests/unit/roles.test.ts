import { describe, expect, it } from 'vitest';
import { canChangeUserRole } from '../../src/lib/roles';

const owner = { id: 'owner-1', role: 'owner' as const };
const otherOwner = { id: 'owner-2', role: 'owner' as const };
const admin = { id: 'admin-1', role: 'admin' as const };
const user = { id: 'user-1', role: 'user' as const };

describe('role change policy', () => {
  it('never permits changing your own role', () => {
    expect(canChangeUserRole(owner, owner, 'admin', 2)).toMatchObject({ ok: false, code: 'self' });
    expect(canChangeUserRole(admin, admin, 'user', 2)).toMatchObject({ ok: false, code: 'self' });
  });

  it('lets an owner manage other owners but protects the last owner', () => {
    expect(canChangeUserRole(owner, otherOwner, 'admin', 2)).toEqual({ ok: true });
    expect(canChangeUserRole(owner, otherOwner, 'admin', 1)).toMatchObject({ ok: false, code: 'last_owner' });
    expect(canChangeUserRole(owner, admin, 'owner', 1)).toEqual({ ok: true });
  });

  it('limits an admin to ordinary users and never owner', () => {
    expect(canChangeUserRole(admin, user, 'admin', 1)).toEqual({ ok: true });
    expect(canChangeUserRole(admin, user, 'owner', 1)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(canChangeUserRole(admin, otherOwner, 'user', 2)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(canChangeUserRole(admin, { id: 'admin-2', role: 'admin' }, 'user', 2)).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
  });

  it('denies ordinary users any role management', () => {
    expect(canChangeUserRole(user, { id: 'user-2', role: 'user' }, 'admin', 1)).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
  });
});
