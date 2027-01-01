import type { ThanksMember } from '../data/thanks';

export interface ThanksGroup {
  initial: string;
  members: ThanksMember[];
}

export function groupThanksMembers(members: readonly ThanksMember[]): ThanksGroup[] {
  const groups = new Map<string, ThanksMember[]>();
  for (const member of members) {
    const initial = member.initial.trim().charAt(0).toUpperCase() || '#';
    const group = groups.get(initial) ?? [];
    group.push(member);
    groups.set(initial, group);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right, 'en'))
    .map(([initial, group]) => ({
      initial,
      members: [...group].sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN')),
    }));
}

