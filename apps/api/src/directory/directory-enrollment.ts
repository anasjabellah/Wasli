export type EnrollmentPlan<T> = {
  desired: string[];
  alreadyEnrolled: string[];
  toEnroll: string[];
  stale: T[];
};

export function enrollmentPlan<T extends { classId: string }>(
  current: readonly T[],
  requestedClassIds: readonly string[],
): EnrollmentPlan<T> {
  const currentIds = new Set(current.map((row) => row.classId));
  const desired = [...new Set(requestedClassIds)];
  return {
    desired,
    alreadyEnrolled: desired.filter((classId) => currentIds.has(classId)),
    toEnroll: desired.filter((classId) => !currentIds.has(classId)),
    stale: current.filter((row) => !desired.includes(row.classId)),
  };
}
