export type StaffKind = 'TEACHER' | 'RECEPTION';

export type StaffClass = {
  assignmentId: string;
  classId: string;
  name: string;
};

export type StaffMember = {
  key: string;
  id: string;
  kind: StaffKind;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: string;
  classes: StaffClass[];
};

type NamedAccount = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: string;
};

export function staffMembers(
  teachers: (NamedAccount & { classes: StaffClass[] })[],
  reception: NamedAccount[],
): StaffMember[] {
  const rows: StaffMember[] = [
    ...teachers.map((teacher) => ({
      key: `TEACHER:${teacher.id}`,
      id: teacher.id,
      kind: 'TEACHER' as const,
      firstName: teacher.firstName,
      lastName: teacher.lastName,
      email: teacher.email,
      phone: teacher.phone,
      status: teacher.status,
      classes: teacher.classes,
    })),
    ...reception.map((person) => ({
      key: `RECEPTION:${person.id}`,
      id: person.id,
      kind: 'RECEPTION' as const,
      firstName: person.firstName,
      lastName: person.lastName,
      email: person.email,
      phone: person.phone,
      status: person.status,
      classes: [],
    })),
  ];
  return rows.sort((left, right) => {
    const byName = `${left.lastName} ${left.firstName}`.localeCompare(`${right.lastName} ${right.firstName}`, 'fr', { sensitivity: 'base' });
    return byName || left.kind.localeCompare(right.kind);
  });
}

/** Teacher accounts only. Reception staff are a different membership and are not included. */
export function teacherCensus(teachers: { status: string; classes: readonly unknown[] }[]): {
  total: number;
  active: number;
  inactive: number;
  assigned: number;
} {
  return {
    total: teachers.length,
    active: teachers.filter((teacher) => teacher.status === 'ACTIVE').length,
    inactive: teachers.filter((teacher) => teacher.status === 'INACTIVE').length,
    assigned: teachers.filter((teacher) => teacher.classes.length > 0).length,
  };
}

export function visibleStaff(
  members: StaffMember[],
  filter: { query: string; status: string; kind: string },
): StaffMember[] {
  const needle = filter.query.trim().toLowerCase();
  return members.filter((member) => {
    if (filter.kind && member.kind !== filter.kind) return false;
    if (filter.status && member.status !== filter.status) return false;
    if (!needle) return true;
    const haystack = [member.firstName, member.lastName, member.email, member.phone ?? ''].join(' ').toLowerCase();
    return haystack.includes(needle);
  });
}

/** Membership status is the only invitation state the directory lists expose. */
export function staffStatusLabel(
  status: string,
  labels: { active: string; inactive: string; invited: string },
): string {
  if (status === 'ACTIVE') return labels.active;
  if (status === 'INACTIVE') return labels.inactive;
  if (status === 'INVITED') return labels.invited;
  return status;
}

export function assignmentText(
  member: StaffMember,
  subjectOf: (classId: string) => string | null | undefined,
  labels: { reception: string; empty: string; separator: string },
): string {
  if (member.kind === 'RECEPTION') return labels.reception;
  if (member.classes.length === 0) return labels.empty;
  return member.classes.map((course) => {
    const subject = subjectOf(course.classId)?.trim();
    if (!subject || subject.localeCompare(course.name, undefined, { sensitivity: 'accent' }) === 0) return course.name;
    return `${course.name} · ${subject}`;
  }).join(labels.separator);
}
