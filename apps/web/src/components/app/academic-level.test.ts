import { ACADEMIC_LEVELS, ACADEMIC_STAGES } from '@wasli/validation';
import { describe, expect, it } from 'vitest';
import { academicLevelGroups, academicLevelLabel, academicLevelText, academicStageLabel, matchesLevelQuery } from './academic-level';

describe('academic level labels', () => {
  it('renders every Moroccan level in French and Arabic', () => {
    const covered = ACADEMIC_STAGES.flatMap((stage) => [...stage.levels]);
    expect(covered).toEqual([...ACADEMIC_LEVELS]);
    for (const level of ACADEMIC_LEVELS) {
      expect(academicLevelLabel(level, 'fr').length).toBeGreaterThan(0);
      expect(academicLevelLabel(level, 'ar').length).toBeGreaterThan(0);
    }
    expect(academicLevelLabel('PRIMARY_1', 'ar')).toBe('الأولى ابتدائي');
    expect(academicLevelLabel('PRIMARY_1', 'fr')).toBe('1re année primaire');
    expect(academicLevelLabel('HIGH_COMMON', 'ar')).toBe('الجذع المشترك');
    expect(academicLevelLabel('HIGH_COMMON', 'fr')).toBe('Tronc commun');
    expect(academicLevelLabel('LICENSE_1', 'ar')).toBe('السنة الأولى إجازة');
    expect(academicLevelLabel('LICENSE_1', 'fr')).toBe('1re année de licence');
    expect(academicLevelLabel('OTHER', 'ar')).toBe('تعليم آخر');
    expect(academicLevelLabel('OTHER', 'fr')).toBe('Autre enseignement');
    expect(academicLevelLabel('PRESCHOOL_PS', 'ar')).toBe('Petite Section (PS)');
    expect(academicLevelLabel('PRESCHOOL_PS', 'fr')).toBe('Petite Section (PS)');
  });

  it('renders stage groups in both languages and falls back when the level is missing', () => {
    expect(academicStageLabel('PRIMARY', 'ar')).toBe('التعليم الابتدائي');
    expect(academicStageLabel('PRIMARY', 'fr')).toBe('Enseignement primaire');
    expect(academicStageLabel('HIGHER', 'ar')).toBe('التعليم العالي');
    expect(academicStageLabel('HIGH', 'fr')).toBe('Enseignement secondaire');
    expect(academicStageLabel('HIGH', 'ar')).toBe('التعليم الثانوي التأهيلي');
    expect(academicStageLabel('HIGHER', 'fr')).toBe('Enseignement supérieur');
    expect(academicLevelText(null, 'ar')).toBeNull();
    expect(academicLevelText(undefined, 'fr')).toBeNull();
    expect(academicLevelText('', 'ar')).toBeNull();
    expect(academicLevelText('PRIMARY_7', 'fr')).toBeNull();
    expect(academicLevelText('MIDDLE_2', 'ar')).toBe('الثانية إعدادي');
    expect(academicLevelText('MIDDLE_2', 'fr')).toBe('2e année collège');
  });

  it('filters grouped levels in French and Arabic without dropping other stages', () => {
    const all = academicLevelGroups('fr', '');
    expect(all.map((group) => group.label)).toEqual([
      'Éducation préscolaire',
      'Enseignement primaire',
      'Enseignement collégial',
      'Enseignement secondaire',
      'Enseignement supérieur',
      'Autre',
    ]);
    expect(all.flatMap((group) => group.levels.map((level) => level.id))).toEqual([...ACADEMIC_LEVELS]);
    expect(academicLevelGroups('fr', 'bac').flatMap((group) => group.levels.map((level) => level.id))).toEqual(['HIGH_1', 'HIGH_2']);
    expect(academicLevelGroups('ar', 'باكالوريا').map((group) => group.id)).toEqual(['HIGH']);
    expect(academicLevelGroups('fr', 'ابتدائي').flatMap((group) => group.levels.map((level) => level.id))).toEqual([
      'PRIMARY_1', 'PRIMARY_2', 'PRIMARY_3', 'PRIMARY_4', 'PRIMARY_5', 'PRIMARY_6',
    ]);
    const licence = academicLevelGroups('ar', 'licence');
    expect(licence.map((group) => group.id)).toEqual(['HIGHER']);
    expect(licence[0]?.levels[0]?.label).toBe('السنة الأولى إجازة');
    expect(academicLevelGroups('fr', 'licence').map((group) => group.id)).toEqual(['HIGHER']);
    expect(matchesLevelQuery('non', 'Non renseigné')).toBe(true);
    expect(matchesLevelQuery('primaire', 'Non renseigné')).toBe(false);
    expect(matchesLevelQuery('', 'غير محدد')).toBe(true);
  });
});
