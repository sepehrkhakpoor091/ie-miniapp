/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pure Professor Schedule Utilities:
 * - Asia/Tehran live status detection (office / class / thesis / research / admin / away)
 * - Smart Persian & Latin search across professor name, courses, rooms, and 6x6 timetable
 * - Normalization for Cloudflare Worker Bot KV compatibility
 * - Deep-link (?prof=ID / startapp=prof_ID) parsing
 * - Canvas-based lightweight image compression (<1200px) for AI schedule extraction
 */

import {
  Professor,
  ProfessorDayKey,
  ProfessorDaySchedule,
  ProfessorSchedule,
  ProfessorScheduleCell,
  ProfessorSlotType,
  ProfessorTimeSlotKey,
} from '../types';
import { DEFAULT_PROFESSORS_13, DEFAULT_SEMESTER } from '../data/professorsData';

export const PROFESSOR_DAYS: ProfessorDayKey[] = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
];

export const PROFESSOR_TIME_SLOTS: {
  key: ProfessorTimeSlotKey;
  labelFa: string;
  startHour: number;
  endHour: number;
}[] = [
  { key: '8-10', labelFa: '۸ تا ۱۰', startHour: 8, endHour: 10 },
  { key: '10-12', labelFa: '۱۰ تا ۱۲', startHour: 10, endHour: 12 },
  { key: '12-14', labelFa: '۱۲ تا ۱۴', startHour: 12, endHour: 14 },
  { key: '14-16', labelFa: '۱۴ تا ۱۶', startHour: 14, endHour: 16 },
  { key: '16-18', labelFa: '۱۶ تا ۱۸', startHour: 16, endHour: 18 },
  { key: '18-20', labelFa: '۱۸ تا ۲۰', startHour: 18, endHour: 20 },
];

export function normalizePersianText(raw: string): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ۀ/g, 'ه')
    .replace(/ة/g, 'ه')
    .replace(/[\u200c\u200d\u0640]/g, '') // strip ZWNJ/ZWJ/tatweel for flexible search & matching
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeDayKey(rawDay: string): ProfessorDayKey | null {
  const norm = normalizePersianText(rawDay).replace(/\s+/g, '');
  if (norm === 'شنبه') return 'شنبه';
  if (norm === 'یکشنبه' || norm === 'يكشنبه') return 'یکشنبه';
  if (norm === 'دوشنبه') return 'دوشنبه';
  if (norm === 'سهشنبه') return 'سه‌شنبه';
  if (norm === 'چهارشنبه') return 'چهارشنبه';
  if (norm === 'پنجشنبه') return 'پنجشنبه';
  return null;
}

export function normalizeTimeSlotKey(rawSlot: string): ProfessorTimeSlotKey | null {
  const clean = normalizePersianText(rawSlot).replace(/\s+/g, '').replace(/تا|الی|–|—/g, '-');
  const map: Record<string, ProfessorTimeSlotKey> = {
    '8-10': '8-10',
    '08-10': '8-10',
    '8:00-10:00': '8-10',
    '08:00-10:00': '8-10',
    '10-12': '10-12',
    '10:00-12:00': '10-12',
    '12-14': '12-14',
    '12:00-14:00': '12-14',
    '14-16': '14-16',
    '14:00-16:00': '14-16',
    '16-18': '16-18',
    '16:00-18:00': '16-18',
    '18-20': '18-20',
    '18:00-20:00': '18-20',
  };
  return map[clean] || null;
}

export function inferSlotTypeFromText(text: string): ProfessorSlotType {
  const norm = normalizePersianText(text);
  if (norm.includes('پاسخگویی') || norm.includes('پاسخگوئی')) return 'office';
  if (
    norm.includes('کلاس') ||
    norm.includes('گروه') ||
    norm.includes('(3.00)') ||
    norm.includes('(2.00)') ||
    norm.includes('(1.00)') ||
    norm.includes('شروع زوج') ||
    norm.includes('شروع فرد')
  ) {
    return 'class';
  }
  if (norm.includes('پایان نامه') || norm.includes('پایاننامه') || norm.includes('رساله')) {
    return 'thesis';
  }
  if (
    norm.includes('جلسات') ||
    norm.includes('اجرایی') ||
    norm.includes('مدیریتی') ||
    norm.includes('فناوری') ||
    norm.includes('نساجی') ||
    norm.includes('راهبری') ||
    norm.includes('موسسات')
  ) {
    return 'admin';
  }
  return 'research';
}

export function extractSummaryClassesFromSchedule(schedule: ProfessorSchedule): string[] {
  const seen = new Set<string>();
  const classes: string[] = [];

  for (const day of PROFESSOR_DAYS) {
    const dayObj = schedule[day];
    if (!dayObj) continue;
    for (const slot of PROFESSOR_TIME_SLOTS) {
      const cell = dayObj[slot.key];
      if (!cell || cell.type !== 'class' || !cell.text.trim()) continue;

      const parts = cell.text
        .split('/')
        .map((p) => p.trim())
        .filter(Boolean);
      for (const part of parts) {
        if (
          normalizePersianText(part).startsWith('گروه') ||
          normalizePersianText(part).includes('فعالیتهای اجرایی') ||
          normalizePersianText(part).includes('راهنمایی پایان') ||
          normalizePersianText(part).includes('مطالعه و تولید محتوا')
        ) {
          continue;
        }
        const cleanedTitle = part
          .replace(/\*\s*شروع\s*(فرد|زوج)/g, '')
          .replace(/\(\s*\d+(\.\d+)?\s*\)/g, '')
          .replace(/[،,]\s*گروه\s*\d+/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        const roomMatch = part.match(/کلاس\s+([A-Za-z]-?\d+|[A-Za-z]\d+)/i);
        const titleWithoutRoom = cleanedTitle
          .replace(/[،,]?\s*کلاس\s+[A-Za-z]-?\d+.*$/i, '')
          .replace(/[،,]?\s*کلاس\s+[A-Za-z]\d+.*$/i, '')
          .trim();

        const label = roomMatch
          ? `${titleWithoutRoom} (کلاس ${roomMatch[1].toUpperCase()})`
          : titleWithoutRoom;

        const key = normalizePersianText(titleWithoutRoom);
        if (key && !seen.has(key)) {
          seen.add(key);
          classes.push(label);
        }
      }
    }
  }
  return classes;
}

export function extractOfficeHoursSummaryFromSchedule(schedule: ProfessorSchedule): string {
  const entries: string[] = [];
  for (const day of PROFESSOR_DAYS) {
    const dayObj = schedule[day];
    if (!dayObj) continue;
    for (const slot of PROFESSOR_TIME_SLOTS) {
      const cell = dayObj[slot.key];
      if (!cell || cell.type !== 'office') continue;
      const toFa = (n: number) =>
        String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
      const startH = extractSubSlotBound(cell.text, 'from') ?? slot.startHour;
      const endH = extractSubSlotBound(cell.text, 'until') ?? slot.endHour;
      entries.push(`${day} ${toFa(startH)}-${toFa(endH)}`);
    }
  }
  return entries.length > 0 ? entries.join('، ') : 'طبق هماهنگی';
}

/**
 * Normalizes any raw Professor object (from Cloudflare Worker, AI vision parser, or legacy localStorage)
 * into the canonical Professor schema.
 */
export function normalizeProfessor(raw: Partial<Professor> | Record<string, unknown>): Professor {
  const rec = (raw || {}) as Record<string, unknown>;
  const rawName = String(rec.name || 'استاد بدون نام').trim();
  const id =
    String(rec.id || '').trim() ||
    `prof-${normalizePersianText(rawName).replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').slice(0, 28)}-${Date.now().toString(36)}`;

  const schedule: ProfessorSchedule = {};
  const rawSchedule = (rec.schedule && typeof rec.schedule === 'object'
    ? rec.schedule
    : {}) as Record<string, unknown>;

  for (const [dayRaw, slotsRaw] of Object.entries(rawSchedule)) {
    const dayKey = normalizeDayKey(dayRaw);
    if (!dayKey || !slotsRaw || typeof slotsRaw !== 'object') continue;
    const daySched: ProfessorDaySchedule = {};
    for (const [slotRaw, cellRaw] of Object.entries(slotsRaw as Record<string, unknown>)) {
      const slotKey = normalizeTimeSlotKey(slotRaw);
      if (!slotKey || !cellRaw) continue;
      if (typeof cellRaw === 'string') {
        const text = cellRaw.trim();
        if (text) {
          daySched[slotKey] = { text, type: inferSlotTypeFromText(text) };
        }
      } else if (typeof cellRaw === 'object') {
        const cellObj = cellRaw as Record<string, unknown>;
        const text = String(cellObj.text || '').trim();
        if (!text) continue;
        const rawType = String(cellObj.type || '').trim() as ProfessorSlotType;
        const validTypes: ProfessorSlotType[] = ['class', 'office', 'thesis', 'research', 'admin'];
        const type = validTypes.includes(rawType) ? rawType : inferSlotTypeFromText(text);
        daySched[slotKey] = { text, type };
      }
    }
    if (Object.keys(daySched).length > 0) {
      schedule[dayKey] = daySched;
    }
  }

  const rawClasses = Array.isArray(rec.classes)
    ? rec.classes.map((c) => String(c || '').trim()).filter(Boolean)
    : [];
  const legacyCourses = Array.isArray(rec.courses)
    ? (rec.courses as { name?: string; room?: string }[])
        .map((c) =>
          c?.name
            ? c.room
              ? `${c.name} (${c.room})`
              : String(c.name)
            : ''
        )
        .filter(Boolean)
    : [];
  const derivedClasses =
    rawClasses.length > 0
      ? rawClasses
      : extractSummaryClassesFromSchedule(schedule).length > 0
      ? extractSummaryClassesFromSchedule(schedule)
      : legacyCourses;

  const rawOfficeHours = String(rec.officeHours || '').trim();
  const officeHours =
    rawOfficeHours || extractOfficeHoursSummaryFromSchedule(schedule);

  return {
    id,
    name: rawName,
    semester: String(rec.semester || DEFAULT_SEMESTER).trim() || DEFAULT_SEMESTER,
    vroomUrl: String(rec.vroomUrl || '').trim(),
    officeRoom:
      String(rec.officeRoom || rec.office || 'گروه مهندسی صنایع').trim() ||
      'گروه مهندسی صنایع',
    officeHours,
    classes: derivedClasses,
    notes: rec.notes ? String(rec.notes).trim() : undefined,
    schedule,
    title: rec.title ? String(rec.title) : undefined,
    avatar: rec.avatar ? String(rec.avatar) : undefined,
    office: String(rec.officeRoom || rec.office || 'گروه مهندسی صنایع').trim(),
    isCurrentlyInOffice:
      typeof rec.isCurrentlyInOffice === 'boolean' ? rec.isCurrentlyInOffice : undefined,
    email: rec.email ? String(rec.email) : undefined,
    courses: Array.isArray(rec.courses)
      ? (rec.courses as Professor['courses'])
      : undefined,
  };
}

export function normalizeProfessorsList(rawList: unknown): Professor[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((item) => item && typeof item === 'object' && String((item as Record<string, unknown>).name || '').trim())
    .map((item) => normalizeProfessor(item as Record<string, unknown>));
}

/**
 * Determines whether bootstrap/cached professor data should fall back to the 13 complete FUM professors:
 * - Empty list
 * - Only 1 test professor
 * - Legacy mock list with no schedule objects at all
 */
export function shouldFallbackToDefaultProfessors(list: unknown): boolean {
  if (!Array.isArray(list) || list.length <= 1) return true;
  const normalized = normalizeProfessorsList(list);
  if (normalized.length <= 1) return true;
  const hasAnySchedule = normalized.some(
    (p) => p.schedule && Object.keys(p.schedule).length > 0
  );
  return !hasAnySchedule;
}

export function resolveProfessorsOrDefault(rawList: unknown): Professor[] {
  if (shouldFallbackToDefaultProfessors(rawList)) {
    return DEFAULT_PROFESSORS_13;
  }
  return normalizeProfessorsList(rawList);
}

// ============================================================================
// ASIA/TEHRAN LIVE STATUS ENGINE
// ============================================================================

export interface TehranTimeInfo {
  dayKey: ProfessorDayKey | 'جمعه';
  hour: number;
  minute: number;
  slotKey: ProfessorTimeSlotKey | null;
  formattedTimeFa: string;
}

const WEEKDAY_EN_TO_FA: Record<string, ProfessorDayKey | 'جمعه'> = {
  Sat: 'شنبه',
  Sun: 'یکشنبه',
  Mon: 'دوشنبه',
  Tue: 'سه‌شنبه',
  Wed: 'چهارشنبه',
  Thu: 'پنجشنبه',
  Fri: 'جمعه',
};

export function getTehranTimeInfo(now: Date = new Date()): TehranTimeInfo {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const weekdayEn = parts.find((p) => p.type === 'weekday')?.value || 'Sat';
  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  const dayKey = WEEKDAY_EN_TO_FA[weekdayEn] || 'شنبه';

  let slotKey: ProfessorTimeSlotKey | null = null;
  for (const s of PROFESSOR_TIME_SLOTS) {
    if (hour >= s.startHour && hour < s.endHour) {
      slotKey = s.key;
      break;
    }
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const toFa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

  return {
    dayKey,
    hour,
    minute,
    slotKey,
    formattedTimeFa: `${dayKey} • ${toFa(`${pad(hour)}:${pad(minute)}`)}`,
  };
}

function extractSubSlotBound(text: string, kind: 'from' | 'until'): number | null {
  const norm = normalizePersianText(text);
  const pattern = kind === 'from' ? /\(\s*از\s*(\d{1,2})\s*\)/ : /\(\s*الی\s*(\d{1,2})\s*\)/;
  const match = norm.match(pattern);
  if (!match) return null;
  const val = Number(match[1]);
  return Number.isFinite(val) ? val : null;
}

export interface ProfessorLiveStatus {
  status: 'office' | 'class' | 'thesis' | 'away';
  label: string;
  activeCellText?: string;
  isAvailableNow: boolean;
  hasClassToday: boolean;
  hasOfficeToday: boolean;
}

export function getProfessorLiveStatus(
  prof: Professor,
  now: Date = new Date()
): ProfessorLiveStatus {
  const tehran = getTehranTimeInfo(now);
  const schedule = prof.schedule || {};

  if (tehran.dayKey === 'جمعه') {
    return {
      status: 'away',
      label: '⚪️ خارج از ساعت پاسخگویی',
      isAvailableNow: false,
      hasClassToday: false,
      hasOfficeToday: false,
    };
  }

  const todaySched = schedule[tehran.dayKey] || {};
  const todayCells = Object.values(todaySched).filter(Boolean) as ProfessorScheduleCell[];
  const hasClassToday = todayCells.some((c) => c.type === 'class');
  const hasOfficeToday = todayCells.some((c) => c.type === 'office');

  if (!tehran.slotKey) {
    return {
      status: 'away',
      label: '⚪️ خارج از ساعت پاسخگویی',
      isAvailableNow: false,
      hasClassToday,
      hasOfficeToday,
    };
  }

  const activeCell = todaySched[tehran.slotKey];
  if (!activeCell || !activeCell.text.trim()) {
    return {
      status: 'away',
      label: '⚪️ خارج از ساعت پاسخگویی',
      isAvailableNow: false,
      hasClassToday,
      hasOfficeToday,
    };
  }

  // Handle compound sub-slot cells (e.g. "پاسخگویی حضوری (از ۹) / انجام پروژه های پژوهشی (الی ۹)")
  const segments = activeCell.text
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  let effectiveType: ProfessorSlotType | null = activeCell.type;
  let effectiveText = activeCell.text;

  if (segments.length > 1 && segments.some((s) => /\(\s*(از|الی)\s*[۰-۹0-9]+\s*\)/.test(s))) {
    let matchedSegment: string | null = null;
    for (const seg of segments) {
      const fromH = extractSubSlotBound(seg, 'from');
      const untilH = extractSubSlotBound(seg, 'until');
      const inFrom = fromH === null || tehran.hour >= fromH;
      const inUntil = untilH === null || tehran.hour < untilH;
      if (inFrom && inUntil) {
        matchedSegment = seg;
        break;
      }
    }
    if (matchedSegment) {
      effectiveText = matchedSegment;
      effectiveType = inferSlotTypeFromText(matchedSegment);
    } else {
      effectiveType = null;
    }
  } else {
    const fromH = extractSubSlotBound(activeCell.text, 'from');
    const untilH = extractSubSlotBound(activeCell.text, 'until');
    if (fromH !== null && tehran.hour < fromH) {
      effectiveType = null;
    }
    if (untilH !== null && tehran.hour >= untilH) {
      effectiveType = null;
    }
  }

  if (effectiveType === 'office') {
    return {
      status: 'office',
      label: '🟢 الان ساعت پاسخگویی',
      activeCellText: effectiveText,
      isAvailableNow: true,
      hasClassToday,
      hasOfficeToday,
    };
  }

  if (effectiveType === 'class') {
    return {
      status: 'class',
      label: '📘 الان سر کلاس',
      activeCellText: effectiveText,
      isAvailableNow: false,
      hasClassToday,
      hasOfficeToday,
    };
  }

  if (effectiveType === 'thesis') {
    return {
      status: 'thesis',
      label: '📝 راهنمایی پایان‌نامه',
      activeCellText: effectiveText,
      isAvailableNow: false,
      hasClassToday,
      hasOfficeToday,
    };
  }

  return {
    status: 'away',
    label: '⚪️ خارج از ساعت پاسخگویی',
    activeCellText: effectiveType ? effectiveText : undefined,
    isAvailableNow: false,
    hasClassToday,
    hasOfficeToday,
  };
}

// ============================================================================
// SMART SEARCH & CELL PARSING HELPERS
// ============================================================================

export function matchesProfessorSearch(prof: Professor, rawQuery: string): boolean {
  const q = normalizePersianText(rawQuery);
  if (!q) return true;

  const haystackParts: string[] = [
    prof.name,
    prof.officeRoom || '',
    prof.officeHours || '',
    prof.semester || '',
    prof.notes || '',
    ...(Array.isArray(prof.classes) ? prof.classes : []),
  ];

  const schedule = prof.schedule || {};
  for (const day of PROFESSOR_DAYS) {
    const dayObj = schedule[day];
    if (!dayObj) continue;
    for (const slot of PROFESSOR_TIME_SLOTS) {
      const cell = dayObj[slot.key];
      if (cell?.text) {
        haystackParts.push(cell.text);
      }
    }
  }

  const combined = normalizePersianText(haystackParts.join(' '));
  // Support matching room codes with or without hyphen (e.g., "A-12" or "A12" or "D208")
  const combinedNoHyphen = combined.replace(/-/g, '');
  const qNoHyphen = q.replace(/-/g, '');

  return combined.includes(q) || combinedNoHyphen.includes(qNoHyphen);
}

export interface ParsedScheduleSegment {
  cleanText: string;
  roomCode?: string;
  parity?: 'odd' | 'even';
  parityLabel?: string;
  timeHint?: string;
}

export function parseScheduleCellSegments(
  text: string,
  cellType?: ProfessorSlotType
): ParsedScheduleSegment[] {
  const trimmed = String(text || '').trim();
  const hasTimeSubSplit = /\(\s*(از|الی)\s*[۰-۹0-9]+\s*\)/.test(trimmed);
  const shouldSplitSlash =
    trimmed.includes('/') &&
    (cellType === 'class' ||
      hasTimeSubSplit ||
      /شروع\s*(فرد|زوج)/.test(trimmed) ||
      /کلاس\s+[A-Za-z]-?\d+/i.test(trimmed));

  const rawParts = shouldSplitSlash
    ? trimmed
        .split('/')
        .map((p) => p.trim())
        .filter(Boolean)
    : trimmed
    ? [trimmed]
    : [];

  return rawParts.map((part) => {
    const roomMatch = part.match(/کلاس\s+([A-Za-z]-?\d+|[A-Za-z]\d+)/i);
    const roomCode = roomMatch ? roomMatch[1].toUpperCase() : undefined;

    let parity: 'odd' | 'even' | undefined;
    let parityLabel: string | undefined;
    if (/شروع\s*زوج/.test(part)) {
      parity = 'even';
      parityLabel = 'شروع زوج';
    } else if (/شروع\s*فرد/.test(part)) {
      parity = 'odd';
      parityLabel = 'شروع فرد';
    }

    const timeHintMatch = part.match(/\(\s*(از|الی)\s*[۰-۹0-9]+\s*\)/);
    const timeHint = timeHintMatch ? timeHintMatch[0].replace(/[()]/g, '').trim() : undefined;

    let cleanText = part
      .replace(/\*\s*شروع\s*(فرد|زوج)/g, '')
      .replace(/شروع\s*(فرد|زوج)/g, '')
      .replace(/[،,]?\s*کلاس\s+[A-Za-z]-?\d+(\s+دانشکده\s+مهندسی)?/gi, '')
      .replace(/\(\s*(از|الی)\s*[۰-۹0-9]+\s*\)/g, '')
      .replace(/\s+/g, ' ')
      .replace(/[،,]\s*$/g, '')
      .trim();

    if (!cleanText) cleanText = part;

    return {
      cleanText,
      roomCode,
      parity,
      parityLabel,
      timeHint,
    };
  });
}

export interface VisibleScheduleDimensions {
  visibleDays: ProfessorDayKey[];
  visibleSlots: typeof PROFESSOR_TIME_SLOTS;
}

/**
 * Smart space optimization for mobile timetable:
 * - Hides Thursday ('پنجشنبه') row when the professor has zero entries on Thursday.
 * - Hides '18-20' column when the professor has zero entries in 18-20 across all days.
 */
export function getVisibleScheduleDimensions(
  schedule: ProfessorSchedule | undefined | null
): VisibleScheduleDimensions {
  const safeSched = schedule || {};

  const hasThursdayContent = PROFESSOR_TIME_SLOTS.some((slot) =>
    Boolean(safeSched['پنجشنبه']?.[slot.key]?.text?.trim())
  );

  const visibleDays: ProfessorDayKey[] = hasThursdayContent
    ? [...PROFESSOR_DAYS]
    : PROFESSOR_DAYS.filter((day) => day !== 'پنجشنبه');

  const hasEvening1820Content = PROFESSOR_DAYS.some((day) =>
    Boolean(safeSched[day]?.['18-20']?.text?.trim())
  );

  const visibleSlots = hasEvening1820Content
    ? [...PROFESSOR_TIME_SLOTS]
    : PROFESSOR_TIME_SLOTS.filter((slot) => slot.key !== '18-20');

  return { visibleDays, visibleSlots };
}

export interface CourseBadgeData {
  title: string;
  room?: string;
}

/**
 * Formats a summary course string like "تحقیق در عملیات ۱ (کلاس A-12)"
 * into a compact badge object { title: "تحقیق در عملیات ۱", room: "A-12" }.
 */
export function formatCourseBadge(rawCourse: string): CourseBadgeData {
  const trimmed = String(rawCourse || '').trim();
  const roomMatch = trimmed.match(/\(\s*کلاس\s+([A-Za-z]-?\d+|[A-Za-z]\d+)\s*\)/i);
  if (roomMatch) {
    const room = roomMatch[1].toUpperCase();
    const title = trimmed
      .replace(/\s*\(\s*کلاس\s+([A-Za-z]-?\d+|[A-Za-z]\d+)\s*\)/i, '')
      .trim();
    return { title: title || trimmed, room };
  }

  const inlineRoomMatch = trimmed.match(/کلاس\s+([A-Za-z]-?\d+|[A-Za-z]\d+)/i);
  if (inlineRoomMatch) {
    const room = inlineRoomMatch[1].toUpperCase();
    const title = trimmed
      .replace(/[،,]?\s*کلاس\s+([A-Za-z]-?\d+|[A-Za-z]\d+)/i, '')
      .trim();
    return { title: title || trimmed, room };
  }

  return { title: trimmed };
}

export function countProfessorDistinctClasses(prof: Professor): number {
  if (Array.isArray(prof.classes) && prof.classes.length > 0) {
    return prof.classes.length;
  }
  return extractSummaryClassesFromSchedule(prof.schedule || {}).length;
}

/**
 * Upserts a professor into the catalog: if an existing professor has the same ID
 * OR the same normalized Persian name, updates it in-place (preventing duplicates).
 */
export function upsertProfessorByNameOrId(
  existingList: Professor[],
  incoming: Professor
): { list: Professor[]; action: 'updated' | 'added'; professor: Professor } {
  const safeList = Array.isArray(existingList) ? existingList : [];
  const normIncoming = normalizeProfessor(incoming);
  const normIncomingName = normalizePersianText(normIncoming.name);

  const matchIndex = safeList.findIndex(
    (p) =>
      p.id === normIncoming.id ||
      (normIncomingName && normalizePersianText(p.name) === normIncomingName)
  );

  if (matchIndex >= 0) {
    const existing = safeList[matchIndex];
    const merged: Professor = {
      ...normIncoming,
      id: existing.id, // keep stable ID for deep links
    };
    const nextList = [...safeList];
    nextList[matchIndex] = merged;
    return { list: nextList, action: 'updated', professor: merged };
  }

  return {
    list: [normIncoming, ...safeList],
    action: 'added',
    professor: normIncoming,
  };
}

/**
 * Extracts a professor ID from URL search params (?prof=ID or ?startapp=prof_ID)
 * or Telegram WebApp start_param (prof_ID).
 */
export function extractDeepLinkProfessorId(
  search: string = '',
  telegramStartParam: string = ''
): string | null {
  try {
    const params = new URLSearchParams(search || '');
    const directProf = (params.get('prof') || '').trim();
    if (directProf) return directProf;

    const candidates = [
      (params.get('startapp') || '').trim(),
      (params.get('tgWebAppStartParam') || '').trim(),
      (telegramStartParam || '').trim(),
    ].filter(Boolean);

    for (const c of candidates) {
      if (c.toLowerCase().startsWith('prof_')) {
        const id = c.slice(5).trim();
        if (id) return id;
      }
    }
  } catch {
    // Ignore malformed query strings
  }
  return null;
}

/**
 * Compresses an uploaded schedule screenshot via HTML5 Canvas so the longest edge is <= maxDimension (default 1200px)
 * and outputs a lightweight JPEG Base64 Data URL for fast AI parsing on Cloudflare Worker.
 */
export function compressImageFileToBase64(
  file: File,
  maxDimension: number = 1150,
  quality: number = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خطا در خواندن فایل تصویر'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('تصویر نامعتبر است'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl); // fallback to original if decode fails
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > maxDimension || height > maxDimension) {
            const ratio = Math.min(maxDimension / width, maxDimension / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
