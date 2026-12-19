import { todayStr } from './db.js';

export const isExpired = (h) => h.valid_until != null && h.valid_until < todayStr();

export const daysLeft = (h) =>
  h.valid_until == null ? null : Math.max(0, Math.round((Date.parse(h.valid_until + 'T00:00:00Z') - Date.parse(todayStr() + 'T00:00:00Z')) / 864e5));

export function usage(db, hospitalId) {
  const c = (role) => db.prepare('SELECT COUNT(*) c FROM users WHERE hospital_id = ? AND role = ?').get(hospitalId, role).c;
  return { doctors: c('doctor'), patients: c('patient') };
}

export function publicHospital(db, h) {
  return {
    id: h.id, name: h.name, plan: h.plan, active: !!h.active,
    validUntil: h.valid_until, daysLeft: daysLeft(h), expired: isExpired(h),
    maxDoctors: h.max_doctors, maxPatients: h.max_patients,
    usage: usage(db, h.id),
  };
}

// Yangi shifokor/bemor qo'shishdan oldin tarif va limitni tekshirish. Xato bo'lsa matn qaytaradi.
export function limitError(db, h, kind) {
  if (!h.active) return 'Kasalxona hisobi o\'chirilgan';
  if (isExpired(h)) return 'Tarif muddati tugagan. Davom etish uchun Pro tarifga o\'ting';
  const max = kind === 'doctors' ? h.max_doctors : h.max_patients;
  if (max != null && usage(db, h.id)[kind] >= max) {
    return `${kind === 'doctors' ? 'Shifokorlar' : 'Bemorlar'} limiti (${max}) to'ldi. Pro tarifga o'ting`;
  }
  return null;
}
