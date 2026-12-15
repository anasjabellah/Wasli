export type ParentRow = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: string;
  children: { linkId?: string; studentId: string; studentName: string; canRequestPickup?: boolean }[];
};

export function parentCensus(parents: { status: string; children: readonly unknown[] }[]): {
  total: number;
  active: number;
  inactive: number;
  unlinked: number;
  links: number;
} {
  return {
    total: parents.length,
    active: parents.filter((parent) => parent.status === 'ACTIVE').length,
    inactive: parents.filter((parent) => parent.status === 'INACTIVE').length,
    unlinked: parents.filter((parent) => parent.children.length === 0).length,
    links: parents.reduce((sum, parent) => sum + parent.children.length, 0),
  };
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

export function parentMatchesQuery(parent: Pick<ParentRow, 'firstName' | 'lastName' | 'email' | 'phone'>, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const fields = [
    parent.firstName,
    parent.lastName,
    `${parent.firstName} ${parent.lastName}`,
    parent.email,
    parent.phone ?? '',
  ];
  if (fields.some((field) => field.toLocaleLowerCase().includes(needle))) return true;
  const needleDigits = digits(needle);
  return needleDigits.length >= 3 && Boolean(parent.phone) && digits(parent.phone ?? '').includes(needleDigits);
}

export function parentSearchPath(query: string): string {
  const trimmed = query.trim();
  return trimmed ? `/directory/parents?q=${encodeURIComponent(trimmed)}` : '';
}

export function parentSearchItems<T>(
  items: T[] | undefined,
  loadedPath: string | null,
  liveQuery: string,
  settledQuery: string,
): T[] {
  const live = liveQuery.trim();
  const settled = settledQuery.trim();
  if (!live || live !== settled || loadedPath !== parentSearchPath(settled)) return [];
  return items ?? [];
}

export function parentSearchWaiting(
  liveQuery: string,
  settledQuery: string,
  loadedPath: string | null,
  failed: boolean,
  loading: boolean,
): boolean {
  const live = liveQuery.trim();
  const settled = settledQuery.trim();
  if (!live) return false;
  if (live !== settled || loading) return true;
  if (failed) return false;
  return loadedPath !== parentSearchPath(settled);
}

export function parentDirectoryRows<T extends ParentRow>(
  population: T[],
  searched: T[],
  query: string,
  status: string,
  studentId: string,
): T[] {
  const byId = new Map<string, ParentRow>();
  for (const parent of population) {
    if (parentMatchesQuery(parent, query)) byId.set(parent.id, parent);
  }
  for (const parent of searched) {
    if (parentMatchesQuery(parent, query)) byId.set(parent.id, parent);
  }
  return [...byId.values()].filter((parent): parent is T =>
    (!status || parent.status === status)
    && (!studentId || parent.children.some((child) => child.studentId === studentId)),
  );
}

export function parentChildOptions(
  students: { id: string; firstName: string; lastName: string; classes?: { name: string }[] }[],
  parents: ParentRow[],
  locale: string,
): { id: string; name: string; detail: string }[] {
  const names = new Map<string, { name: string; detail: string }>();
  for (const student of students) {
    names.set(student.id, {
      name: `${student.firstName} ${student.lastName}`.trim(),
      detail: (student.classes ?? []).map((course) => course.name).filter(Boolean).join(', '),
    });
  }
  for (const parent of parents) {
    for (const child of parent.children) {
      if (!names.has(child.studentId)) names.set(child.studentId, { name: child.studentName, detail: '' });
    }
  }
  return [...names.entries()]
    .map(([id, value]) => ({ id, name: value.name, detail: value.detail }))
    .sort((left, right) => left.name.localeCompare(right.name, locale));
}
