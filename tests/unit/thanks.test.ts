import { describe, expect, it } from 'vitest';
import { groupThanksMembers } from '../../src/lib/thanks';

describe('thanks grouping', () => {
  it('groups by explicit initial and sorts A-Z, independent of input order', () => {
    const groups = groupThanksMembers([
      { name: '示例成员 C', initial: 'C' },
      { name: '示例成员 A2', initial: 'a' },
      { name: '示例成员 B', initial: 'B' },
      { name: '示例成员 A1', initial: 'A' },
    ]);
    expect(groups.map((group) => group.initial)).toEqual(['A', 'B', 'C']);
    expect(groups[0].members.map((member) => member.name)).toEqual(['示例成员 A1', '示例成员 A2']);
  });

  it('does not sort by contribution or insertion order', () => {
    const groups = groupThanksMembers([
      { name: '示例成员 Z', initial: 'Z' },
      { name: '示例成员 A', initial: 'A' },
      { name: '示例成员 M', initial: 'M' },
    ]);
    expect(groups.map((group) => group.initial)).toEqual(['A', 'M', 'Z']);
  });
});

