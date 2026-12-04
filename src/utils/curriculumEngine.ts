/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pure Curriculum & Course Selection Assistant Logic Engine (FUM IE 1399 — 142 Units)
 * Computes unit breakdowns, prerequisite/corequisite unlock states, bottleneck postrequisites,
 * priority-sorted course selection recommendations, and Persian-normalized course search.
 */

import {
  ALL_OFFICIAL_COURSES_1399,
  CATEGORY_LABELS_FA,
  CATEGORY_UNIT_TARGETS,
  CURRICULUM_TOTAL_UNITS,
  CurriculumTermSlot,
  ELECTIVE_COURSES_1399,
  OfficialCourse,
  TERM_COURSES_1399,
} from '../data/curriculumData';

export const CHART_PROGRESS_STORAGE_KEY = 'ie_chart_progress_1399_v1';
export const CHART_BASKET_STORAGE_KEY = 'ie_chart_basket_1399_v1';

const COURSE_MAP: Map<string, OfficialCourse> = new Map(
  ALL_OFFICIAL_COURSES_1399.map((course) => [course.id, course])
);

export function getCourseById(courseId: string): OfficialCourse | undefined {
  return COURSE_MAP.get(courseId);
}

export function normalizePassedCourseIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id) || !COURSE_MAP.has(id)) continue;
    seen.add(id);
    valid.push(id);
  }
  return valid;
}

export function loadStoredChartProgress(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CHART_PROGRESS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return normalizePassedCourseIds(parsed);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.passedCourseIds)) {
      return normalizePassedCourseIds(parsed.passedCourseIds);
    }
    return [];
  } catch {
    return [];
  }
}

export function saveStoredChartProgress(passedCourseIds: string[]): string[] {
  const clean = normalizePassedCourseIds(passedCourseIds);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CHART_PROGRESS_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage error
  }
  return clean;
}

export function loadStoredChartBasket(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CHART_BASKET_STORAGE_KEY);
    if (!raw) return [];
    return normalizePassedCourseIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveStoredChartBasket(basketIds: string[]): string[] {
  const clean = normalizePassedCourseIds(basketIds);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CHART_BASKET_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage error
  }
  return clean;
}

export function normalizeCurriculumSearchText(raw: string): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function formatTermLabelFa(term: CurriculumTermSlot): string {
  if (term === 'internship') return 'سال سوم به بعد';
  if (term === 'elective') return 'اختیاری (ترم ۷ و ۸)';
  const faDigits = '۰۱۲۳۴۵۶۷۸۹';
  return `ترم ${String(term).replace(/\d/g, (d) => faDigits[Number(d)])}`;
}

export interface CoursePostrequisitesResult {
  directPrereqUnlocks: OfficialCourse[];
  coreqDependents: OfficialCourse[];
  allPostreqs: OfficialCourse[];
}

export function getCoursePostrequisites(courseId: string): CoursePostrequisitesResult {
  const directPrereqUnlocks: OfficialCourse[] = [];
  const coreqDependents: OfficialCourse[] = [];
  const seen = new Set<string>();
  const allPostreqs: OfficialCourse[] = [];

  for (const course of ALL_OFFICIAL_COURSES_1399) {
    if (course.id === courseId) continue;
    const isPrereqDep = course.prereqs.includes(courseId);
    const isCoreqDep = course.coreqs.includes(courseId);

    if (isPrereqDep) {
      directPrereqUnlocks.push(course);
      if (!seen.has(course.id)) {
        seen.add(course.id);
        allPostreqs.push(course);
      }
    }
    if (isCoreqDep) {
      coreqDependents.push(course);
      if (!seen.has(course.id)) {
        seen.add(course.id);
        allPostreqs.push(course);
      }
    }
  }

  return { directPrereqUnlocks, coreqDependents, allPostreqs };
}

export function getTransitiveUnlockCount(courseId: string): number {
  const visited = new Set<string>();
  const queue: string[] = [courseId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const { allPostreqs } = getCoursePostrequisites(current);
    for (const dep of allPostreqs) {
      if (!visited.has(dep.id)) {
        visited.add(dep.id);
        queue.push(dep.id);
      }
    }
  }

  return visited.size;
}

export type CourseStatusKind = 'passed' | 'available' | 'needs_coreq' | 'locked';

export interface CourseStatusEvaluation {
  status: CourseStatusKind;
  isPassed: boolean;
  isEligibleForSelection: boolean;
  missingPrereqIds: string[];
  missingCoreqIds: string[];
  directUnlockCount: number;
  transitiveUnlockCount: number;
  isBottleneck: boolean;
}

export function evaluateCourseStatus(
  course: OfficialCourse,
  passedSet: Set<string>,
  basketSet?: Set<string>
): CourseStatusEvaluation {
  const isPassed = passedSet.has(course.id);
  const missingPrereqIds = course.prereqs.filter((id) => !passedSet.has(id));
  const missingCoreqIds = course.coreqs.filter(
    (id) => !passedSet.has(id) && !(basketSet && basketSet.has(id))
  );

  const { allPostreqs } = getCoursePostrequisites(course.id);
  const directUnlockCount = allPostreqs.length;
  const transitiveUnlockCount = getTransitiveUnlockCount(course.id);
  const isBottleneck = directUnlockCount >= 2 || transitiveUnlockCount >= 5;

  if (isPassed) {
    return {
      status: 'passed',
      isPassed: true,
      isEligibleForSelection: false,
      missingPrereqIds,
      missingCoreqIds,
      directUnlockCount,
      transitiveUnlockCount,
      isBottleneck,
    };
  }

  if (missingPrereqIds.length > 0) {
    return {
      status: 'locked',
      isPassed: false,
      isEligibleForSelection: false,
      missingPrereqIds,
      missingCoreqIds,
      directUnlockCount,
      transitiveUnlockCount,
      isBottleneck,
    };
  }

  if (missingCoreqIds.length > 0) {
    return {
      status: 'needs_coreq',
      isPassed: false,
      isEligibleForSelection: true,
      missingPrereqIds,
      missingCoreqIds,
      directUnlockCount,
      transitiveUnlockCount,
      isBottleneck,
    };
  }

  return {
    status: 'available',
    isPassed: false,
    isEligibleForSelection: true,
    missingPrereqIds,
    missingCoreqIds,
    directUnlockCount,
    transitiveUnlockCount,
    isBottleneck,
  };
}

export interface CurriculumProgressStats {
  totalPassed: number;
  totalRequired: number;
  percent: number;
  basicPassed: number;
  basicRequired: number;
  generalPassed: number;
  generalRequired: number;
  specializedPassed: number;
  specializedRequired: number;
  electivePassed: number;
  electiveRequired: number;
  passedCourseCount: number;
}

export function calculateCurriculumStats(passedCourseIds: string[]): CurriculumProgressStats {
  const cleanIds = normalizePassedCourseIds(passedCourseIds);
  let basicPassed = 0;
  let generalPassed = 0;
  let specializedPassed = 0;
  let electivePassed = 0;

  for (const id of cleanIds) {
    const course = COURSE_MAP.get(id);
    if (!course) continue;
    if (course.category === 'basic') {
      basicPassed += course.units;
    } else if (course.category === 'general') {
      generalPassed += course.units;
    } else if (course.category === 'specialized' || course.category === 'internship') {
      specializedPassed += course.units;
    } else if (course.category === 'elective') {
      electivePassed += course.units;
    }
  }

  const countedElectives = Math.min(CATEGORY_UNIT_TARGETS.elective, electivePassed);
  const totalPassed = Math.min(
    CURRICULUM_TOTAL_UNITS,
    basicPassed + generalPassed + specializedPassed + countedElectives
  );
  const percent = Math.min(100, Math.round((totalPassed / CURRICULUM_TOTAL_UNITS) * 100));

  return {
    totalPassed,
    totalRequired: CURRICULUM_TOTAL_UNITS,
    percent,
    basicPassed,
    basicRequired: CATEGORY_UNIT_TARGETS.basic,
    generalPassed,
    generalRequired: CATEGORY_UNIT_TARGETS.general,
    specializedPassed,
    specializedRequired: CATEGORY_UNIT_TARGETS.specialized,
    electivePassed,
    electiveRequired: CATEGORY_UNIT_TARGETS.elective,
    passedCourseCount: cleanIds.length,
  };
}

function getTermSortOrder(term: CurriculumTermSlot): number {
  if (typeof term === 'number') return term;
  if (term === 'internship') return 7.5;
  return 9;
}

export interface PrioritizedAvailableCourse {
  course: OfficialCourse;
  evalResult: CourseStatusEvaluation;
}

/**
 * Computes all unpassed courses whose prerequisites are satisfied,
 * sorted by:
 * 1) Lower suggested term first
 * 2) Higher downstream postrequisite unlock count (bottleneck courses first)
 * 3) Higher unit count
 */
export function getPrioritizedAvailableCourses(
  passedCourseIds: string[],
  basketCourseIds: string[] = []
): PrioritizedAvailableCourse[] {
  const passedSet = new Set(normalizePassedCourseIds(passedCourseIds));
  const basketSet = new Set(normalizePassedCourseIds(basketCourseIds));

  const eligible: PrioritizedAvailableCourse[] = [];

  for (const course of ALL_OFFICIAL_COURSES_1399) {
    const evalResult = evaluateCourseStatus(course, passedSet, basketSet);
    if (evalResult.isEligibleForSelection) {
      eligible.push({ course, evalResult });
    }
  }

  eligible.sort((a, b) => {
    const termDiff = getTermSortOrder(a.course.term) - getTermSortOrder(b.course.term);
    if (termDiff !== 0) return termDiff;

    const directDiff = b.evalResult.directUnlockCount - a.evalResult.directUnlockCount;
    if (directDiff !== 0) return directDiff;

    const transDiff = b.evalResult.transitiveUnlockCount - a.evalResult.transitiveUnlockCount;
    if (transDiff !== 0) return transDiff;

    return b.course.units - a.course.units;
  });

  return eligible;
}

/**
 * Returns the complete Electives tab catalog:
 * life_skills (2 units from Term 1) + all 16 official approved elective courses.
 */
export function getElectivesCatalog(): OfficialCourse[] {
  const lifeSkills = TERM_COURSES_1399.find((c) => c.id === 'life_skills');
  return lifeSkills ? [lifeSkills, ...ELECTIVE_COURSES_1399] : [...ELECTIVE_COURSES_1399];
}

export function searchOfficialCourses(rawQuery: string): OfficialCourse[] {
  const q = normalizeCurriculumSearchText(rawQuery);
  if (!q) return ALL_OFFICIAL_COURSES_1399;

  return ALL_OFFICIAL_COURSES_1399.filter((course) => {
    const haystack = normalizeCurriculumSearchText(
      [
        course.title,
        course.id,
        CATEGORY_LABELS_FA[course.category],
        formatTermLabelFa(course.term),
        course.note || '',
      ].join(' ')
    );
    return haystack.includes(q);
  });
}

export function calculateBasketUnits(basketCourseIds: string[]): number {
  const clean = normalizePassedCourseIds(basketCourseIds);
  return clean.reduce((sum, id) => sum + (COURSE_MAP.get(id)?.units || 0), 0);
}
