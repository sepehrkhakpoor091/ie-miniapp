import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFESSORS_13 } from '../data/professorsData';
import { getCourseById } from './curriculumEngine';
import {
  analyzePlannerSchedule,
  buildCourseOfferingsMap,
  evaluatePlannerUnitLoad,
  getCourseRelationGraph,
  matchCourseOfferingsInProfessors,
  normalizeCourseMatchKey,
  toggleEntireTermPassed,
} from './curriculumPlanner';

test('getCourseRelationGraph computes upstream prereq chain, coreqs, and downstream postreqs', () => {
  const graph = getCourseRelationGraph('or1');
  assert.ok(graph, 'or1 graph should exist');
  assert.deepEqual(graph.directPrereqIds, ['or_basics']);
  assert.ok(graph.coreqIds.includes('comp_prog'), 'comp_prog should be coreq of or1');
  assert.ok(graph.postreqIds.includes('or2'), 'or2 should be postreq of or1');
  assert.ok(graph.postreqIds.includes('inv_ctrl1'), 'inv_ctrl1 should be postreq of or1');
  assert.ok(graph.postreqIds.includes('proj_ctrl'), 'proj_ctrl should be postreq of or1');
  assert.ok(graph.edges.some((e) => e.from === 'or_basics' && e.to === 'or1' && e.kind === 'prereq'));
  assert.ok(graph.edges.some((e) => e.from === 'comp_prog' && e.to === 'or1' && e.kind === 'coreq'));
  assert.ok(graph.edges.some((e) => e.from === 'or1' && e.to === 'or2' && e.kind === 'postreq'));

  // Transitive ancestor check on plant_design (term 8) -> should trace back through facility_plan -> or1 -> or_basics
  const deepGraph = getCourseRelationGraph('plant_design');
  assert.ok(deepGraph);
  assert.ok(deepGraph.ancestorPrereqIds.includes('facility_plan'));
  assert.ok(deepGraph.ancestorPrereqIds.includes('or1'));
  assert.ok(deepGraph.ancestorPrereqIds.includes('or_basics'));
  assert.ok(deepGraph.edges.some((e) => e.kind === 'prereq-chain'));
});

test('matchCourseOfferingsInProfessors matches Persian courses ignoring ZWNJ/digits and avoids false graduate matches', () => {
  assert.equal(
    normalizeCourseMatchKey('فرآیندهای تولید ۲'),
    normalizeCourseMatchKey('فرایندهای تولید 2 (3.00)، گروه 1، کلاس A-15')
  );

  // Exact match: برنامه‌ریزی تولید -> دکتر محمد رنجبر (NOT دکتر پیرایش's برنامه‌ریزی تولید پیشرفته)
  const prodPlan = getCourseById('prod_plan')!;
  const prodPlanMatches = matchCourseOfferingsInProfessors(prodPlan, DEFAULT_PROFESSORS_13);
  assert.equal(prodPlanMatches.length, 1);
  assert.equal(prodPlanMatches[0].professorId, 'prof-ranjbar');
  assert.ok(prodPlanMatches[0].rooms.includes('A-15'));

  // Exact match: تحقیق در عملیات ۱ -> دکتر مجید سالاری
  const or1 = getCourseById('or1')!;
  const or1Matches = matchCourseOfferingsInProfessors(or1, DEFAULT_PROFESSORS_13);
  assert.equal(or1Matches.length, 1);
  assert.equal(or1Matches[0].professorId, 'prof-salari');

  // Exact match with آ→ا normalization: فرآیندهای تولید ۲ -> دکتر سیدمحمود حسینی
  const prodProc2 = getCourseById('prod_proc2')!;
  const prodProc2Matches = matchCourseOfferingsInProfessors(prodProc2, DEFAULT_PROFESSORS_13);
  assert.equal(prodProc2Matches.length, 1);
  assert.equal(prodProc2Matches[0].professorId, 'prof-hosseini');

  // Multi-group course: مبانی مهندسی برق و کارگاه -> دکتر پیوندی (uses primary group 1 sessions)
  const elec = getCourseById('elec_basics')!;
  const elecMatches = matchCourseOfferingsInProfessors(elec, DEFAULT_PROFESSORS_13);
  assert.equal(elecMatches.length, 1);
  assert.equal(elecMatches[0].professorId, 'prof-peyvandi');
  assert.equal(elecMatches[0].groupCount, 3);
  assert.equal(elecMatches[0].sessions.length, 2); // Group 1: شنبه 12-14 (شروع فرد) + دوشنبه 14-16
});

test('analyzePlannerSchedule detects real time conflicts and respects opposite odd/even parity', () => {
  const offeringsMap = buildCourseOfferingsMap(DEFAULT_PROFESSORS_13);

  // Real conflict: or1 (دکتر سالاری: شنبه ۸-۱۰) vs prod_plan (دکتر رنجبر: شنبه ۸-۱۰)
  const conflictAnalysis = analyzePlannerSchedule(['or1', 'prod_plan'], offeringsMap);
  assert.equal(conflictAnalysis.totalConflictPairs, 1);
  assert.ok(conflictAnalysis.conflictsByCourseId['or1']?.length === 1);
  assert.equal(conflictAnalysis.conflictsByCourseId['or1'][0].otherCourseId, 'prod_plan');
  assert.equal(conflictAnalysis.conflictsByCourseId['or1'][0].day, 'شنبه');
  assert.equal(conflictAnalysis.conflictsByCourseId['or1'][0].slotKey, '8-10');
  assert.equal(conflictAnalysis.weeklyGrid['شنبه']?.['8-10']?.length, 2);
  assert.equal(conflictAnalysis.weeklyGrid['شنبه']?.['8-10']?.[0].hasConflict, true);

  // Opposite parity NON-conflict: prod_plan (چهارشنبه ۸-۱۰ شروع فرد) vs simulation (چهارشنبه ۸-۱۰ شروع زوج)
  // Both also have different main days (شنبه ۸-۱۰ vs دوشنبه ۱۰-۱۲) -> ZERO conflicts!
  const nonConflictAnalysis = analyzePlannerSchedule(['prod_plan', 'simulation'], offeringsMap);
  assert.equal(nonConflictAnalysis.totalConflictPairs, 0);
  assert.equal(Object.keys(nonConflictAnalysis.conflictsByCourseId).length, 0);
  assert.equal(nonConflictAnalysis.weeklyGrid['چهارشنبه']?.['8-10']?.length, 2);
  assert.equal(nonConflictAnalysis.weeklyGrid['چهارشنبه']?.['8-10']?.[0].hasConflict, false);
});

test('evaluatePlannerUnitLoad and toggleEntireTermPassed work accurately', () => {
  assert.equal(evaluatePlannerUnitLoad(0).level, 'empty');
  assert.equal(evaluatePlannerUnitLoad(9).level, 'under');
  assert.equal(evaluatePlannerUnitLoad(17).level, 'optimal');
  assert.equal(evaluatePlannerUnitLoad(22).level, 'overload');

  const passedTerm1 = toggleEntireTermPassed([], 1);
  assert.equal(passedTerm1.action, 'passed_all');
  assert.equal(passedTerm1.nextPassedIds.length, 8);

  const unpassedTerm1 = toggleEntireTermPassed(passedTerm1.nextPassedIds, 1);
  assert.equal(unpassedTerm1.action, 'unpassed_all');
  assert.equal(unpassedTerm1.nextPassedIds.length, 0);
});

test('matchCourseOfferingsInProfessors matches known Golestan spelling aliases', () => {
  const customProf = {
    ...DEFAULT_PROFESSORS_13[0],
    id: 'prof-golestan-alias',
    name: 'دکتر تست گلستان',
    schedule: {
      شنبه: {
        '10-12': {
          type: 'class' as const,
          text: 'پژوهش در عملیات 1 (3.00)، گروه 1، کلاس B-04',
        },
      },
    },
  };
  const or1 = getCourseById('or1')!;
  const matches = matchCourseOfferingsInProfessors(or1, [customProf]);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].professorId, 'prof-golestan-alias');
  assert.ok(matches[0].rooms.includes('B-04'));
});
