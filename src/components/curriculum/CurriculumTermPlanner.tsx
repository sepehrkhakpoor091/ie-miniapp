/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Smart Next-Term Course Selection Simulator (Term Planner)
 * - Live unit load bar (<12 under, 12-20 optimal, >20 overload)
 * - Bottleneck course tagging + automatic current-semester professor/time matching
 * - Real-time Time Conflict Detection (respecting odd/even start parity)
 * - Miniature Weekly Timetable preview (Saturday–Wednesday)
 */

import React, { useMemo, useState } from 'react';
import { ThemeMode } from '../../types';
import { CATEGORY_LABELS_FA, OfficialCourse } from '../../data/curriculumData';
import {
  calculateBasketUnits,
  formatTermLabelFa,
  getCourseById,
  getPrioritizedAvailableCourses,
} from '../../utils/curriculumEngine';
import {
  analyzePlannerSchedule,
  evaluatePlannerUnitLoad,
  ProfessorCourseOffering,
} from '../../utils/curriculumPlanner';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronLeft,
  Clock,
  Flame,
  GraduationCap,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

interface CurriculumTermPlannerProps {
  themeMode: ThemeMode;
  passedCourseIds: string[];
  basketIds: string[];
  onToggleBasket: (course: OfficialCourse) => void;
  onClearBasket: () => void;
  onOpenElectivesSheet: () => void;
  onOpenProfessorSchedule?: (professorId: string) => void;
  offeringsMap: Map<string, ProfessorCourseOffering[]>;
}

type PlannerFilter = 'all' | 'bottleneck' | 'offered' | 'selected';

function toFaDigits(val: string | number): string {
  return String(val).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function getShortProfessorSurname(fullName: string): string {
  const parts = String(fullName || '')
    .replace(/^دکتر\s+/u, '')
    .trim()
    .split(/\s+/);
  return parts.length > 0 ? `دکتر ${parts[parts.length - 1]}` : fullName;
}

export const CurriculumTermPlanner: React.FC<CurriculumTermPlannerProps> = ({
  themeMode,
  passedCourseIds,
  basketIds,
  onToggleBasket,
  onClearBasket,
  onOpenElectivesSheet,
  onOpenProfessorSchedule,
  offeringsMap,
}) => {
  const isNight = themeMode === 'night';
  const [filter, setFilter] = useState<PlannerFilter>('all');

  const basketSet = useMemo(() => new Set(basketIds), [basketIds]);
  const basketUnits = useMemo(() => calculateBasketUnits(basketIds), [basketIds]);
  const unitLoad = useMemo(() => evaluatePlannerUnitLoad(basketUnits), [basketUnits]);

  const prioritizedEligible = useMemo(
    () => getPrioritizedAvailableCourses(passedCourseIds, basketIds),
    [passedCourseIds, basketIds]
  );

  // Also include any courses already in basket even if user manually added a locked course from roadmap
  const plannerCandidates = useMemo(() => {
    const eligibleIds = new Set(prioritizedEligible.map((item) => item.course.id));
    const extras = basketIds
      .filter((id) => !eligibleIds.has(id))
      .map((id) => getCourseById(id))
      .filter((c): c is OfficialCourse => Boolean(c))
      .map((course) => ({
        course,
        evalResult: {
          status: 'locked' as const,
          isPassed: false,
          isEligibleForSelection: false,
          missingPrereqIds: [],
          missingCoreqIds: [],
          directUnlockCount: 0,
          transitiveUnlockCount: 0,
          isBottleneck: false,
        },
      }));
    return [...extras, ...prioritizedEligible];
  }, [prioritizedEligible, basketIds]);

  const filteredCandidates = useMemo(() => {
    return plannerCandidates.filter((item) => {
      if (filter === 'bottleneck') return item.evalResult.isBottleneck;
      if (filter === 'offered') return (offeringsMap.get(item.course.id)?.length || 0) > 0;
      if (filter === 'selected') return basketSet.has(item.course.id);
      return true;
    });
  }, [plannerCandidates, filter, offeringsMap, basketSet]);

  const scheduleAnalysis = useMemo(
    () => analyzePlannerSchedule(basketIds, offeringsMap),
    [basketIds, offeringsMap]
  );

  const selectedCoursesList = useMemo(
    () =>
      basketIds
        .map((id) => getCourseById(id))
        .filter((c): c is OfficialCourse => Boolean(c)),
    [basketIds]
  );

  // Theme tokens synced 100% with mini-app palette
  const pageBg = isNight ? 'bg-[#0E141D]' : 'bg-[#F5F0E4]';
  const cardBg = isNight
    ? 'bg-[#16202C] border-[#293A4C]'
    : 'bg-[#FFFFFF] border-[#D5CCB8]';
  const subtleSurface = isNight
    ? 'bg-[#121A24] border-[#243344]'
    : 'bg-[#FAF7F0] border-[#D8CEBA]';
  const textPrimary = isNight ? 'text-[#F6F1E7]' : 'text-[#14201B]';
  const textMuted = isNight ? 'text-[#9CB0C0]' : 'text-[#5C665F]';

  const loadBarColor =
    unitLoad.level === 'overload'
      ? 'bg-rose-500'
      : unitLoad.level === 'optimal'
      ? 'bg-emerald-500'
      : unitLoad.level === 'under'
      ? 'bg-amber-500'
      : isNight
      ? 'bg-slate-600'
      : 'bg-stone-300';

  const loadTextColor =
    unitLoad.level === 'overload'
      ? isNight
        ? 'text-rose-300'
        : 'text-rose-700'
      : unitLoad.level === 'optimal'
      ? isNight
        ? 'text-emerald-300'
        : 'text-emerald-700'
      : unitLoad.level === 'under'
      ? isNight
        ? 'text-amber-300'
        : 'text-amber-700'
      : textMuted;

  return (
    <div className={`flex-1 overflow-y-auto ${pageBg}`}>
      <div className="max-w-5xl mx-auto p-3 sm:p-4 flex flex-col gap-3.5 pb-8">
        {/* 1. Compact Unit Load & Selected Basket Summary Header */}
        <section
          aria-label="وضعیت واحدهای انتخابی ترم بعد"
          className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 ${subtleSurface}`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <CalendarDays
                className={`w-4 h-4 shrink-0 ${isNight ? 'text-[#D4AB58]' : 'text-[#9C782E]'}`}
              />
              <span className={`text-[13px] font-black tabular-nums ${textPrimary}`}>
                {toFaDigits(basketUnits)} از ۲۰ واحد مجاز
              </span>
              <span className={`text-[11px] font-bold ${loadTextColor}`}>
                | {unitLoad.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {scheduleAnalysis.totalConflictPairs > 0 && (
                <span
                  data-testid="planner-conflict-summary"
                  className={`text-[10.5px] font-black flex items-center gap-1 px-2 py-0.5 rounded-lg border ${
                    isNight
                      ? 'bg-orange-500/15 border-orange-400/40 text-orange-200'
                      : 'bg-orange-50 border-orange-300 text-orange-800'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{toFaDigits(scheduleAnalysis.totalConflictPairs)} تداخل ساعتی</span>
                </span>
              )}

              {basketIds.length > 0 && (
                <button
                  type="button"
                  onClick={onClearBasket}
                  className={`text-[10.5px] font-bold flex items-center gap-1 px-2 py-1 rounded-lg border transition-colors ${
                    isNight
                      ? 'bg-[#192330] border-[#2C3E4C] text-[#9CB0C0] hover:text-rose-300'
                      : 'bg-[#FFFFFF] border-[#D5CCB8] text-[#5C665F] hover:text-rose-700'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>پاک کردن سبد</span>
                </button>
              )}
            </div>
          </div>

          {/* Semantic Load Bar with 12-unit threshold tick */}
          <div className="relative h-2 rounded-full overflow-hidden bg-black/15">
            <div
              className={`h-full rounded-full transition-all duration-200 ${loadBarColor}`}
              style={{ width: `${unitLoad.progressPercent}%` }}
            />
            {/* 12-unit minimum mark (60% of 20) */}
            <div
              title="حداقل مجاز: ۱۲ واحد"
              className={`absolute top-0 bottom-0 w-[2px] ${
                isNight ? 'bg-white/45' : 'bg-black/30'
              }`}
              style={{ right: '60%' }}
            />
          </div>

          {/* Chosen Courses Removable Strip */}
          {selectedCoursesList.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              {selectedCoursesList.map((course) => {
                const hasConflict = Boolean(scheduleAnalysis.conflictsByCourseId[course.id]?.length);
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => onToggleBasket(course)}
                    aria-label={`حذف ${course.title} از برنامه ترم بعد`}
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold flex items-center gap-1.5 transition-colors ${
                      hasConflict
                        ? isNight
                          ? 'bg-orange-500/18 border-orange-400/50 text-orange-100'
                          : 'bg-orange-50 border-orange-400 text-orange-950'
                        : isNight
                        ? 'bg-[#1B2736] border-[#31455A] text-[#F6F1E7] hover:border-rose-400/50'
                        : 'bg-[#FFFFFF] border-[#CFC4AE] text-[#14201B] hover:border-rose-400'
                    }`}
                  >
                    {hasConflict && <AlertTriangle className="w-3 h-3 text-orange-500 shrink-0" />}
                    <span>{course.title}</span>
                    <span className="opacity-70 tabular-nums">({toFaDigits(course.units)})</span>
                    <X className="w-3 h-3 opacity-70" />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Filter Bar */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            className={`inline-flex items-center gap-1 p-1 rounded-xl border overflow-x-auto max-w-full ${subtleSurface}`}
            role="tablist"
            aria-label="فیلتر دروس شبیه‌ساز"
          >
            {(
              [
                { id: 'all', label: `همه مجازها (${toFaDigits(plannerCandidates.length)})` },
                { id: 'bottleneck', label: 'گلوگاهی‌ها' },
                { id: 'offered', label: 'ارائه‌شده این ترم' },
                { id: 'selected', label: `انتخاب‌شده (${toFaDigits(basketIds.length)})` },
              ] as { id: PlannerFilter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                    active
                      ? isNight
                        ? 'bg-[#D4AB58] text-[#101622]'
                        : 'bg-[#9C782E] text-white'
                      : `${textMuted} hover:opacity-100`
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenElectivesSheet}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              isNight
                ? 'bg-violet-500/12 border-violet-400/35 text-violet-200 hover:bg-violet-500/20'
                : 'bg-violet-50 border-violet-300 text-violet-900 hover:bg-violet-100'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>دروس اختیاری</span>
          </button>
        </div>

        {/* 3. Eligible Courses Grid */}
        {filteredCandidates.length === 0 ? (
          <div className={`rounded-2xl border p-6 text-center text-xs ${subtleSurface} ${textMuted}`}>
            در این فیلتر درسی یافت نشد.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 items-start gap-2.5">
            {filteredCandidates.map(({ course, evalResult }) => {
              const isSelected = basketSet.has(course.id);
              const offerings = offeringsMap.get(course.id) || [];
              const primaryOffering = offerings[0];
              const conflicts = scheduleAnalysis.conflictsByCourseId[course.id] || [];
              const hasConflict = isSelected && conflicts.length > 0;

              return (
                <article
                  key={course.id}
                  data-planner-course={course.id}
                  className={`rounded-2xl border p-3 flex flex-col gap-2 transition-colors ${
                    hasConflict
                      ? isNight
                        ? 'bg-orange-950/30 border-orange-400/70'
                        : 'bg-orange-50/70 border-orange-400'
                      : isSelected
                      ? isNight
                        ? 'bg-[#192634] border-[#D4AB58]/70'
                        : 'bg-[#FCF8EE] border-[#9C782E]/70'
                      : cardBg
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className={`text-[12.5px] font-black leading-snug ${textPrimary}`}>
                        {course.title}
                      </h4>
                      <div className={`text-[10.5px] mt-0.5 tabular-nums ${textMuted}`}>
                        {toFaDigits(course.units)} واحد
                        <span className="mx-1.5 opacity-45">|</span>
                        {formatTermLabelFa(course.term)}
                        <span className="mx-1.5 opacity-45">|</span>
                        {CATEGORY_LABELS_FA[course.category]}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleBasket(course)}
                      className={`h-8 px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors ${
                        isSelected
                          ? isNight
                            ? 'bg-[#D4AB58] text-[#101622]'
                            : 'bg-[#9C782E] text-white'
                          : isNight
                          ? 'bg-[#1D2A38] border border-[#304458] text-[#F6F1E7] hover:border-[#D4AB58]/60'
                          : 'bg-[#F4EFE3] border border-[#CFC4AE] text-[#14201B] hover:border-[#9C782E]/60'
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>در برنامه</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>افزودن</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Bottleneck / Coreq Notes */}
                  {(evalResult.isBottleneck || evalResult.status === 'needs_coreq') && (
                    <div className="flex items-center gap-2 flex-wrap text-[10.5px] font-bold">
                      {evalResult.isBottleneck && (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            isNight ? 'text-amber-300' : 'text-amber-700'
                          }`}
                        >
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            درس گلوگاهی (قفل {toFaDigits(evalResult.directUnlockCount)} درس را باز
                            می‌کند)
                          </span>
                        </span>
                      )}
                      {evalResult.status === 'needs_coreq' && (
                        <span className={isNight ? 'text-purple-300' : 'text-purple-700'}>
                          نیازمند هم‌نیاز:{' '}
                          {evalResult.missingCoreqIds
                            .map((id) => getCourseById(id)?.title || id)
                            .join('، ')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Matched Professor Offering */}
                  {primaryOffering && (
                    <div
                      className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] ${
                        isNight
                          ? 'bg-[#121A24] border-[#263748]'
                          : 'bg-[#F7F3EA] border-[#DED5C3]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className={`font-bold flex items-center gap-1.5 ${textPrimary}`}>
                          <GraduationCap className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span className="truncate">{primaryOffering.professorName}</span>
                        </div>
                        <div className={`text-[10px] mt-0.5 flex items-center gap-1 ${textMuted}`}>
                          <Clock className="w-3 h-3 shrink-0 opacity-75" />
                          <span className="truncate">{primaryOffering.summaryText}</span>
                        </div>
                      </div>

                      {onOpenProfessorSchedule && (
                        <button
                          type="button"
                          onClick={() => onOpenProfessorSchedule(primaryOffering.professorId)}
                          aria-label={`مشاهده جدول ${primaryOffering.professorName}`}
                          className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                            isNight
                              ? 'text-sky-300 hover:bg-sky-500/15'
                              : 'text-sky-700 hover:bg-sky-500/10'
                          }`}
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Prominent Time Conflict Alert */}
                  {hasConflict && (
                    <div
                      role="alert"
                      className={`rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold flex items-start gap-1.5 ${
                        isNight
                          ? 'bg-orange-500/18 border-orange-400/50 text-orange-100'
                          : 'bg-orange-100/90 border-orange-400 text-orange-950'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                      <div className="leading-snug">
                        {conflicts.map((c, idx) => (
                          <div key={`${c.otherCourseId}-${c.day}-${c.slotKey}-${idx}`}>
                            تداخل زمانی با «{c.otherCourseTitle}» در {c.day} {c.slotLabelFa}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* 4. Miniature Weekly Timetable Preview */}
        <section
          aria-label="پیش‌نمایش جدول هفتگی ترم بعد"
          className={`rounded-2xl border overflow-hidden ${subtleSurface}`}
          data-testid="planner-mini-timetable"
        >
          <div
            className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${
              isNight ? 'bg-[#17212E] border-[#263646]' : 'bg-[#EFE9DB] border-[#D8CEBA]'
            }`}
          >
            <div className="flex items-center gap-2">
              <CalendarDays
                className={`w-4 h-4 ${isNight ? 'text-[#D4AB58]' : 'text-[#9C782E]'}`}
              />
              <h3 className={`text-[12.5px] font-black ${textPrimary}`}>
                پیش‌نمایش جدول هفتگی ترم بعد
              </h3>
            </div>
            <span className={`text-[10.5px] tabular-nums ${textMuted}`}>
              شنبه تا چهارشنبه
            </span>
          </div>

          {basketIds.length === 0 ? (
            <div className={`p-5 text-center text-xs ${textMuted}`}>
              برای مشاهده چیدمان هفتگی کلاس‌ها و بررسی تداخل ساعتی، چند درس از لیست بالا به برنامه
              اضافه کنید.
            </div>
          ) : (
            <div className="p-2.5 sm:p-3 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-right">
                <thead>
                  <tr>
                    <th
                      className={`p-1.5 text-[10px] font-black border-b w-[68px] ${
                        isNight
                          ? 'border-[#263646] text-[#9CB0C0]'
                          : 'border-[#D8CEBA] text-[#5C665F]'
                      }`}
                    >
                      روز / ساعت
                    </th>
                    {scheduleAnalysis.visibleSlots.map((slot) => (
                      <th
                        key={slot.key}
                        className={`p-1.5 text-[10px] font-black border-b text-center tabular-nums ${
                          isNight
                            ? 'border-[#263646] text-[#D8E2EA]'
                            : 'border-[#D8CEBA] text-[#2A3731]'
                        }`}
                      >
                        {slot.labelFa}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scheduleAnalysis.visibleDays.map((day) => (
                    <tr key={day}>
                      <td
                        className={`p-1.5 text-[10.5px] font-black border-b whitespace-nowrap ${
                          isNight
                            ? 'border-[#223040] text-[#F6F1E7]'
                            : 'border-[#E2D9C7] text-[#14201B]'
                        }`}
                      >
                        {day}
                      </td>
                      {scheduleAnalysis.visibleSlots.map((slot) => {
                        const blocks = scheduleAnalysis.weeklyGrid[day]?.[slot.key] || [];
                        const hasCellConflict = blocks.some((b) => b.hasConflict);
                        return (
                          <td
                            key={`${day}-${slot.key}`}
                            className={`p-1 align-top border-b border-r ${
                              isNight ? 'border-[#223040]' : 'border-[#E2D9C7]'
                            } ${
                              hasCellConflict
                                ? isNight
                                  ? 'bg-orange-500/15'
                                  : 'bg-orange-50'
                                : ''
                            }`}
                          >
                            {blocks.length === 0 ? (
                              <div className="h-9" />
                            ) : (
                              <div className="flex flex-col gap-1">
                                {blocks.map((block) => (
                                  <div
                                    key={`${block.courseId}-${block.parity || 'all'}`}
                                    className={`rounded-lg px-1.5 py-1 border text-[9.5px] leading-tight ${
                                      block.hasConflict
                                        ? isNight
                                          ? 'bg-orange-500/22 border-orange-400/60 text-orange-100'
                                          : 'bg-orange-100 border-orange-400 text-orange-950'
                                        : isNight
                                        ? 'bg-sky-500/14 border-sky-400/35 text-sky-100'
                                        : 'bg-sky-50 border-sky-300 text-sky-950'
                                    }`}
                                  >
                                    <div className="font-black line-clamp-1">
                                      {block.courseTitle}
                                    </div>
                                    <div className="opacity-80 mt-0.5 flex items-center justify-between gap-1">
                                      <span className="truncate">
                                        {getShortProfessorSurname(block.professorName)}
                                      </span>
                                      {block.roomCode && (
                                        <span className="font-mono shrink-0" dir="ltr">
                                          {block.roomCode}
                                        </span>
                                      )}
                                    </div>
                                    {block.parityLabel && (
                                      <div className="text-[8.5px] font-bold opacity-85 mt-0.5">
                                        {block.parityLabel}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Courses in basket without a department schedule match */}
              {scheduleAnalysis.unscheduledBasketCourses.length > 0 && (
                <div
                  className={`mt-2.5 pt-2 border-t text-[10.5px] flex items-center gap-1.5 flex-wrap ${
                    isNight
                      ? 'border-[#243344] text-[#9CB0C0]'
                      : 'border-[#DED5C3] text-[#5C665F]'
                  }`}
                >
                  <span className="font-bold">بدون ساعت ثبت‌شده در برنامه اساتید گروه:</span>
                  <span>
                    {scheduleAnalysis.unscheduledBasketCourses.map((c) => c.title).join('، ')}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
