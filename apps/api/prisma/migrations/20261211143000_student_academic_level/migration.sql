-- School education level of a student. Null keeps existing students valid.
-- This is independent of Wasli class enrollment.
CREATE TYPE "AcademicLevel" AS ENUM (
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
    'OTHER'
);

ALTER TABLE "students" ADD COLUMN "academic_level" "AcademicLevel";

CREATE INDEX "students_center_id_academic_level_idx" ON "students"("center_id", "academic_level");

GRANT USAGE ON TYPE "AcademicLevel" TO wasli_app;
