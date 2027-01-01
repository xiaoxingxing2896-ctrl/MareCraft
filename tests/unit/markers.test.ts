import { describe, expect, it } from 'vitest';
import type { MarkerRow } from '../../src/lib/map-schema';
import { validateMarkerInput } from '../../src/lib/markers';

const base: MarkerRow = {
  id: 'marker-1',
  world: 'overworld',
  x: 12,
  z: -8,
  title: '旧标题',
  description: '旧描述',
  category: 'base',
  icon: '⌂',
  is_public: 1,
  owner_id: 'user-1',
  owner_username: 'tester',
  is_demo: 1,
  created_at: '2027-01-01T00:00:00.000Z',
  updated_at: '2027-01-01T00:00:00.000Z',
};

const validInput = {
  world: 'overworld',
  x: 128,
  z: -64,
  title: '  示例建筑  ',
  description: '  说明  ',
  category: 'building',
  icon: 'ABCD',
  isPublic: false,
};

describe('marker input validation', () => {
  it('accepts valid marker fields and trims text and icon', () => {
    const result = validateMarkerInput(validInput);
    expect(result.errors).toEqual({});
    expect(result.value).toMatchObject({
      world: 'overworld',
      x: 128,
      z: -64,
      title: '示例建筑',
      description: '说明',
      category: 'building',
      icon: 'ABC',
      isPublic: false,
      isDemo: false,
    });
  });

  it('accepts integer coordinates provided as numeric strings', () => {
    const result = validateMarkerInput({ ...validInput, x: '12', z: '-34' });
    expect(result.errors).toEqual({});
    expect(result.value?.x).toBe(12);
    expect(result.value?.z).toBe(-34);
  });

  it('rejects empty titles, oversized text and unknown enumerations', () => {
    const empty = validateMarkerInput({ ...validInput, title: '   ' });
    expect(empty.errors.title).toBeTruthy();
    expect(empty.value).toBeUndefined();

    const longTitle = validateMarkerInput({ ...validInput, title: '标'.repeat(81) });
    expect(longTitle.errors.title).toBeTruthy();

    const longDescription = validateMarkerInput({ ...validInput, description: '字'.repeat(501) });
    expect(longDescription.errors.description).toBeTruthy();

    expect(validateMarkerInput({ ...validInput, world: 'moon' }).errors.world).toBeTruthy();
    expect(validateMarkerInput({ ...validInput, category: 'shop' }).errors.category).toBeTruthy();
  });

  it('rejects non-integer, unsafe and non-numeric coordinates', () => {
    expect(validateMarkerInput({ ...validInput, x: 1.5 }).errors.x).toBeTruthy();
    expect(validateMarkerInput({ ...validInput, x: 'abc' }).errors.x).toBeTruthy();
    expect(validateMarkerInput({ ...validInput, z: Number.MAX_SAFE_INTEGER + 1 }).errors.z).toBeTruthy();
    expect(validateMarkerInput({ ...validInput, z: '1e3' }).errors.z).toBeTruthy();
  });

  it('requires a real boolean for public state and defaults new markers to public', () => {
    const wrong = validateMarkerInput({ ...validInput, isPublic: 'false' });
    expect(wrong.errors.isPublic).toBeTruthy();

    const missing = validateMarkerInput({ ...validInput, isPublic: undefined });
    expect(missing.errors.isPublic).toBeTruthy();

    const { isPublic: _omit, ...withoutPublic } = validInput;
    const defaulted = validateMarkerInput(withoutPublic);
    expect(defaulted.errors).toEqual({});
    expect(defaulted.value?.isPublic).toBe(true);
  });

  it('strips control characters from icons before truncating to three characters', () => {
    expect(validateMarkerInput({ ...validInput, icon: '\u0000AB' }).value?.icon).toBe('AB');
    expect(validateMarkerInput({ ...validInput, icon: '🏠🏠🏠🏠' }).value?.icon).toBe('🏠🏠🏠');
  });

  it('keeps existing fields on a partial update and never accepts isDemo from input', () => {
    const result = validateMarkerInput({ title: '新标题', isDemo: true }, base);
    expect(result.errors).toEqual({});
    expect(result.value).toMatchObject({
      world: base.world,
      x: base.x,
      z: base.z,
      title: '新标题',
      description: base.description,
      category: base.category,
      icon: base.icon,
      isPublic: true,
      isDemo: true,
    });

    const nonDemo = validateMarkerInput({ title: '另一条' }, { ...base, is_demo: 0 });
    expect(nonDemo.value?.isDemo).toBe(false);
  });
});

