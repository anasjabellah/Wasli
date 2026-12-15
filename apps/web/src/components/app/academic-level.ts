import { ACADEMIC_LEVELS, ACADEMIC_STAGES, type AcademicLevel, type AcademicStage } from '@wasli/validation';
import type { DashLocale } from './copy';

const stages: Record<DashLocale, Record<AcademicStage, string>> = {
  fr: {
    PRESCHOOL: 'Éducation préscolaire',
    PRIMARY: 'Enseignement primaire',
    MIDDLE: 'Enseignement collégial',
    HIGH: 'Enseignement secondaire',
    HIGHER: 'Enseignement supérieur',
    OTHER: 'Autre',
  },
  ar: {
    PRESCHOOL: 'التعليم الأولي',
    PRIMARY: 'التعليم الابتدائي',
    MIDDLE: 'التعليم الإعدادي',
    HIGH: 'التعليم الثانوي التأهيلي',
    HIGHER: 'التعليم العالي',
    OTHER: 'آخر',
  },
};

const levels: Record<DashLocale, Record<AcademicLevel, string>> = {
  fr: {
    PRESCHOOL_PS: 'Petite Section (PS)',
    PRESCHOOL_MS: 'Moyenne Section (MS)',
    PRESCHOOL_GS: 'Grande Section (GS)',
    PRIMARY_1: '1re année primaire',
    PRIMARY_2: '2e année primaire',
    PRIMARY_3: '3e année primaire',
    PRIMARY_4: '4e année primaire',
    PRIMARY_5: '5e année primaire',
    PRIMARY_6: '6e année primaire',
    MIDDLE_1: '1re année collège',
    MIDDLE_2: '2e année collège',
    MIDDLE_3: '3e année collège',
    HIGH_COMMON: 'Tronc commun',
    HIGH_1: '1re année baccalauréat',
    HIGH_2: '2e année baccalauréat',
    LICENSE_1: '1re année de licence',
    LICENSE_2: '2e année de licence',
    LICENSE_3: '3e année de licence',
    MASTER_1: '1re année de master',
    MASTER_2: '2e année de master',
    DOCTORATE: 'Doctorat',
    OTHER: 'Autre enseignement',
  },
  ar: {
    PRESCHOOL_PS: 'Petite Section (PS)',
    PRESCHOOL_MS: 'Moyenne Section (MS)',
    PRESCHOOL_GS: 'Grande Section (GS)',
    PRIMARY_1: 'الأولى ابتدائي',
    PRIMARY_2: 'الثانية ابتدائي',
    PRIMARY_3: 'الثالثة ابتدائي',
    PRIMARY_4: 'الرابعة ابتدائي',
    PRIMARY_5: 'الخامسة ابتدائي',
    PRIMARY_6: 'السادسة ابتدائي',
    MIDDLE_1: 'الأولى إعدادي',
    MIDDLE_2: 'الثانية إعدادي',
    MIDDLE_3: 'الثالثة إعدادي',
    HIGH_COMMON: 'الجذع المشترك',
    HIGH_1: 'الأولى باكالوريا',
    HIGH_2: 'الثانية باكالوريا',
    LICENSE_1: 'السنة الأولى إجازة',
    LICENSE_2: 'السنة الثانية إجازة',
    LICENSE_3: 'السنة الثالثة إجازة',
    MASTER_1: 'السنة الأولى ماستر',
    MASTER_2: 'السنة الثانية ماستر',
    DOCTORATE: 'الدكتوراه',
    OTHER: 'تعليم آخر',
  },
};

export function academicStageLabel(stage: AcademicStage, locale: DashLocale): string {
  return stages[locale][stage];
}

export function academicLevelLabel(level: AcademicLevel, locale: DashLocale): string {
  return levels[locale][level];
}

export function academicLevelText(level: string | null | undefined, locale: DashLocale): string | null {
  if (!level || !(ACADEMIC_LEVELS as readonly string[]).includes(level)) return null;
  return academicLevelLabel(level as AcademicLevel, locale);
}

export type AcademicLevelOption = { id: AcademicLevel; label: string };
export type AcademicLevelGroup = { id: AcademicStage; label: string; levels: AcademicLevelOption[] };

export function matchesLevelQuery(query: string, ...labels: string[]): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return labels.some((label) => label.toLocaleLowerCase().includes(needle));
}

export function academicLevelGroups(locale: DashLocale, query: string): AcademicLevelGroup[] {
  return ACADEMIC_STAGES.flatMap((stage) => {
    const matched = stage.levels.flatMap((id) => {
      if (!matchesLevelQuery(query, levels.fr[id], levels.ar[id])) return [];
      return [{ id, label: academicLevelLabel(id, locale) }];
    });
    if (matched.length === 0) return [];
    return [{ id: stage.id, label: academicStageLabel(stage.id, locale), levels: matched }];
  });
}

export { ACADEMIC_STAGES };
