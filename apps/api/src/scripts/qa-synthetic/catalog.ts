import { ACADEMIC_LEVELS, type AcademicLevel } from '@wasli/validation';
import { roomScheduleConflict, scheduleConflict, type RoomWindow, type ScheduleWindow } from '../../directory/directory-conflicts.js';
import { addCalendarDays, calendarDate, zonedDateTime, zonedParts } from '../../sessions/session-clock.js';
import { QA_ADMIN_EMAIL, QA_CENTER_SLUG, QA_TIME_ZONE, qaEmail, stableId } from './identity.js';

const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const;
const BANDS = {
  A: { startTime: '08:30', endTime: '10:00' },
  C: { startTime: '14:00', endTime: '15:30' },
  E: { startTime: '17:30', endTime: '19:00' },
} as const;
const EFFECTIVE_FROM = '2026-09-01';
const INACTIVE_STUDENTS = new Set([7, 19, 31, 46, 58, 73, 84, 95]);
const UNSET_LEVELS = new Set([3, 14, 28, 41, 62, 79, 93, 97]);
const PICKUP_STATUSES = [
  'PENDING',
  'SCHEDULED',
  'NOTIFIED',
  'PREPARING',
  'READY',
  'HANDED_OVER',
  'CANCELLED',
  'REJECTED',
  'EXPIRED',
] as const;
const NOTIFICATION_STATUSES = ['PENDING', 'SENT', 'DELIVERED', 'FAILED'] as const;

const FIRST_FR = [
  'Amina', 'Youssef', 'Salma', 'Omar', 'Imane', 'Mehdi', 'Khadija', 'Anas', 'Nour', 'Adam',
  'Lina', 'Hamza', 'Sara', 'Rayan', 'Inès', 'Zakaria', 'Meryem', 'Amine', 'Hajar', 'Ilyas',
  'Aya', 'Yanis', 'Soukaina', 'Reda', 'Chaimae', 'Nadia', 'Karim', 'Idriss', 'Hind', 'Walid',
  'Zineb', 'Otmane', 'Rim', 'Bilal', 'Asmae', 'Taha',
];
const LAST_FR = [
  'El Fassi', 'Bennani', 'Alaoui', 'Tazi', 'Idrissi', 'Benjelloun', 'Chraibi', 'Berrada', 'Lahlou', 'Squalli',
  'Kettani', 'Tahiri', 'Benkirane', 'El Mansouri', 'Ouazzani', 'Filali', 'Bensouda', 'Amrani', 'Zniber', 'Sefrioui',
  'El Khattabi', 'Bennis', 'Cherkaoui', 'Hajji', 'Naciri', 'El Mokri', 'Kadiri', 'Saadi', 'El Yazidi', 'Mernissi',
  'Guessous', 'Benslimane', 'Skalli', 'Benabdallah', 'El Andaloussi', 'Berradaoui',
];
const FIRST_AR = [
  'أمين', 'يوسف', 'سلمى', 'عمر', 'إيمان', 'مهدي', 'خديجة', 'أنس', 'نور', 'آدم',
  'لينا', 'حمزة', 'سارة', 'ريان', 'زكرياء', 'مريم', 'حنان', 'إلياس', 'آية', 'ياسين',
];
const LAST_AR = [
  'الفاسي', 'بناني', 'العلوي', 'التازي', 'الإدريسي', 'بنجلون', 'الشرايبي', 'برادة', 'لحلو', 'الصقلي',
  'الكتاني', 'الطاهري', 'المنصوري', 'الوزاني', 'الفيلالي', 'بنسودة', 'العمراني', 'الزنبر', 'السفريوي', 'الخطابي',
];
const MOTHERS = [
  'Fatima-Zahra', 'Khadija', 'Aicha', 'Hassania', 'Naima', 'Latifa', 'Samira', 'Wafae', 'Btissam', 'Ghita',
  'Siham', 'Rajae', 'Karima', 'Najat', 'Malika', 'Hanane', 'Souad', 'Zohra', 'Habiba', 'Touria',
];
const FATHERS = [
  'Mohammed', 'Hassan', 'Driss', 'Abdelilah', 'Mustapha', 'Said', 'Rachid', 'Khalid', 'Adil', 'Mourad',
  'Nabil', 'Younes', 'Samir', 'Houcine', 'Abdellah', 'Fouad', 'Tarik', 'Jamal', 'Aziz', 'Lahcen',
];
const LONG_FR_FIRST = 'Abderrahmane Mohammed Amine Youssef';
const LONG_FR_LAST = 'El Idrissi Benjelloun El Fassi Alaoui';
const LONG_AR_FIRST = 'عبد الرحمن محمد الأمين يوسف';
const LONG_AR_LAST = 'الفاسي بنجلون الإدريسي العلوي التازي';

export type PickupStatusName = (typeof PICKUP_STATUSES)[number];
export type GuardianName = 'MOTHER' | 'FATHER' | 'GUARDIAN';

export type AccountPlan = {
  key: string;
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  locale: 'fr' | 'ar';
  role: 'CENTER_ADMIN' | 'TEACHER' | 'RECEPTION' | 'PARENT';
};

export type StudentPlan = {
  index: number;
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string | null;
  academicLevel: AcademicLevel | null;
  status: 'ACTIVE' | 'INACTIVE';
  notes: string | null;
  classIndexes: number[];
};

export type ClassPlan = { index: number; id: string; name: string; subject: string };
export type RoomPlan = { index: number; id: string; name: string; description: string; capacity: number };
export type SchedulePlan = {
  key: string;
  id: string;
  classIndex: number;
  roomIndex: number;
  weekday: (typeof WEEKDAYS)[number];
  startTime: string;
  endTime: string;
  effectiveFrom: string;
  slot: 'primary' | 'second' | 'third';
};
export type LinkPlan = {
  id: string;
  parentIndex: number;
  studentIndex: number;
  relationship: GuardianName;
  canRequestPickup: boolean;
};
export type PickupPlan = {
  index: number;
  id: string;
  studentIndex: number;
  classIndex: number;
  scheduleKey: string;
  parentIndex: number;
  status: PickupStatusName;
};
export type NotificationPlan = {
  index: number;
  id: string;
  pickupIndex: number;
  channel: 'IN_APP' | 'PUSH';
  status: (typeof NOTIFICATION_STATUSES)[number];
  title: string;
  body: string;
};
export type SessionPlan = {
  key: string;
  scheduleKey: string;
  classIndex: number;
  sessionDate: string;
  startsAt: Date;
  endsAt: Date;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';
};

export type QaCatalog = {
  center: {
    id: string;
    slug: string;
    name: string;
    city: string;
    addressLine: string;
    phone: string;
    email: string;
  };
  admin: AccountPlan;
  teachers: AccountPlan[];
  reception: AccountPlan[];
  parents: AccountPlan[];
  students: StudentPlan[];
  classes: ClassPlan[];
  rooms: RoomPlan[];
  schedules: SchedulePlan[];
  assignments: Array<{ classIndex: number; teacherIndex: number }>;
  links: LinkPlan[];
  pickups: PickupPlan[];
  notifications: NotificationPlan[];
};

export function buildQaCatalog(): QaCatalog {
  const classes = classPlans();
  const rooms = roomPlans();
  const schedules = schedulePlans();
  const assignments = teacherAssignments();
  const links = parentLinks();
  const students = studentPlans(links);
  const parents = parentAccounts(links, students);
  const pickups = pickupPlans(students, links, schedules);
  const catalog: QaCatalog = {
    center: {
      id: stableId('center'),
      slug: QA_CENTER_SLUG,
      name: 'Centre QA Synthétique Al Andalous',
      city: 'Rabat',
      addressLine: '18 avenue Allal Ben Abdellah',
      phone: moroccoPhone(700),
      email: qaEmail('centre'),
    },
    admin: {
      key: 'admin',
      id: stableId('user:admin'),
      email: QA_ADMIN_EMAIL,
      firstName: 'Youssef',
      lastName: 'El Fassi',
      phone: moroccoPhone(701),
      locale: 'fr',
      role: 'CENTER_ADMIN',
    },
    teachers: teacherAccounts(),
    reception: receptionAccounts(),
    parents,
    students,
    classes,
    rooms,
    schedules,
    assignments,
    links,
    pickups,
    notifications: notificationPlans(pickups),
  };
  assertCatalog(catalog);
  return catalog;
}

export function sessionsFor(schedules: SchedulePlan[], now: Date): SessionPlan[] {
  const today = zonedParts(now, QA_TIME_ZONE);
  const sessions: SessionPlan[] = [];
  for (const schedule of schedules) {
    for (let offset = -6; offset <= 7; offset += 1) {
      const day = addCalendarDays(today, offset);
      const stamp = calendarDate(day);
      const noon = zonedDateTime(day.year, day.month, day.day, 12, 0, QA_TIME_ZONE);
      if (zonedParts(noon, QA_TIME_ZONE).weekday !== schedule.weekday) continue;
      if (stamp < schedule.effectiveFrom) continue;
      const [startHour, startMinute] = clock(schedule.startTime);
      const [endHour, endMinute] = clock(schedule.endTime);
      const startsAt = zonedDateTime(day.year, day.month, day.day, startHour, startMinute, QA_TIME_ZONE);
      const endsAt = zonedDateTime(day.year, day.month, day.day, endHour, endMinute, QA_TIME_ZONE);
      const status = endsAt <= now ? 'COMPLETED' : startsAt <= now ? 'IN_PROGRESS' : 'SCHEDULED';
      sessions.push({
        key: `${schedule.key}:${stamp}`,
        scheduleKey: schedule.key,
        classIndex: schedule.classIndex,
        sessionDate: stamp,
        startsAt,
        endsAt,
        status,
      });
    }
  }
  return sessions;
}

export function moroccoPhone(serial: number): string {
  const digits = String(600000000 + serial).padStart(9, '0');
  return `+212 ${digits.slice(0, 1)} ${digits.slice(1, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)}`;
}

function classPlans(): ClassPlan[] {
  const rows: Array<[string, string]> = [
    ['Soutien mathématiques — préparation au baccalauréat international', 'Mathématiques'],
    ['ورشة اللغة العربية والتواصل والتعبير الكتابي', 'اللغة العربية'],
    ['Français 6e', 'Français'],
    ['Anglais 5e', 'Anglais'],
    ['Physique-Chimie — 1re année bac', 'Physique-Chimie'],
    ['Sciences de la vie et de la terre', 'SVT'],
    ['Histoire-Géographie 3e', 'Histoire-Géographie'],
    ['Informatique collège', 'Informatique'],
    ['Éveil préscolaire', 'Éveil'],
    ['Lecture CP', 'Lecture'],
    ['Arabe CE3', 'Arabe'],
    ['Philosophie — 2e année bac', 'Philosophie'],
  ];
  return rows.map(([name, subject], index) => ({ index, id: stableId(`class:${index}`), name, subject }));
}

function roomPlans(): RoomPlan[] {
  const rows: Array<[string, string, number]> = [
    ['Salle Atlas', 'Salle de cours du premier étage', 24],
    ['Salle Rif', 'Salle de langues', 20],
    ['Salle Souss', 'Salle polyvalente', 18],
    ['Laboratoire Ibn Rochd', 'Travaux pratiques', 16],
    ['Salle des arts', 'Atelier', 12],
    ['Amphithéâtre Al Qarawiyyin', 'Grande salle du rez-de-chaussée', 40],
  ];
  return rows.map(([name, description, capacity], index) => ({
    index,
    id: stableId(`room:${index}`),
    name,
    description,
    capacity,
  }));
}

function schedulePlans(): SchedulePlan[] {
  const plans: SchedulePlan[] = [];
  for (let classIndex = 0; classIndex < 12; classIndex += 1) {
    plans.push(schedule(classIndex, classIndex % 5, 'A', classIndex % 6, 'primary'));
    plans.push(schedule(classIndex, (classIndex + 2) % 5, 'C', (classIndex + 3) % 6, 'second'));
    if (classIndex < 6) plans.push(schedule(classIndex, (classIndex + 1) % 5, 'E', (classIndex + 1) % 6, 'third'));
  }
  return plans;
}

function schedule(
  classIndex: number,
  weekdayIndex: number,
  band: keyof typeof BANDS,
  roomIndex: number,
  slot: SchedulePlan['slot'],
): SchedulePlan {
  const key = `schedule:${classIndex}:${slot}`;
  return {
    key,
    id: stableId(key),
    classIndex,
    roomIndex,
    weekday: WEEKDAYS[weekdayIndex] ?? 'MONDAY',
    startTime: BANDS[band].startTime,
    endTime: BANDS[band].endTime,
    effectiveFrom: EFFECTIVE_FROM,
    slot,
  };
}

function teacherAssignments(): Array<{ classIndex: number; teacherIndex: number }> {
  const rows: Array<{ classIndex: number; teacherIndex: number }> = [];
  for (let classIndex = 0; classIndex < 12; classIndex += 1) {
    rows.push({ classIndex, teacherIndex: classIndex });
    if (classIndex >= 6) rows.push({ classIndex, teacherIndex: classIndex - 6 });
  }
  return rows;
}

function parentLinks(): LinkPlan[] {
  const groups = [
    { parents: 22, children: 3 },
    { parents: 10, children: 2 },
    { parents: 8, children: 1 },
  ];
  const links: LinkPlan[] = [];
  let parentIndex = 0;
  let studentIndex = 0;
  for (const group of groups) {
    for (let parent = 0; parent < group.parents; parent += 1) {
      for (let child = 0; child < group.children; child += 1) {
        links.push(link(parentIndex, studentIndex));
        studentIndex += 1;
      }
      parentIndex += 1;
    }
  }
  links.push(link(1, 0));
  return links;
}

function link(parentIndex: number, studentIndex: number): LinkPlan {
  return {
    id: stableId(`link:${parentIndex}:${studentIndex}`),
    parentIndex,
    studentIndex,
    relationship: relationshipFor(parentIndex),
    canRequestPickup: parentIndex !== 39,
  };
}

function relationshipFor(parentIndex: number): GuardianName {
  if (parentIndex >= 38) return 'GUARDIAN';
  return parentIndex % 2 === 0 ? 'MOTHER' : 'FATHER';
}

function studentPlans(links: LinkPlan[]): StudentPlan[] {
  const primaryParent = new Map<number, number>();
  for (const row of links) {
    if (!primaryParent.has(row.studentIndex)) primaryParent.set(row.studentIndex, row.parentIndex);
  }
  const students: StudentPlan[] = [];
  const usedNames = new Set<string>();
  for (let index = 0; index < 100; index += 1) {
    const parentIndex = primaryParent.get(index);
    const arabic = parentIndex !== undefined && parentIndex % 4 === 0;
    const ordinal = links.filter((row) => row.parentIndex === parentIndex && row.studentIndex <= index).length - 1;
    const family = parentIndex === undefined
      ? { firstName: FIRST_FR[index % FIRST_FR.length] ?? 'Amina', lastName: LAST_FR[(index + 7) % LAST_FR.length] ?? 'Alaoui' }
      : familyName(parentIndex, Math.max(0, ordinal), arabic);
    const extra = arabic ? (FIRST_FR[index % FIRST_FR.length] ?? 'Nour') : (FIRST_AR[index % FIRST_AR.length] ?? 'نور');
    const named = claimName(usedNames, family.firstName, family.lastName, extra);
    students.push({
      index,
      id: stableId(`student:${index}`),
      firstName: named.firstName,
      lastName: named.lastName,
      dateOfBirth: index % 17 === 0 ? null : birthDate(index),
      academicLevel: UNSET_LEVELS.has(index) ? null : (ACADEMIC_LEVELS[index % ACADEMIC_LEVELS.length] ?? null),
      status: INACTIVE_STUDENTS.has(index) ? 'INACTIVE' : 'ACTIVE',
      notes: index % 11 === 0 ? (arabic ? 'ملاحظة عائلية: يُفضّل التواصل مع الولي قبل الخروج.' : 'Autorisation de sortie confirmée avec le parent.') : null,
      classIndexes: classIndexesFor(index),
    });
  }
  const french = students[4];
  const arabicStudent = students[0];
  if (french) {
    french.firstName = LONG_FR_FIRST;
    french.lastName = LONG_FR_LAST;
  }
  if (arabicStudent) {
    arabicStudent.firstName = LONG_AR_FIRST;
    arabicStudent.lastName = LONG_AR_LAST;
  }
  return students;
}

function claimName(used: Set<string>, firstName: string, lastName: string, extra: string): { firstName: string; lastName: string } {
  const primary = `${firstName} ${lastName}`;
  if (!used.has(primary)) {
    used.add(primary);
    return { firstName, lastName };
  }
  const combined = `${firstName} ${extra}`.slice(0, 80);
  used.add(`${combined} ${lastName}`);
  return { firstName: combined, lastName };
}

function familyName(parentIndex: number, ordinal: number, arabic: boolean): { firstName: string; lastName: string } {
  const firstPool = arabic ? FIRST_AR : FIRST_FR;
  const lastPool = arabic ? LAST_AR : LAST_FR;
  return {
    firstName: firstPool[(parentIndex * 3 + ordinal) % firstPool.length] ?? 'Amina',
    lastName: lastPool[parentIndex % lastPool.length] ?? 'Alaoui',
  };
}

function classIndexesFor(index: number): number[] {
  if (index >= 96) return [];
  const primary = primaryClass(index);
  if (index < 40) return [primary];
  if (index < 90) return [primary, (primary + 5) % 12];
  return [primary, (primary + 3) % 12, (primary + 8) % 12];
}

function primaryClass(index: number): number {
  const sizes = [20, 16, 14, 12, 10, 8, 6, 4, 3, 2, 1, 0];
  let cursor = 0;
  for (let classIndex = 0; classIndex < sizes.length; classIndex += 1) {
    const size = sizes[classIndex] ?? 0;
    if (index < cursor + size) return classIndex;
    cursor += size;
  }
  return 0;
}

function birthDate(index: number): string {
  const year = 2009 + (index % 11);
  const month = String((index % 12) + 1).padStart(2, '0');
  const day = String((index % 27) + 1).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parentAccounts(links: LinkPlan[], students: StudentPlan[]): AccountPlan[] {
  return Array.from({ length: 40 }, (_, index) => {
    const child = links.find((row) => row.parentIndex === index);
    const student = students[child?.studentIndex ?? 0];
    const relationship = relationshipFor(index);
    const firstName = relationship === 'MOTHER'
      ? (MOTHERS[index % MOTHERS.length] ?? 'Khadija')
      : relationship === 'FATHER'
        ? (FATHERS[index % FATHERS.length] ?? 'Hassan')
        : index === 38 ? 'Nawal' : 'Fouzia';
    return {
      key: `parent:${index}`,
      id: stableId(`user:parent:${index}`),
      email: qaEmail(`parent-${String(index + 1).padStart(2, '0')}`),
      firstName,
      lastName: student?.lastName ?? 'Alaoui',
      phone: moroccoPhone(800 + index),
      locale: index % 4 === 0 ? 'ar' : 'fr',
      role: 'PARENT',
    };
  });
}

function teacherAccounts(): AccountPlan[] {
  const rows: Array<[string, string]> = [
    ['Nadia', 'Alaoui'],
    ['Karim', 'Bennani'],
    ['Imane', 'Tazi'],
    ['Mehdi', 'Idrissi'],
    ['Sara', 'Chraibi'],
    ['Omar', 'Berrada'],
    ['Hind', 'Lahlou'],
    ['Amine', 'Squalli'],
    ['Meryem', 'Kettani'],
    ['Yassine', 'Tahiri'],
    ['Salma', 'Filali'],
    ['Reda', 'Amrani'],
  ];
  return rows.map(([firstName, lastName], index) => ({
    key: `teacher:${index}`,
    id: stableId(`user:teacher:${index}`),
    email: qaEmail(`teacher-${String(index + 1).padStart(2, '0')}`),
    firstName,
    lastName,
    phone: moroccoPhone(500 + index),
    locale: index % 5 === 0 ? 'ar' : 'fr',
    role: 'TEACHER',
  }));
}

function receptionAccounts(): AccountPlan[] {
  const rows: Array<[string, string]> = [
    ['Houda', 'Benkirane'],
    ['Hicham', 'Ouazzani'],
    ['Ghita', 'Bensouda'],
  ];
  return rows.map(([firstName, lastName], index) => ({
    key: `reception:${index}`,
    id: stableId(`user:reception:${index}`),
    email: qaEmail(`reception-${String(index + 1).padStart(2, '0')}`),
    firstName,
    lastName,
    phone: moroccoPhone(600 + index),
    locale: 'fr',
    role: 'RECEPTION',
  }));
}

function pickupPlans(students: StudentPlan[], links: LinkPlan[], schedules: SchedulePlan[]): PickupPlan[] {
  const eligible: Array<{ studentIndex: number; classIndex: number; parentIndex: number; scheduleKey: string }> = [];
  for (const student of students) {
    if (student.status !== 'ACTIVE') continue;
    const parents = links.filter((row) => row.studentIndex === student.index && row.canRequestPickup);
    const parent = parents[0];
    if (!parent) continue;
    for (const classIndex of student.classIndexes) {
      const schedule = schedules.find((row) => row.classIndex === classIndex && row.slot === 'primary');
      if (!schedule) continue;
      eligible.push({
        studentIndex: student.index,
        classIndex,
        parentIndex: parent.parentIndex,
        scheduleKey: schedule.key,
      });
    }
  }
  const picked: PickupPlan[] = [];
  const seen = new Set<string>();
  for (let step = 0; step < eligible.length && picked.length < 50; step += 1) {
    const row = eligible[(step * 7) % eligible.length];
    if (!row) continue;
    const key = `${row.studentIndex}:${row.scheduleKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const index = picked.length;
    picked.push({
      index,
      id: stableId(`pickup:${index}`),
      ...row,
      status: PICKUP_STATUSES[index % PICKUP_STATUSES.length] ?? 'PENDING',
    });
  }
  return picked;
}

function notificationPlans(pickups: PickupPlan[]): NotificationPlan[] {
  return Array.from({ length: 30 }, (_, index) => {
    const pickup = pickups[index];
    if (!pickup) throw new Error('Notification requires a pickup request');
    const arabic = index % 2 === 1;
    return {
      index,
      id: stableId(`notification:${index}`),
      pickupIndex: pickup.index,
      channel: index % 2 === 0 ? 'IN_APP' : 'PUSH',
      status: NOTIFICATION_STATUSES[index % NOTIFICATION_STATUSES.length] ?? 'PENDING',
      title: arabic ? `استلام — طلب ${index + 1}` : `Sortie scolaire — demande ${index + 1}`,
      body: arabic ? 'تم تحديث طلب الاستلام في مركز الأندلس.' : 'Le centre a mis à jour la demande de récupération.',
    };
  });
}

function assertCatalog(catalog: QaCatalog): void {
  const teachersByClass = new Map<number, string[]>();
  for (const assignment of catalog.assignments) {
    const list = teachersByClass.get(assignment.classIndex) ?? [];
    list.push(catalog.teachers[assignment.teacherIndex]?.id ?? '');
    teachersByClass.set(assignment.classIndex, list);
  }
  const windows: ScheduleWindow[] = catalog.schedules.map((schedule) => ({
    id: schedule.id,
    classId: catalog.classes[schedule.classIndex]?.id ?? schedule.id,
    weekday: schedule.weekday,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    effectiveFrom: schedule.effectiveFrom,
    effectiveUntil: null,
    teacherIds: teachersByClass.get(schedule.classIndex) ?? [],
  }));
  for (const candidate of windows) {
    const conflict = scheduleConflict(candidate, windows);
    if (conflict) throw new Error(`Synthetic schedule ${candidate.id} conflicts on ${conflict}`);
  }
  const rooms: RoomWindow[] = catalog.schedules.map((schedule) => ({
    id: schedule.id,
    roomId: catalog.rooms[schedule.roomIndex]?.id ?? null,
    weekday: schedule.weekday,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    effectiveFrom: schedule.effectiveFrom,
    effectiveUntil: null,
  }));
  for (const candidate of rooms) {
    if (roomScheduleConflict(candidate, rooms)) throw new Error(`Synthetic room schedule ${candidate.id} overlaps`);
  }
  if (catalog.pickups.length !== 50) throw new Error(`Expected 50 pickup plans, got ${catalog.pickups.length}`);
  const names = catalog.students.map((student) => `${student.firstName} ${student.lastName}`);
  if (new Set(names).size !== names.length) throw new Error('Synthetic student names are not unique');
  for (const person of [...catalog.students, ...catalog.parents, ...catalog.teachers, catalog.admin, ...catalog.reception]) {
    if (person.firstName.length < 1 || person.firstName.length > 80 || person.lastName.length < 1 || person.lastName.length > 80) {
      throw new Error(`Name out of range for ${person.firstName} ${person.lastName}`);
    }
  }
}

function clock(value: string): [number, number] {
  const [hour, minute] = value.split(':').map((part) => Number(part));
  return [hour ?? 0, minute ?? 0];
}
