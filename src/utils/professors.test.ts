import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFESSORS_13 } from '../data/professorsData';
import {
  extractDeepLinkProfessorId,
  formatCourseBadge,
  getProfessorLiveStatus,
  getVisibleScheduleDimensions,
  matchesProfessorSearch,
  normalizeProfessor,
  parseScheduleCellSegments,
  shouldFallbackToDefaultProfessors,
  upsertProfessorByNameOrId,
} from './professors';

test('DEFAULT_PROFESSORS_13 contains all 13 FUM IE professors with complete schedules and Vroom links', () => {
  assert.equal(DEFAULT_PROFESSORS_13.length, 13);

  const pirayesh = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-pirayesh');
  assert.ok(pirayesh);
  assert.equal(pirayesh.name, 'دکتر محمدعلی پیرایش');
  assert.equal(pirayesh.vroomUrl, 'https://vroom.um.ac.ir/pirayesh');
  assert.equal(pirayesh.schedule['دوشنبه']?.['8-10']?.type, 'office');
  assert.equal(pirayesh.schedule['شنبه']?.['10-12']?.type, 'class');

  const peyvandi = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-peyvandi');
  assert.ok(peyvandi);
  assert.equal(peyvandi.vroomUrl, '');
  assert.equal(peyvandi.schedule['یکشنبه']?.['8-10']?.type, 'office');

  const yeganeh = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-yeganeh');
  assert.ok(yeganeh);
  assert.equal(yeganeh.vroomUrl, 'https://vroom.um.ac.ir/aliyeganeh');
  assert.equal(yeganeh.schedule['شنبه']?.['16-18']?.type, 'office');
});

test('getProfessorLiveStatus computes real Iran time status accurately including sub-slot boundaries', () => {
  const pirayesh = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-pirayesh')!;
  const ranjbar = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-ranjbar')!;
  const rezaee = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-rezaee')!;

  // Monday 08:30 Asia/Tehran (+03:30) -> 2026-11-23T05:00:00Z is Mon 08:30 Tehran
  const mon0830 = new Date('2026-11-23T05:00:00Z');
  const pirayeshMon = getProfessorLiveStatus(pirayesh, mon0830);
  assert.equal(pirayeshMon.status, 'office');
  assert.equal(pirayeshMon.isAvailableNow, true);
  assert.equal(pirayeshMon.label, '🟢 الان ساعت پاسخگویی');

  // Monday 10:30 Asia/Tehran (+03:30) -> 2026-11-23T07:00:00Z is Mon 10:30 Tehran
  const mon1030 = new Date('2026-11-23T07:00:00Z');
  const pirayeshClass = getProfessorLiveStatus(pirayesh, mon1030);
  assert.equal(pirayeshClass.status, 'class');
  assert.equal(pirayeshClass.label, '📘 الان سر کلاس');

  // Saturday 08:30 Asia/Tehran (+03:30) -> 2026-11-21T05:00:00Z is Sat 08:30 Tehran
  const sat0830 = new Date('2026-11-21T05:00:00Z');
  const pirayeshThesis = getProfessorLiveStatus(pirayesh, sat0830);
  assert.equal(pirayeshThesis.status, 'thesis');
  assert.equal(pirayeshThesis.label, '📝 راهنمایی پایان‌نامه');

  // Sub-slot split test: Dr. Ranjbar on Sunday 8-10 has "پاسخگویی حضوری (از ۹) / انجام پروژه های پژوهشی (الی ۹)"
  // Sunday 08:30 Tehran -> 2026-11-22T05:00:00Z -> should NOT be office yet (research until 9)
  const sun0830 = new Date('2026-11-22T05:00:00Z');
  assert.equal(getProfessorLiveStatus(ranjbar, sun0830).status, 'away');

  // Sunday 09:15 Tehran -> 2026-11-22T05:45:00Z -> SHOULD be office (from 9)
  const sun0915 = new Date('2026-11-22T05:45:00Z');
  assert.equal(getProfessorLiveStatus(ranjbar, sun0915).status, 'office');

  // Sub-slot end bound: Dr. Rezaee on Saturday 12-14 has "پاسخگویی حضوری (الی ۱۳)"
  // Saturday 12:30 Tehran -> 2026-11-21T09:00:00Z -> office
  const sat1230 = new Date('2026-11-21T09:00:00Z');
  assert.equal(getProfessorLiveStatus(rezaee, sat1230).status, 'office');

  // Saturday 13:30 Tehran -> 2026-11-21T10:00:00Z -> away (ended at 13)
  const sat1330 = new Date('2026-11-21T10:00:00Z');
  assert.equal(getProfessorLiveStatus(rezaee, sat1330).status, 'away');
});

test('matchesProfessorSearch filters by professor name, course title, and room code', () => {
  const salari = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-salari')!;
  const rezaee = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-rezaee')!;

  // Course name search
  assert.equal(matchesProfessorSearch(salari, 'تحقیق در عملیات'), true);
  assert.equal(matchesProfessorSearch(rezaee, 'تحقیق در عملیات'), false);

  // Room code search (case-insensitive & hyphen-tolerant)
  assert.equal(matchesProfessorSearch(salari, 'A-12'), true);
  assert.equal(matchesProfessorSearch(salari, 'a12'), true);
  assert.equal(matchesProfessorSearch(rezaee, 'E-215'), true);

  // Name search
  assert.equal(matchesProfessorSearch(rezaee, 'خبوشان'), true);
});

test('parseScheduleCellSegments extracts room codes and odd/even start parity tags without splitting non-compound Persian phrases', () => {
  const segments = parseScheduleCellSegments(
    'برنامه ریزی حمل و نقل (3.00)، گروه 1، کلاس A-11 * شروع فرد / نظریه احتمال و کاربردها (3.00)، گروه 1، کلاس D-22 * شروع زوج',
    'class'
  );
  assert.equal(segments.length, 2);
  assert.equal(segments[0].roomCode, 'A-11');
  assert.equal(segments[0].parity, 'odd');
  assert.equal(segments[0].parityLabel, 'شروع فرد');
  assert.equal(segments[1].roomCode, 'D-22');
  assert.equal(segments[1].parity, 'even');
  assert.equal(segments[1].parityLabel, 'شروع زوج');

  const thesisSegments = parseScheduleCellSegments('راهنمایی پایان نامه / رساله حضوری', 'thesis');
  assert.equal(thesisSegments.length, 1);
  assert.equal(thesisSegments[0].cleanText, 'راهنمایی پایان نامه / رساله حضوری');

  const subSlotSegments = parseScheduleCellSegments(
    'پاسخگویی حضوری (از ۹) / انجام پروژه های پژوهشی (الی ۹)',
    'office'
  );
  assert.equal(subSlotSegments.length, 2);
});

test('upsertProfessorByNameOrId updates matching professor by name instead of duplicating', () => {
  const updatedPirayesh = normalizeProfessor({
    id: 'prof-ai-99999',
    name: 'دکتر محمدعلی پیرایش',
    semester: 'نیمسال اول ۱۴۰۵',
    vroomUrl: 'https://vroom.um.ac.ir/pirayesh',
    officeRoom: 'اتاق ۲۰۱ گروه صنایع',
    officeHours: 'دوشنبه ۸-۱۰، چهارشنبه ۱۰-۱۲',
    schedule: {
      'سهشنبه': {
        '8-10': { text: 'پاسخگویی حضوری', type: 'office' },
      },
    },
  });

  const { list, action, professor } = upsertProfessorByNameOrId(
    DEFAULT_PROFESSORS_13,
    updatedPirayesh
  );
  assert.equal(action, 'updated');
  assert.equal(list.length, 13);
  assert.equal(professor.id, 'prof-pirayesh'); // keeps stable ID
  assert.equal(professor.officeRoom, 'اتاق ۲۰۱ گروه صنایع');
  // Day key 'سهشنبه' normalized to 'سه‌شنبه'
  assert.equal(professor.schedule['سه‌شنبه']?.['8-10']?.type, 'office');
});

test('extractDeepLinkProfessorId supports ?prof=ID and startapp=prof_ID', () => {
  assert.equal(extractDeepLinkProfessorId('?prof=prof-pirayesh', ''), 'prof-pirayesh');
  assert.equal(extractDeepLinkProfessorId('?startapp=prof_prof-salari', ''), 'prof-salari');
  assert.equal(extractDeepLinkProfessorId('', 'prof_prof-yeganeh'), 'prof-yeganeh');
  assert.equal(extractDeepLinkProfessorId('?tab=home', 'ref_12345'), null);
});

test('shouldFallbackToDefaultProfessors falls back on empty or 1-professor bootstrap responses', () => {
  assert.equal(shouldFallbackToDefaultProfessors([]), true);
  assert.equal(shouldFallbackToDefaultProfessors([DEFAULT_PROFESSORS_13[0]]), true);
  assert.equal(shouldFallbackToDefaultProfessors(DEFAULT_PROFESSORS_13), false);
});

test('getVisibleScheduleDimensions hides empty Thursday row and empty 18-20 column automatically', () => {
  const pirayesh = DEFAULT_PROFESSORS_13.find((p) => p.id === 'prof-pirayesh')!;
  const dims = getVisibleScheduleDimensions(pirayesh.schedule);
  assert.equal(dims.visibleDays.includes('پنجشنبه'), false);
  assert.equal(dims.visibleDays.length, 5);
  assert.equal(dims.visibleSlots.some((s) => s.key === '18-20'), false);
  assert.equal(dims.visibleSlots.length, 5);

  const dimsWithBoth = getVisibleScheduleDimensions({
    ...pirayesh.schedule,
    'پنجشنبه': { '18-20': { text: 'سمینار تخصصی', type: 'class' } },
  });
  assert.equal(dimsWithBoth.visibleDays.includes('پنجشنبه'), true);
  assert.equal(dimsWithBoth.visibleDays.length, 6);
  assert.equal(dimsWithBoth.visibleSlots.some((s) => s.key === '18-20'), true);
  assert.equal(dimsWithBoth.visibleSlots.length, 6);
});

test('formatCourseBadge formats course title and room code cleanly for compact badges', () => {
  assert.deepEqual(formatCourseBadge('تحقیق در عملیات ۱ (کلاس A-12)'), {
    title: 'تحقیق در عملیات ۱',
    room: 'A-12',
  });
  assert.deepEqual(formatCourseBadge('نظریه احتمال و کاربردها (کلاس D-22)'), {
    title: 'نظریه احتمال و کاربردها',
    room: 'D-22',
  });
  assert.deepEqual(formatCourseBadge('مبانی مهندسی برق و کارگاه (گروه 1، گروه 2)'), {
    title: 'مبانی مهندسی برق و کارگاه (گروه 1، گروه 2)',
  });
});
