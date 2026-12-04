import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_OFFICIAL_COURSES_1399,
  CATEGORY_UNIT_TARGETS,
  CURRICULUM_TOTAL_UNITS,
  ELECTIVE_COURSES_1399,
  TERM_COURSES_1399,
} from '../data/curriculumData';
import {
  calculateBasketUnits,
  calculateCurriculumStats,
  evaluateCourseStatus,
  getCourseById,
  getCoursePostrequisites,
  getElectivesCatalog,
  getPrioritizedAvailableCourses,
  searchOfficialCourses,
} from './curriculumEngine';

test('Official 1399 curriculum dataset sums to exact 142 units (17 basic + 22 general + 84 specialized incl. internship + 19 elective)', () => {
  assert.equal(CURRICULUM_TOTAL_UNITS, 142);
  assert.equal(ELECTIVE_COURSES_1399.length, 16);
  assert.equal(getElectivesCatalog().length, 17); // life_skills + 16 electives

  // Verify every prereq & coreq ID references a valid course
  for (const course of ALL_OFFICIAL_COURSES_1399) {
    for (const pId of course.prereqs) {
      assert.ok(getCourseById(pId), `Missing prereq ${pId} for ${course.id}`);
    }
    for (const cId of course.coreqs) {
      assert.ok(getCourseById(cId), `Missing coreq ${cId} for ${course.id}`);
    }
  }

  // Verify exact category unit sums on mandatory + internship + life_skills
  const termIds = TERM_COURSES_1399.map((c) => c.id);
  const termStats = calculateCurriculumStats(termIds);
  assert.equal(termStats.basicPassed, CATEGORY_UNIT_TARGETS.basic); // 17
  assert.equal(termStats.generalPassed, CATEGORY_UNIT_TARGETS.general); // 22
  assert.equal(termStats.specializedPassed, CATEGORY_UNIT_TARGETS.specialized); // 84 (incl. 2 internship)
  assert.equal(termStats.electivePassed, 2); // life_skills only

  // Adding 17 units of electives reaches exact 142 / 142 (100%)
  const sample17ElectiveIds = [
    'el_entrepreneur', // 2
    'el_hrm', // 2
    'el_mat_flow', // 2
    'el_tqm', // 2
    'el_ergonomics', // 3
    'el_maintenance', // 3
    'el_safety', // 3
  ]; // 2+2+2+2+3+3+3 = 17 units
  const fullStats = calculateCurriculumStats([...termIds, ...sample17ElectiveIds]);
  assert.equal(fullStats.electivePassed, 19);
  assert.equal(fullStats.totalPassed, 142);
  assert.equal(fullStats.percent, 100);
});

test('evaluateCourseStatus accurately identifies passed, available, needs_coreq, and locked states', () => {
  const emptySet = new Set<string>();

  // math1 has no prereqs or coreqs -> available
  assert.equal(evaluateCourseStatus(getCourseById('math1')!, emptySet).status, 'available');

  // phys1 has coreq math1 -> needs_coreq when math1 is not passed or in basket
  const physEval = evaluateCourseStatus(getCourseById('phys1')!, emptySet);
  assert.equal(physEval.status, 'needs_coreq');
  assert.deepEqual(physEval.missingCoreqIds, ['math1']);
  assert.equal(physEval.isEligibleForSelection, true);

  // phys1 becomes available if math1 is in the semester basket or passed
  assert.equal(
    evaluateCourseStatus(getCourseById('phys1')!, emptySet, new Set(['math1'])).status,
    'available'
  );

  // math2 requires math1 -> locked initially, available after math1 passed
  const math2Locked = evaluateCourseStatus(getCourseById('math2')!, emptySet);
  assert.equal(math2Locked.status, 'locked');
  assert.deepEqual(math2Locked.missingPrereqIds, ['math1']);

  const math2Unlocked = evaluateCourseStatus(getCourseById('math2')!, new Set(['math1']));
  assert.equal(math2Unlocked.status, 'available');
});

test('getCoursePostrequisites computes downstream unlock graph accurately for bottleneck courses', () => {
  const or1Post = getCoursePostrequisites('or1');
  const or1Ids = or1Post.allPostreqs.map((c) => c.id);
  assert.ok(or1Ids.includes('proj_ctrl'));
  assert.ok(or1Ids.includes('inv_ctrl1'));
  assert.ok(or1Ids.includes('decision_th'));
  assert.ok(or1Ids.includes('facility_plan'));
  assert.ok(or1Ids.includes('or2'));
  assert.ok(or1Ids.includes('el_transport'));
  assert.equal(or1Ids.length, 6);

  const mis1Post = getCoursePostrequisites('mis1');
  assert.ok(mis1Post.coreqDependents.some((c) => c.id === 'el_mis2'));
});

test('getPrioritizedAvailableCourses sorts lower term first, then higher bottleneck unlock count', () => {
  const availableInitial = getPrioritizedAvailableCourses([]);
  // First course in Term 1 should be math1 (unlocks math2, comp_prog, eng_design1, phys1)
  assert.equal(availableInitial[0].course.id, 'math1');
  assert.equal(availableInitial[0].evalResult.isBottleneck, true);

  // Basket units sum accurately
  assert.equal(calculateBasketUnits(['math1', 'phys1', 'econ1', 'tech_draw1']), 10);
});

test('searchOfficialCourses supports Persian normalization and searches across all 58 courses', () => {
  const orMatches = searchOfficialCourses('تحقیق در عملیات');
  const ids = orMatches.map((c) => c.id);
  assert.ok(ids.includes('or_basics'));
  assert.ok(ids.includes('or1'));
  assert.ok(ids.includes('or2'));

  // Arabic kaf/yeh normalization
  const arabicMatches = searchOfficialCourses('شبيه سازي');
  assert.ok(arabicMatches.some((c) => c.id === 'simulation'));
});
