const labels: Record<string, string> = {
  PENDING: 'En attente',
  SCHEDULED: 'Planifiée',
  NOTIFIED: 'Arrivée signalée',
  PREPARING: 'En préparation',
  READY: 'Prêt',
  HANDED_OVER: 'Remis',
  CANCELLED: 'Annulée',
  REJECTED: 'Refusée',
  EXPIRED: 'Expirée',
};

const arabic: Record<string, string> = {
  PENDING: 'في الانتظار',
  SCHEDULED: 'مجدولة',
  NOTIFIED: 'تم الإبلاغ عن الوصول',
  PREPARING: 'قيد التحضير',
  READY: 'جاهز',
  HANDED_OVER: 'تم التسليم',
  CANCELLED: 'ملغاة',
  REJECTED: 'مرفوضة',
  EXPIRED: 'منتهية',
};

const weekdays: Record<string, { fr: string; ar: string }> = {
  MONDAY: { fr: 'Lundi', ar: 'الاثنين' },
  TUESDAY: { fr: 'Mardi', ar: 'الثلاثاء' },
  WEDNESDAY: { fr: 'Mercredi', ar: 'الأربعاء' },
  THURSDAY: { fr: 'Jeudi', ar: 'الخميس' },
  FRIDAY: { fr: 'Vendredi', ar: 'الجمعة' },
  SATURDAY: { fr: 'Samedi', ar: 'السبت' },
  SUNDAY: { fr: 'Dimanche', ar: 'الأحد' },
};

const records: Record<string, { fr: string; ar: string }> = {
  ACTIVE: { fr: 'Actif', ar: 'نشط' },
  INVITED: { fr: 'Invité', ar: 'مدعو' },
  INACTIVE: { fr: 'Inactif', ar: 'غير نشط' },
  ARCHIVED: { fr: 'Archivée', ar: 'مؤرشفة' },
  MOTHER: { fr: 'Mère', ar: 'أم' },
  FATHER: { fr: 'Père', ar: 'أب' },
  GUARDIAN: { fr: 'Tuteur', ar: 'وصي' },
  OTHER: { fr: 'Autre', ar: 'آخر' },
};

export function statusLabel(status: string, locale: 'fr' | 'ar' = 'fr'): string {
  if (locale === 'ar') return arabic[status] ?? status;
  return labels[status] ?? status;
}

export function recordLabel(value: string, locale: 'fr' | 'ar' = 'fr'): string {
  return records[value]?.[locale] ?? value;
}

export function weekdayLabel(value: string, locale: 'fr' | 'ar' = 'fr'): string {
  return weekdays[value]?.[locale] ?? value;
}

const activity: Record<string, { fr: string; ar: string }> = {
  'student.created': { fr: 'Élève ajouté', ar: 'تمت إضافة تلميذ' },
  'student.updated': { fr: 'Élève modifié', ar: 'تم تعديل تلميذ' },
  'student.archived': { fr: 'Élève archivé', ar: 'تمت أرشفة تلميذ' },
  'student.enrolled': { fr: 'Élève inscrit', ar: 'تم تسجيل تلميذ' },
  'student.unenrolled': { fr: 'Inscription retirée', ar: 'تم سحب التسجيل' },
  'parent.created': { fr: 'Parent ajouté', ar: 'تمت إضافة ولي' },
  'parent.updated': { fr: 'Parent modifié', ar: 'تم تعديل ولي' },
  'parent.linked': { fr: 'Parent lié', ar: 'تم ربط ولي' },
  'parent.unlinked': { fr: 'Lien parent retiré', ar: 'تم سحب رابط الولي' },
  'teacher.created': { fr: 'Enseignant ajouté', ar: 'تمت إضافة معلم' },
  'teacher.updated': { fr: 'Enseignant modifié', ar: 'تم تعديل معلم' },
  'teacher.assigned': { fr: 'Enseignant affecté', ar: 'تم تعيين معلم' },
  'teacher.unassigned': { fr: 'Affectation retirée', ar: 'تم سحب التعيين' },
  'class.created': { fr: 'Classe ajoutée', ar: 'تمت إضافة قسم' },
  'class.updated': { fr: 'Classe modifiée', ar: 'تم تعديل قسم' },
  'class.archived': { fr: 'Classe archivée', ar: 'تمت أرشفة قسم' },
  'schedule.created': { fr: 'Créneau ajouté', ar: 'تمت إضافة حصة' },
  'schedule.updated': { fr: 'Créneau modifié', ar: 'تم تعديل حصة' },
  'schedule.deleted': { fr: 'Créneau retiré', ar: 'تم سحب حصة' },
  'pickup.created': { fr: 'Demande créée', ar: 'تم إنشاء طلب' },
  'pickup.notified': { fr: 'Arrivée signalée', ar: 'تم الإبلاغ عن الوصول' },
  'pickup.preparing': { fr: 'Préparation commencée', ar: 'بدأ التحضير' },
  'pickup.ready': { fr: 'Élève prêt', ar: 'التلميذ جاهز' },
  'pickup.handed_over': { fr: 'Remise confirmée', ar: 'تم تأكيد التسليم' },
  'pickup.cancelled': { fr: 'Demande annulée', ar: 'تم إلغاء الطلب' },
  'pickup.rejected': { fr: 'Demande refusée', ar: 'تم رفض الطلب' },
  'pickup.expired': { fr: 'Demande expirée', ar: 'انتهت صلاحية الطلب' },
  'center.registered': { fr: 'Centre enregistré', ar: 'تم تسجيل المركز' },
  'auth.login': { fr: 'Connexion', ar: 'تسجيل الدخول' },
};

export function activityLabel(action: string, locale: 'fr' | 'ar' = 'fr'): string {
  return activity[action]?.[locale] ?? (locale === 'ar' ? 'عملية مسجّلة' : 'Opération enregistrée');
}

const LRI = '\u2066';
const PDI = '\u2069';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function clockParts(value: Date): { day: string; month: string; year: string; hour: string; minute: string } {
  return {
    day: pad(value.getDate()),
    month: pad(value.getMonth() + 1),
    year: String(value.getFullYear()),
    hour: pad(value.getHours()),
    minute: pad(value.getMinutes()),
  };
}

/** Numeric stamps stay in an LTR isolate so Arabic layout cannot reverse them. */
function isolate(value: string): string {
  return `${LRI}${value}${PDI}`;
}

export function formatStamp(value: string, locale: 'fr' | 'ar' = 'fr'): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (locale === 'fr') {
    const formatted = new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      numberingSystem: 'latn',
    }).format(date);
    return formatted.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  }
  const parts = clockParts(date);
  return isolate(`${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`);
}

export function formatClock(value: string, locale: 'fr' | 'ar' = 'fr'): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (locale === 'fr') {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      numberingSystem: 'latn',
    }).format(date).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  }
  const parts = clockParts(date);
  return isolate(`${parts.hour}:${parts.minute}`);
}

export function formatDay(value: Date, locale: 'fr' | 'ar' = 'fr'): string {
  if (locale === 'fr') {
    return new Intl.DateTimeFormat('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      numberingSystem: 'latn',
    }).format(value);
  }
  const weekday = new Intl.DateTimeFormat('ar-MA', { weekday: 'long' }).format(value);
  const month = new Intl.DateTimeFormat('ar-MA', { month: 'long' }).format(value);
  return `${weekday} ${LRI}${value.getDate()}${PDI} ${month}`;
}
