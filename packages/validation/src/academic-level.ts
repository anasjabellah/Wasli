export const ACADEMIC_LEVELS = [
  'PRESCHOOL_PS',
  'PRESCHOOL_MS',
  'PRESCHOOL_GS',
  'PRIMARY_1',
  'PRIMARY_2',
  'PRIMARY_3',
  'PRIMARY_4',
  'PRIMARY_5',
  'PRIMARY_6',
  'MIDDLE_1',
  'MIDDLE_2',
  'MIDDLE_3',
  'HIGH_COMMON',
  'HIGH_1',
  'HIGH_2',
  'LICENSE_1',
  'LICENSE_2',
  'LICENSE_3',
  'MASTER_1',
  'MASTER_2',
  'DOCTORATE',
  'OTHER',
] as const;

export type AcademicLevel = (typeof ACADEMIC_LEVELS)[number];

export const ACADEMIC_STAGES = [
  { id: 'PRESCHOOL', levels: ['PRESCHOOL_PS', 'PRESCHOOL_MS', 'PRESCHOOL_GS'] },
  { id: 'PRIMARY', levels: ['PRIMARY_1', 'PRIMARY_2', 'PRIMARY_3', 'PRIMARY_4', 'PRIMARY_5', 'PRIMARY_6'] },
  { id: 'MIDDLE', levels: ['MIDDLE_1', 'MIDDLE_2', 'MIDDLE_3'] },
  { id: 'HIGH', levels: ['HIGH_COMMON', 'HIGH_1', 'HIGH_2'] },
  { id: 'HIGHER', levels: ['LICENSE_1', 'LICENSE_2', 'LICENSE_3', 'MASTER_1', 'MASTER_2', 'DOCTORATE'] },
  { id: 'OTHER', levels: ['OTHER'] },
] as const satisfies readonly { id: string; levels: readonly AcademicLevel[] }[];

export type AcademicStage = (typeof ACADEMIC_STAGES)[number]['id'];
