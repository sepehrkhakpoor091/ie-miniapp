/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pure Curriculum Roadmap Graph, Professor Course Matching,
 * Smart Term Planner Time-Conflict Detection & Miniature Weekly Schedule Engine.
 */

import {
  ALL_OFFICIAL_COURSES_1399,
  OfficialCourse,
} from '../data/curriculumData';
import { DEFAULT_PROFESSORS_13 } from '../data/professorsData';
import {
  Professor,
  ProfessorDayKey,
  ProfessorTimeSlotKey,
} from '../types';
import {
  getCourseById,
  getCoursePostrequisites,
  normalizePassedCourseIds,
} from './curriculumEngine';
import {
  parseScheduleCellSegments,
  PROFESSOR_DAYS,
  PROFESSOR_TIME_SLOTS,
} from './professors';

export interface CourseGraphEdge {
  from: string;
  to: string;
  kind: 'prereq' | 'prereq-chain' | 'coreq' | 'postreq';
}

export interface CourseRelationGraph {
  selectedId: string;
  directPrereqIds: string[];
  ancestorPrereqIds: string[];
  coreqIds: string[];
  postreqIds: string[];
  relatedIds: Set<string>;
  edges: CourseGraphEdge[];
}

/**
 * Computes full prerequisite ancestor chain, bidirectional corequisites,
 * and direct postrequisites (courses unlocked by this course) for SVG roadmap arrows.
 */
export function getCourseRelationGraph(selectedId: string): CourseRelationGraph | null {
  const target = getCourseById(selectedId);
  if (!target) return null;

  const edges: CourseGraphEdge[] = [];
  const edgeSeen = new Set<string>();
  const addEdge = (edge: CourseGraphEdge) => {
    const key = `${edge.from}->${edge.to}:${edge.kind}`;
    if (!edgeSeen.has(key)) {
      edgeSeen.add(key);
      edges.push(edge);
    }
  };

  const directPrereqIds = target.prereqs.filter((id) => Boolean(getCourseById(id)));
  const ancestorPrereqSet = new Set<string>();
  const coreqSet = new Set<string>(target.coreqs.filter((id) => Boolean(getCourseById(id))));

  // BFS upstream through prerequisites for full prerequisite chain
  const queue: { id: string; depth: number }[] = [];
  for (const pId of directPrereqIds) {
    ancestorPrereqSet.add(pId);
    addEdge({ from: pId, to: selectedId, kind: 'prereq' });
    queue.push({ id: pId, depth: 1 });
  }

  const visitedUp = new Set<string>(directPrereqIds);
  while (queue.length > 0) {
    const current = queue.shift()!;
    const course = getCourseById(current.id);
    if (!course) continue;
    for (const parentId of course.prereqs) {
      if (!getCourseById(parentId)) continue;
      ancestorPrereqSet.add(parentId);
      addEdge({ from: parentId, to: current.id, kind: 'prereq-chain' });
      if (!visitedUp.has(parentId)) {
        visitedUp.add(parentId);
        queue.push({ id: parentId, depth: current.depth + 1 });
      }
    }
  }

  // Corequisites (target's own coreqs)
  for (const cId of coreqSet) {
    addEdge({ from: cId, to: selectedId, kind: 'coreq' });
  }

  // Direct postrequisites (courses that list selectedId as prereq or coreq)
  const { directPrereqUnlocks, coreqDependents } = getCoursePostrequisites(selectedId);
  const postreqIds: string[] = [];

  for (const dep of directPrereqUnlocks) {
    postreqIds.push(dep.id);
    addEdge({ from: selectedId, to: dep.id, kind: 'postreq' });
  }
  for (const dep of coreqDependents) {
    if (!coreqSet.has(dep.id)) {
      coreqSet.add(dep.id);
      addEdge({ from: selectedId, to: dep.id, kind: 'coreq' });
    }
  }

  const relatedIds = new Set<string>([
    selectedId,
    ...ancestorPrereqSet,
    ...coreqSet,
    ...postreqIds,
  ]);

  return {
    selectedId,
    directPrereqIds,
    ancestorPrereqIds: Array.from(ancestorPrereqSet),
    coreqIds: Array.from(coreqSet),
    postreqIds,
    relatedIds,
    edges,
  };
}

// ============================================================================
// SMART PERSIAN COURSE-TO-PROFESSOR MATCHER
// ============================================================================

/**
 * Aggressively normalizes Persian course titles for exact semantic comparison:
 * - Unifies Arabic/Persian letters (ي→ی, ك→ک, آ→ا, ۀ/ة→ه, أ/إ→ا)
 * - Converts Persian & Arabic digits to ASCII (۱→1, ۲→2)
 * - Removes ZWNJ, spaces, punctuation, unit numbers "(3.00)", group tags, room tags
 */
export function normalizeCourseMatchKey(raw: string): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[آأإ]/g, 'ا')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\*\s*شروع\s*(فرد|زوج)/g, '')
    .replace(/شروع\s*(فرد|زوج)/g, '')
    .replace(/\(\s*\d+(\.\d+)?\s*\)/g, '')
    .replace(/[،,]\s*گروه\s*\d+/g, '')
    .replace(/[،,]?\s*کلاس\s+[A-Za-z]-?\d+(\s+دانشکده\s+مهندسی)?/gi, '')
    .replace(/[\u200c\u200d\u0640\s\-_،,.:()\[\]«»/]+/g, '')
    .trim()
    .toLowerCase();
}

export interface CourseClassSession {
  day: ProfessorDayKey;
  slotKey: ProfessorTimeSlotKey;
  slotLabelFa: string;
  roomCode?: string;
  parity?: 'odd' | 'even';
  parityLabel?: string;
  groupNumber?: number;
}

export interface ProfessorCourseOffering {
  courseId: string;
  professorId: string;
  professorName: string;
  semester: string;
  /** Primary sessions (for multi-group courses, uses group 1 sessions to avoid false intra-course conflicts) */
  sessions: CourseClassSession[];
  /** All raw sessions across every group */
  allGroupSessions: CourseClassSession[];
  groupCount: number;
  summaryText: string;
  rooms: string[];
}

const SLOT_SHORT_FA: Record<ProfessorTimeSlotKey, string> = {
  '8-10': '۸-۱۰',
  '10-12': '۱۰-۱۲',
  '12-14': '۱۲-۱۴',
  '14-16': '۱۴-۱۶',
  '16-18': '۱۶-۱۸',
  '18-20': '۱۸-۲۰',
};

function extractGroupNumber(text: string): number | undefined {
  const norm = String(text || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const match = norm.match(/گروه\s*(\d+)/);
  return match ? Number(match[1]) : undefined;
}

function formatSessionsSummary(sessions: CourseClassSession[], rooms: string[]): string {
  const parts = sessions.map((s) => {
    const parity = s.parityLabel ? ` (${s.parityLabel})` : '';
    return `${s.day} ${s.slotLabelFa}${parity}`;
  });
  const roomPart = rooms.length > 0 ? ` · کلاس ${rooms.join(' / ')}` : '';
  return `${parts.join('، ')}${roomPart}`;
}

/**
 * Concise alias map for common Golestan spelling variations of official IE 1399 course titles.
 * Keys are official course IDs; values are known alternate titles used in Golestan schedules.
 */
const COURSE_TITLE_ALIASES: Record<string, string[]> = {
  or1: ['پژوهش در عملیات ۱', 'پژوهش عملیاتی ۱', 'تحقیق در عملیات'],
  or2: ['پژوهش در عملیات ۲', 'پژوهش عملیاتی ۲'],
  or_basics: ['مبانی تحقیق در عملیات', 'مبانی پژوهش در عملیات'],
  prod_plan: ['برنامه ریزی و کنترل تولید', 'برنامه‌ریزی تولید و عملیات'],
  inv_ctrl1: ['کنترل موجودی', 'برنامه ریزی و کنترل موجودی ۱', 'برنامه‌ریزی و کنترل موجودی'],
  proj_ctrl: ['برنامه ریزی و کنترل پروژه', 'مدیریت و کنترل پروژه'],
  quality_ctrl: ['کنترل کیفیت آماری', 'کنترل کیفیت'],
  eng_econ: ['اقتصاد مهندسی و ارزیابی طرحها'],
  simulation: ['شبیه سازی کامپیوتری', 'شبیه سازی سیستمها'],
  facility_plan: ['طراحی و استقرار تسهیلات', 'جانمایی و طراحی تسهیلات'],
  plant_design: ['طرح ریزی واحدهای صنعتی'],
  comp_prog: ['مبانی کامپیوتر و برنامه نویسی', 'برنامه نویسی کامپیوتر'],
  eng_prob: ['آمار و احتمال مهندسی', 'احتمال و آمار مهندسی'],
  eng_stat: ['آمار مهندسی و کاربرد آن'],
  prod_proc1: ['روشهای تولید ۱', 'فرآیندهای ساخت و تولید ۱'],
  prod_proc2: ['روشهای تولید ۲', 'فرآیندهای ساخت و تولید ۲'],
  elec_basics: ['مبانی برق و کارگاه', 'مبانی مهندسی برق'],
  work_study: ['مطالعه کار و زمان سنجی', 'ارزیابی کار و زمان'],
};

/**
 * Matches a single OfficialCourse against all professors' current-semester schedules.
 * Uses exact normalized course keys (plus known Golestan spelling aliases) so e.g.
 * "برنامه‌ریزی تولید" does NOT falsely match graduate course "برنامه ریزی تولید پیشرفته".
 */
export function matchCourseOfferingsInProfessors(
  course: OfficialCourse,
  professors: Professor[] = DEFAULT_PROFESSORS_13
): ProfessorCourseOffering[] {
  const targetKey = normalizeCourseMatchKey(course.title);
  if (!targetKey) return [];
  const targetKeys = new Set<string>([targetKey]);
  const aliases = COURSE_TITLE_ALIASES[course.id];
  if (aliases) {
    for (const alias of aliases) {
      const normalizedAlias = normalizeCourseMatchKey(alias);
      if (normalizedAlias) targetKeys.add(normalizedAlias);
    }
  }

  const offerings: ProfessorCourseOffering[] = [];
  const safeProfs = Array.isArray(professors) && professors.length > 0
    ? professors
    : DEFAULT_PROFESSORS_13;

  for (const prof of safeProfs) {
    const schedule = prof.schedule || {};
    const matchedSessions: CourseClassSession[] = [];

    for (const day of PROFESSOR_DAYS) {
      const dayObj = schedule[day];
      if (!dayObj) continue;

      for (const slot of PROFESSOR_TIME_SLOTS) {
        const cell = dayObj[slot.key];
        if (!cell || cell.type !== 'class' || !cell.text.trim()) continue;

        const segments = parseScheduleCellSegments(cell.text, 'class');
        let inheritedTitleKey = '';

        for (const seg of segments) {
          const segCleanNorm = seg.cleanText
            .replace(/ي/g, 'ی')
            .replace(/ك/g, 'ک')
            .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
            .trim();

          const isGroupContinuation = /^گروه\s*\d+/.test(segCleanNorm);
          const segKey = isGroupContinuation
            ? inheritedTitleKey
            : normalizeCourseMatchKey(seg.cleanText);

          if (!isGroupContinuation && segKey) {
            inheritedTitleKey = segKey;
          }

          if (segKey && targetKeys.has(segKey)) {
            matchedSessions.push({
              day,
              slotKey: slot.key,
              slotLabelFa: SLOT_SHORT_FA[slot.key],
              roomCode: seg.roomCode,
              parity: seg.parity,
              parityLabel: seg.parityLabel,
              groupNumber: extractGroupNumber(seg.cleanText),
            });
          }
        }
      }
    }

    if (matchedSessions.length === 0) continue;

    const distinctGroups = Array.from(
      new Set(
        matchedSessions
          .map((s) => s.groupNumber)
          .filter((g): g is number => typeof g === 'number')
      )
    ).sort((a, b) => a - b);

    // If professor teaches multiple groups of the exact same course (e.g. group 1, 2, 3),
    // choose the lowest group number for planner schedule & conflict calculation
    const primarySessions =
      distinctGroups.length > 1
        ? matchedSessions.filter((s) => s.groupNumber === distinctGroups[0])
        : matchedSessions;

    const rooms = Array.from(
      new Set(
        primarySessions
          .map((s) => s.roomCode)
          .filter((r): r is string => Boolean(r))
      )
    );

    offerings.push({
      courseId: course.id,
      professorId: prof.id,
      professorName: prof.name,
      semester: prof.semester || 'نیمسال جاری',
      sessions: primarySessions,
      allGroupSessions: matchedSessions,
      groupCount: Math.max(1, distinctGroups.length),
      summaryText: formatSessionsSummary(primarySessions, rooms),
      rooms,
    });
  }

  return offerings;
}

/**
 * Builds a lookup map from courseId -> ProfessorCourseOffering[] for all official courses.
 */
export function buildCourseOfferingsMap(
  professors: Professor[] = DEFAULT_PROFESSORS_13
): Map<string, ProfessorCourseOffering[]> {
  const map = new Map<string, ProfessorCourseOffering[]>();
  for (const course of ALL_OFFICIAL_COURSES_1399) {
    const matched = matchCourseOfferingsInProfessors(course, professors);
    if (matched.length > 0) {
      map.set(course.id, matched);
    }
  }
  return map;
}

// ============================================================================
// SMART TERM PLANNER: TIME CONFLICT DETECTION & MINI WEEKLY TIMETABLE
// ============================================================================

export interface CourseConflictItem {
  otherCourseId: string;
  otherCourseTitle: string;
  day: ProfessorDayKey;
  slotKey: ProfessorTimeSlotKey;
  slotLabelFa: string;
}

export interface PlannerTimetableBlock {
  courseId: string;
  courseTitle: string;
  units: number;
  professorId: string;
  professorName: string;
  roomCode?: string;
  parity?: 'odd' | 'even';
  parityLabel?: string;
  hasConflict: boolean;
}

export interface PlannerScheduleAnalysis {
  conflictsByCourseId: Record<string, CourseConflictItem[]>;
  totalConflictPairs: number;
  /** day -> slotKey -> blocks */
  weeklyGrid: Partial<Record<ProfessorDayKey, Partial<Record<ProfessorTimeSlotKey, PlannerTimetableBlock[]>>>>;
  visibleDays: ProfessorDayKey[];
  visibleSlots: typeof PROFESSOR_TIME_SLOTS;
  unscheduledBasketCourses: OfficialCourse[];
}

export function doSessionsConflict(a: CourseClassSession, b: CourseClassSession): boolean {
  if (a.day !== b.day || a.slotKey !== b.slotKey) return false;
  // Opposite odd/even parity sessions in the same 2-hour slot do NOT collide!
  if (
    (a.parity === 'odd' && b.parity === 'even') ||
    (a.parity === 'even' && b.parity === 'odd')
  ) {
    return false;
  }
  return true;
}

export function analyzePlannerSchedule(
  basketCourseIds: string[],
  offeringsMap: Map<string, ProfessorCourseOffering[]>
): PlannerScheduleAnalysis {
  const cleanIds = normalizePassedCourseIds(basketCourseIds);
  const conflictsByCourseId: Record<string, CourseConflictItem[]> = {};
  const weeklyGrid: Partial<
    Record<ProfessorDayKey, Partial<Record<ProfessorTimeSlotKey, PlannerTimetableBlock[]>>>
  > = {};
  const unscheduledBasketCourses: OfficialCourse[] = [];

  const scheduledItems: {
    course: OfficialCourse;
    offering: ProfessorCourseOffering;
  }[] = [];

  for (const id of cleanIds) {
    const course = getCourseById(id);
    if (!course) continue;
    const offerings = offeringsMap.get(id);
    if (!offerings || offerings.length === 0) {
      unscheduledBasketCourses.push(course);
      continue;
    }
    scheduledItems.push({ course, offering: offerings[0] });
  }

  // Pairwise conflict detection
  let totalConflictPairs = 0;
  const conflictingCellKeys = new Set<string>();

  for (let i = 0; i < scheduledItems.length; i++) {
    for (let j = i + 1; j < scheduledItems.length; j++) {
      const itemA = scheduledItems[i];
      const itemB = scheduledItems[j];
      let pairHasConflict = false;

      for (const sA of itemA.offering.sessions) {
        for (const sB of itemB.offering.sessions) {
          if (doSessionsConflict(sA, sB)) {
            pairHasConflict = true;
            conflictingCellKeys.add(`${sA.day}|${sA.slotKey}`);

            const listA = conflictsByCourseId[itemA.course.id] || [];
            if (
              !listA.some(
                (c) =>
                  c.otherCourseId === itemB.course.id &&
                  c.day === sA.day &&
                  c.slotKey === sA.slotKey
              )
            ) {
              listA.push({
                otherCourseId: itemB.course.id,
                otherCourseTitle: itemB.course.title,
                day: sA.day,
                slotKey: sA.slotKey,
                slotLabelFa: sA.slotLabelFa,
              });
              conflictsByCourseId[itemA.course.id] = listA;
            }

            const listB = conflictsByCourseId[itemB.course.id] || [];
            if (
              !listB.some(
                (c) =>
                  c.otherCourseId === itemA.course.id &&
                  c.day === sA.day &&
                  c.slotKey === sA.slotKey
              )
            ) {
              listB.push({
                otherCourseId: itemA.course.id,
                otherCourseTitle: itemA.course.title,
                day: sA.day,
                slotKey: sA.slotKey,
                slotLabelFa: sA.slotLabelFa,
              });
              conflictsByCourseId[itemB.course.id] = listB;
            }
          }
        }
      }

      if (pairHasConflict) {
        totalConflictPairs += 1;
      }
    }
  }

  // Populate miniature weekly grid
  let hasThursday = false;
  let hasEvening1820 = false;

  for (const { course, offering } of scheduledItems) {
    for (const s of offering.sessions) {
      if (s.day === 'پنجشنبه') hasThursday = true;
      if (s.slotKey === '18-20') hasEvening1820 = true;

      if (!weeklyGrid[s.day]) weeklyGrid[s.day] = {};
      if (!weeklyGrid[s.day]![s.slotKey]) weeklyGrid[s.day]![s.slotKey] = [];

      weeklyGrid[s.day]![s.slotKey]!.push({
        courseId: course.id,
        courseTitle: course.title,
        units: course.units,
        professorId: offering.professorId,
        professorName: offering.professorName,
        roomCode: s.roomCode,
        parity: s.parity,
        parityLabel: s.parityLabel,
        hasConflict: conflictingCellKeys.has(`${s.day}|${s.slotKey}`),
      });
    }
  }

  const visibleDays: ProfessorDayKey[] = hasThursday
    ? [...PROFESSOR_DAYS]
    : PROFESSOR_DAYS.filter((d) => d !== 'پنجشنبه');

  const visibleSlots = hasEvening1820
    ? [...PROFESSOR_TIME_SLOTS]
    : PROFESSOR_TIME_SLOTS.filter((s) => s.key !== '18-20');

  return {
    conflictsByCourseId,
    totalConflictPairs,
    weeklyGrid,
    visibleDays,
    visibleSlots,
    unscheduledBasketCourses,
  };
}

export interface UnitLoadAssessment {
  level: 'empty' | 'under' | 'optimal' | 'overload';
  label: string;
  progressPercent: number;
}

export function evaluatePlannerUnitLoad(units: number): UnitLoadAssessment {
  if (units <= 0) {
    return {
      level: 'empty',
      label: 'هنوز درسی برای ترم بعد انتخاب نشده',
      progressPercent: 0,
    };
  }
  if (units < 12) {
    return {
      level: 'under',
      label: 'زیر کف مجاز (حداقل ۱۲ واحد)',
      progressPercent: Math.min(100, Math.round((units / 20) * 100)),
    };
  }
  if (units <= 20) {
    return {
      level: 'optimal',
      label: 'بازه استاندارد انتخاب واحد (۱۲ تا ۲۰ واحد)',
      progressPercent: Math.min(100, Math.round((units / 20) * 100)),
    };
  }
  return {
    level: 'overload',
    label: 'بالای ۲۰ واحد (نیازمند معدل بالای ۱۷)',
    progressPercent: 100,
  };
}

/**
 * Returns all course IDs belonging to a specific term (1..8) for one-click "Pass entire term".
 */
export function getTermCourseIds(term: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8): string[] {
  return ALL_OFFICIAL_COURSES_1399.filter((c) => c.term === term).map((c) => c.id);
}

export function toggleEntireTermPassed(
  currentPassedIds: string[],
  term: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
): { nextPassedIds: string[]; action: 'passed_all' | 'unpassed_all' } {
  const termIds = getTermCourseIds(term);
  const currentSet = new Set(normalizePassedCourseIds(currentPassedIds));
  const allAlreadyPassed = termIds.length > 0 && termIds.every((id) => currentSet.has(id));

  if (allAlreadyPassed) {
    for (const id of termIds) currentSet.delete(id);
    return { nextPassedIds: Array.from(currentSet), action: 'unpassed_all' };
  }

  for (const id of termIds) currentSet.add(id);
  return { nextPassedIds: Array.from(currentSet), action: 'passed_all' };
}
