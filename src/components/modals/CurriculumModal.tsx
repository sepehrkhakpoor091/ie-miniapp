/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Graphical Interactive Curriculum Roadmap & Smart Term Planner Modal
 * Official Ferdowsi University of Mashhad Industrial Engineering Curriculum (1399 — 142 Units)
 * - View 1 (Default): Interactive 8-Term SVG Roadmap with animated cubic Bezier dependency arrows,
 *   zoom controls (75%, 100%, 115%), one-click Pass Entire Term, professor linking & non-blocking Bottom Bar.
 * - View 2: Smart Term Planner with unit-load meter, bottleneck tagging, live professor schedule
 *   time-conflict detection, and miniature weekly timetable preview.
 * - 100% synchronized with mini-app Dark/Light theme, localStorage persistence, and debounced Cloudflare sync.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Professor, ThemeMode } from '../../types';
import { OfficialCourse } from '../../data/curriculumData';
import { DEFAULT_PROFESSORS_13 } from '../../data/professorsData';
import {
  calculateBasketUnits,
  calculateCurriculumStats,
  evaluateCourseStatus,
  formatTermLabelFa,
  getCourseById,
  getElectivesCatalog,
  loadStoredChartBasket,
  loadStoredChartProgress,
  normalizePassedCourseIds,
  saveStoredChartBasket,
  saveStoredChartProgress,
  searchOfficialCourses,
} from '../../utils/curriculumEngine';
import {
  buildCourseOfferingsMap,
  toggleEntireTermPassed,
} from '../../utils/curriculumPlanner';
import { saveChartProgressOnBot } from '../../utils/apiBridge';
import { playCoin, playSwitch, playTick } from '../../utils/soundEngine';
import { SectionMaintenanceBanner } from '../ui/SectionMaintenanceBanner';
import { CurriculumRoadmapBoard } from '../curriculum/CurriculumRoadmapBoard';
import { CurriculumTermPlanner } from '../curriculum/CurriculumTermPlanner';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  Clock,
  GraduationCap,
  Lock,
  Map as MapIcon,
  Package,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

interface CurriculumModalProps {
  isOpen: boolean;
  onClose: () => void;
  themeMode: ThemeMode;
  studentCohortYear?: string;
  chartEnabled?: boolean;
  telegramId?: string;
  passedCourseIds?: string[];
  onUpdatePassedCourseIds?: (nextIds: string[]) => void;
  professors?: Professor[];
  onOpenProfessorSchedule?: (professorId: string) => void;
}

type CurriculumViewMode = 'roadmap' | 'planner';

function toFaDigits(val: string | number): string {
  return String(val).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export const CurriculumModal: React.FC<CurriculumModalProps> = ({
  isOpen,
  onClose,
  themeMode,
  chartEnabled = true,
  telegramId,
  passedCourseIds: propPassedCourseIds,
  onUpdatePassedCourseIds,
  professors,
  onOpenProfessorSchedule,
}) => {
  const isNight = themeMode === 'night';

  const [localPassedIds, setLocalPassedIds] = useState<string[]>(() =>
    propPassedCourseIds !== undefined
      ? normalizePassedCourseIds(propPassedCourseIds)
      : loadStoredChartProgress()
  );

  // Sync external bootstrap updates
  useEffect(() => {
    if (propPassedCourseIds !== undefined) {
      setLocalPassedIds(normalizePassedCourseIds(propPassedCourseIds));
    }
  }, [propPassedCourseIds]);

  const [basketIds, setBasketIds] = useState<string[]>(() => loadStoredChartBasket());
  const [viewMode, setViewMode] = useState<CurriculumViewMode>('roadmap');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isElectivesSheetOpen, setIsElectivesSheetOpen] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [reminderMessage, setReminderMessage] = useState<string | null>(null);

  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reminderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      if (reminderTimerRef.current) clearTimeout(reminderTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isSearchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isSearchOpen]);

  const showBriefReminder = (msg: string) => {
    setReminderMessage(msg);
    if (reminderTimerRef.current) clearTimeout(reminderTimerRef.current);
    reminderTimerRef.current = setTimeout(() => {
      setReminderMessage(null);
    }, 3200);
  };

  const commitPassedCourseIds = (nextIds: string[]) => {
    const clean = saveStoredChartProgress(nextIds);
    setLocalPassedIds(clean);
    onUpdatePassedCourseIds?.(clean);

    // Prune newly passed courses from next-term planner basket
    setBasketIds((prevBasket) => {
      const passedLookup = new Set(clean);
      const nextBasket = prevBasket.filter((id) => !passedLookup.has(id));
      if (nextBasket.length !== prevBasket.length) {
        saveStoredChartBasket(nextBasket);
      }
      return nextBasket;
    });

    // Debounced 1-second sync to Cloudflare Worker
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      const resolvedTgId =
        String(telegramId || '').trim() ||
        String(window?.Telegram?.WebApp?.initDataUnsafe?.user?.id || '').trim();
      if (resolvedTgId) {
        void saveChartProgressOnBot(resolvedTgId, clean);
      }
    }, 1000);
  };

  const handleTogglePassed = (course: OfficialCourse) => {
    const passedSet = new Set(localPassedIds);
    const alreadyPassed = passedSet.has(course.id);

    if (alreadyPassed) {
      playTick();
      commitPassedCourseIds(localPassedIds.filter((id) => id !== course.id));
      return;
    }

    playCoin();
    const missingPrereqs = course.prereqs.filter((pId) => !passedSet.has(pId));
    if (missingPrereqs.length > 0) {
      const missingTitles = missingPrereqs
        .map((id) => getCourseById(id)?.title || id)
        .slice(0, 2)
        .join('، ');
      showBriefReminder(
        `«${course.title}» پاس شد | یادآوری: پیش‌نیاز (${missingTitles}${
          missingPrereqs.length > 2 ? ' و...' : ''
        }) هنوز ثبت نشده`
      );
    }
    commitPassedCourseIds([...localPassedIds, course.id]);
  };

  const handleToggleTermPassed = (term: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8) => {
    const { nextPassedIds, action } = toggleEntireTermPassed(localPassedIds, term);
    if (action === 'passed_all') {
      playCoin();
      showBriefReminder(`تمام دروس ترم ${toFaDigits(term)} به عنوان پاس‌شده ثبت شد.`);
    } else {
      playTick();
      showBriefReminder(`وضعیت پاس‌شده دروس ترم ${toFaDigits(term)} لغو شد.`);
    }
    commitPassedCourseIds(nextPassedIds);
  };

  const handleToggleBasket = (course: OfficialCourse) => {
    if (localPassedIds.includes(course.id)) return;
    playSwitch();
    setBasketIds((prev) => {
      const exists = prev.includes(course.id);
      const next = exists ? prev.filter((id) => id !== course.id) : [...prev, course.id];
      const clean = saveStoredChartBasket(next);
      return clean;
    });
  };

  const handleClearBasket = () => {
    playTick();
    setBasketIds(saveStoredChartBasket([]));
  };

  const handleConfirmReset = () => {
    playTick();
    commitPassedCourseIds([]);
    setBasketIds(saveStoredChartBasket([]));
    setSelectedCourseId(null);
    setIsResetConfirmOpen(false);
    showBriefReminder('پیشرفت چارت و سبد انتخاب واحد بازنشانی شد.');
  };

  const effectiveProfessors = useMemo(
    () => (Array.isArray(professors) && professors.length > 0 ? professors : DEFAULT_PROFESSORS_13),
    [professors]
  );

  const offeringsMap = useMemo(
    () => buildCourseOfferingsMap(effectiveProfessors),
    [effectiveProfessors]
  );

  const stats = useMemo(() => calculateCurriculumStats(localPassedIds), [localPassedIds]);
  const basketUnits = useMemo(() => calculateBasketUnits(basketIds), [basketIds]);
  const electivesCatalog = useMemo(() => getElectivesCatalog(), []);
  const passedSet = useMemo(() => new Set(localPassedIds), [localPassedIds]);
  const basketSet = useMemo(() => new Set(basketIds), [basketIds]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchOfficialCourses(searchQuery).slice(0, 12);
  }, [searchQuery]);

  if (!isOpen) return null;

  const modalShellBg = isNight
    ? 'bg-[#101622] border-[#2C3E4C] text-[#F6F1E7]'
    : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]';
  const headerBg = isNight
    ? 'bg-[#141C24] border-[#263646]'
    : 'bg-[#EFE9DB] border-[#D2C7B2]';
  const textPrimary = isNight ? 'text-[#F6F1E7]' : 'text-[#14201B]';
  const textMuted = isNight ? 'text-[#9CB0C0]' : 'text-[#5C665F]';
  const iconBtnClass = isNight
    ? 'bg-[#1B2532] border-[#2C3E4C] text-[#C8D5E0] hover:text-white hover:border-[#D4AB58]/50'
    : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#455049] hover:text-[#14201B] hover:border-[#9C782E]/60';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 backdrop-blur-sm sm:p-3"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="دستیار چارت درسی و انتخاب واحد"
    >
      <div
        className={`w-full h-full sm:max-w-7xl sm:h-[92vh] sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${modalShellBg}`}
      >
        {/* Ultra-Compact Header: 2-Way Switcher + Slim Unit Progress Bar + Search/Reset/Close */}
        <header className={`shrink-0 border-b px-3 py-2 flex flex-col gap-1.5 ${headerBg}`}>
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            {/* Compact 2-Mode Switcher */}
            <div
              role="tablist"
              aria-label="حالت نمایش چارت درسی"
              className={`inline-flex items-center p-0.5 rounded-xl border min-w-0 shrink ${
                isNight ? 'bg-[#0E141D] border-[#273748]' : 'bg-[#E5DEC9] border-[#CCC0A8]'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'roadmap'}
                onClick={() => {
                  playSwitch();
                  setViewMode('roadmap');
                }}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-black flex items-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors ${
                  viewMode === 'roadmap'
                    ? isNight
                      ? 'bg-[#D4AB58] text-[#101622] shadow-sm'
                      : 'bg-[#9C782E] text-white shadow-sm'
                    : `${textMuted} hover:opacity-100`
                }`}
              >
                <MapIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">نقشه چارت</span>
                <span className="hidden sm:inline">نقشه بصری چارت</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'planner'}
                onClick={() => {
                  playSwitch();
                  setViewMode('planner');
                }}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-black flex items-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors ${
                  viewMode === 'planner'
                    ? isNight
                      ? 'bg-[#D4AB58] text-[#101622] shadow-sm'
                      : 'bg-[#9C782E] text-white shadow-sm'
                    : `${textMuted} hover:opacity-100`
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">شبیه‌ساز واحد</span>
                <span className="hidden sm:inline">شبیه‌ساز انتخاب واحد</span>
                {basketUnits > 0 && (
                  <span
                    className={`text-[9.5px] font-black px-1.5 rounded-md tabular-nums ${
                      viewMode === 'planner'
                        ? 'bg-black/15'
                        : isNight
                        ? 'bg-[#D4AB58]/20 text-[#F6D58B]'
                        : 'bg-[#9C782E]/15 text-[#7A5B1C]'
                    }`}
                  >
                    {toFaDigits(basketUnits)}
                  </span>
                )}
              </button>
            </div>

            {/* Compact Utility Buttons */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsSearchOpen((prev) => !prev)}
                title="جستجوی درس"
                aria-label="جستجوی درس"
                aria-expanded={isSearchOpen}
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl border flex items-center justify-center transition-colors ${
                  isSearchOpen
                    ? isNight
                      ? 'bg-[#D4AB58] border-[#D4AB58] text-[#101622]'
                      : 'bg-[#9C782E] border-[#9C782E] text-white'
                    : iconBtnClass
                }`}
              >
                <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(true)}
                title="بازنشانی انتخاب‌ها"
                aria-label="بازنشانی انتخاب‌ها"
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl border flex items-center justify-center transition-colors ${iconBtnClass}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="بستن چارت درسی"
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-xl border flex items-center justify-center transition-colors ${iconBtnClass}`}
              >
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>

          {/* Slim Unit Progress Strip (Low height, high legibility) */}
          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span
                className={`font-black whitespace-nowrap tabular-nums ${
                  isNight ? 'text-[#E8C57B]' : 'text-[#84621F]'
                }`}
              >
                {toFaDigits(stats.totalPassed)} از ۱۴۲ واحد
              </span>
              <div className="flex-1 max-w-[180px] h-1.5 rounded-full overflow-hidden bg-black/15">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-[#D4AB58] transition-all duration-300"
                  style={{ width: `${stats.percent}%` }}
                />
              </div>
              <span className={`font-bold tabular-nums whitespace-nowrap ${textMuted}`}>
                {toFaDigits(stats.percent)}٪
              </span>
            </div>

            {/* Unboxed Inline Category Breakdown (visible on sm+ or compact on mobile) */}
            <div className={`hidden sm:flex items-center gap-2.5 text-[10px] tabular-nums ${textMuted}`}>
              <span>
                پایه{' '}
                <strong className={textPrimary} dir="ltr">
                  {toFaDigits(stats.basicPassed)}/{toFaDigits(stats.basicRequired)}
                </strong>
              </span>
              <span className="opacity-35">|</span>
              <span>
                عمومی{' '}
                <strong className={textPrimary} dir="ltr">
                  {toFaDigits(stats.generalPassed)}/{toFaDigits(stats.generalRequired)}
                </strong>
              </span>
              <span className="opacity-35">|</span>
              <span>
                تخصصی{' '}
                <strong className={textPrimary} dir="ltr">
                  {toFaDigits(stats.specializedPassed)}/{toFaDigits(stats.specializedRequired)}
                </strong>
              </span>
              <span className="opacity-35">|</span>
              <span>
                اختیاری{' '}
                <strong className={textPrimary} dir="ltr">
                  {toFaDigits(stats.electivePassed)}/{toFaDigits(stats.electiveRequired)}
                </strong>
              </span>
            </div>
          </div>

          {/* Inline Expandable Quick Course Search */}
          {isSearchOpen && (
            <div className="pt-1 relative">
              <div className="relative">
                <Search
                  className={`w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 ${textMuted}`}
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="نام درس را جستجو کنید (مثلاً تحقیق در عملیات، شبیه‌سازی، اقتصاد)..."
                  aria-label="جستجوی نام درس در چارت درسی"
                  className={`w-full h-9 pr-9 pl-8 rounded-xl border text-xs font-medium outline-none transition-colors ${
                    isNight
                      ? 'bg-[#0E141D] border-[#2E4256] text-[#F6F1E7] placeholder:text-[#7A90A2] focus:border-[#D4AB58]'
                      : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] placeholder:text-[#7D847B] focus:border-[#9C782E]'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="پاک کردن جستجو"
                    className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${textMuted}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {searchQuery.trim().length > 0 && (
                <div
                  className={`mt-1.5 max-h-56 overflow-y-auto rounded-xl border shadow-lg divide-y ${
                    isNight
                      ? 'bg-[#131C27] border-[#2C3E4C] divide-[#202E3D]'
                      : 'bg-[#FFFFFF] border-[#CFC4AE] divide-[#ECE5D7]'
                  }`}
                >
                  {searchResults.length === 0 ? (
                    <div className={`p-3 text-center text-xs ${textMuted}`}>
                      درسی با این عنوان یافت نشد.
                    </div>
                  ) : (
                    searchResults.map((course) => {
                      const isPassed = passedSet.has(course.id);
                      return (
                        <button
                          key={course.id}
                          type="button"
                          onClick={() => {
                            setIsSearchOpen(false);
                            setSearchQuery('');
                            if (course.term === 'elective') {
                              setIsElectivesSheetOpen(true);
                            } else {
                              setViewMode('roadmap');
                              setSelectedCourseId(course.id);
                            }
                          }}
                          className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 transition-colors ${
                            isNight ? 'hover:bg-[#1B2736]' : 'hover:bg-[#F5F0E4]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`text-xs font-bold truncate ${textPrimary}`}>
                              {course.title}
                            </div>
                            <div className={`text-[10px] ${textMuted}`}>
                              {toFaDigits(course.units)} واحد | {formatTermLabelFa(course.term)}
                            </div>
                          </div>
                          <span className="text-[10px] font-bold shrink-0">
                            {isPassed ? (
                              <span className="text-emerald-500">پاس‌شده</span>
                            ) : (
                              <span className={isNight ? 'text-[#D4AB58]' : 'text-[#9C782E]'}>
                                نمایش روی نقشه
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </header>

        {/* Subtle Transient Reminder Banner */}
        {reminderMessage && (
          <div
            role="status"
            className={`shrink-0 px-3 py-1.5 text-[11px] font-bold text-center border-b ${
              isNight
                ? 'bg-[#1B2836] border-[#2E4256] text-[#F3D58D]'
                : 'bg-[#F3E9D2] border-[#D8C59B] text-[#6B4E16]'
            }`}
          >
            {reminderMessage}
          </div>
        )}

        {/* Maintenance Guard or Active View */}
        {!chartEnabled ? (
          <div className="p-4 flex-1 overflow-y-auto">
            <SectionMaintenanceBanner
              themeMode={themeMode}
              sectionTitle="چارت درسی و انتخاب واحد"
            />
          </div>
        ) : viewMode === 'roadmap' ? (
          <CurriculumRoadmapBoard
            themeMode={themeMode}
            passedCourseIds={localPassedIds}
            basketIds={basketIds}
            selectedCourseId={selectedCourseId}
            onSelectCourse={setSelectedCourseId}
            onTogglePassed={handleTogglePassed}
            onToggleTermPassed={handleToggleTermPassed}
            onToggleBasket={handleToggleBasket}
            onOpenElectivesSheet={() => setIsElectivesSheetOpen(true)}
            onOpenProfessorSchedule={onOpenProfessorSchedule}
            offeringsMap={offeringsMap}
            electivePassedUnits={stats.electivePassed}
            electiveRequiredUnits={stats.electiveRequired}
          />
        ) : (
          <CurriculumTermPlanner
            themeMode={themeMode}
            passedCourseIds={localPassedIds}
            basketIds={basketIds}
            onToggleBasket={handleToggleBasket}
            onClearBasket={handleClearBasket}
            onOpenElectivesSheet={() => setIsElectivesSheetOpen(true)}
            onOpenProfessorSchedule={onOpenProfessorSchedule}
            offeringsMap={offeringsMap}
          />
        )}

        {/* Approved Electives Sheet (مهارت‌های زندگی + ۱۶ درس اختیاری مصوب) */}
        {isElectivesSheetOpen && (
          <div
            className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
            onClick={() => setIsElectivesSheetOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="لیست دروس اختیاری مصوب"
              onClick={(e) => e.stopPropagation()}
              className={`w-full sm:max-w-2xl max-h-[84vh] rounded-t-3xl sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${modalShellBg}`}
            >
              <div
                className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${headerBg}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Package
                    className={`w-4 h-4 shrink-0 ${
                      isNight ? 'text-violet-300' : 'text-violet-700'
                    }`}
                  />
                  <div className="min-w-0">
                    <h3 className={`text-xs sm:text-sm font-black truncate ${textPrimary}`}>
                      دروس اختیاری مصوب مهندسی صنایع (۱۶ درس + مهارت‌های زندگی)
                    </h3>
                    <div className={`text-[10.5px] tabular-nums mt-0.5 ${textMuted}`}>
                      {toFaDigits(stats.electivePassed)} از {toFaDigits(stats.electiveRequired)}{' '}
                      واحد اختیاری گذرانده‌شده
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsElectivesSheetOpen(false)}
                  aria-label="بستن لیست دروس اختیاری"
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${iconBtnClass}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 sm:p-4 overflow-y-auto flex flex-col gap-2">
                {electivesCatalog.map((course) => {
                  const evalRes = evaluateCourseStatus(course, passedSet, basketSet);
                  const isPassed = evalRes.isPassed;
                  const isLocked = evalRes.status === 'locked';
                  const inBasket = basketSet.has(course.id);
                  const offering = offeringsMap.get(course.id)?.[0];

                  return (
                    <div
                      key={course.id}
                      className={`rounded-2xl border p-3 flex flex-col gap-2 ${
                        isPassed
                          ? isNight
                            ? 'bg-emerald-950/30 border-emerald-500/40'
                            : 'bg-emerald-50/80 border-emerald-500/35'
                          : isNight
                          ? 'bg-[#16202C] border-[#293A4C]'
                          : 'bg-[#FFFFFF] border-[#D5CCB8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={`text-xs font-black ${textPrimary}`}>
                              {course.title}
                            </span>
                            {isLocked && (
                              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                          </div>
                          <div className={`text-[10.5px] mt-0.5 tabular-nums ${textMuted}`}>
                            {toFaDigits(course.units)} واحد
                            {course.prereqs.length > 0 && (
                              <>
                                <span className="mx-1.5 opacity-45">|</span>
                                پیش‌نیاز:{' '}
                                {course.prereqs
                                  .map((id) => getCourseById(id)?.title || id)
                                  .join('، ')}
                              </>
                            )}
                            {course.coreqs.length > 0 && (
                              <>
                                <span className="mx-1.5 opacity-45">|</span>
                                هم‌نیاز:{' '}
                                {course.coreqs
                                  .map((id) => getCourseById(id)?.title || id)
                                  .join('، ')}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isPassed && (
                            <button
                              type="button"
                              onClick={() => handleToggleBasket(course)}
                              className={`h-8 px-2 rounded-lg border text-[10.5px] font-bold flex items-center gap-1 transition-colors ${
                                inBasket
                                  ? isNight
                                    ? 'bg-[#D4AB58] border-[#D4AB58] text-[#101622]'
                                    : 'bg-[#9C782E] border-[#9C782E] text-white'
                                  : isNight
                                  ? 'bg-[#1B2634] border-[#2E4256] text-[#C8D5E0] hover:border-[#D4AB58]/50'
                                  : 'bg-[#F5F0E4] border-[#CFC4AE] text-[#2C3A33]'
                              }`}
                            >
                              {inBasket ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                              <span>سبد</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleTogglePassed(course)}
                            className={`h-8 px-2.5 rounded-lg text-[10.5px] font-bold flex items-center gap-1 transition-colors ${
                              isPassed
                                ? 'bg-emerald-600 text-white'
                                : isNight
                                ? 'bg-[#1D2A38] border border-[#304458] text-[#F6F1E7] hover:border-emerald-400/50'
                                : 'bg-[#EFE9DB] border border-[#C8BFA8] text-[#14201B] hover:border-emerald-600/50'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>{isPassed ? 'پاس شده' : 'پاس کردم'}</span>
                          </button>
                        </div>
                      </div>

                      {offering && (
                        <div
                          className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] ${
                            isNight
                              ? 'bg-[#111923] border-[#243445]'
                              : 'bg-[#F7F3EA] border-[#DED5C3]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`font-bold flex items-center gap-1.5 ${textPrimary}`}>
                              <GraduationCap className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              <span className="truncate">{offering.professorName}</span>
                            </div>
                            <div className={`text-[10px] mt-0.5 flex items-center gap-1 ${textMuted}`}>
                              <Clock className="w-3 h-3 shrink-0 opacity-75" />
                              <span className="truncate">{offering.summaryText}</span>
                            </div>
                          </div>

                          {onOpenProfessorSchedule && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsElectivesSheetOpen(false);
                                onOpenProfessorSchedule(offering.professorId);
                              }}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-0.5 shrink-0 ${
                                isNight
                                  ? 'text-sky-300 hover:bg-sky-500/15'
                                  : 'text-sky-700 hover:bg-sky-500/10'
                              }`}
                            >
                              <span>جدول</span>
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* In-App Reset Confirmation Dialog */}
        {isResetConfirmOpen && (
          <div
            className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setIsResetConfirmOpen(false)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-label="تأیید بازنشانی چارت درسی"
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-sm rounded-2xl border p-4 shadow-2xl ${modalShellBg}`}
            >
              <h3 className={`text-sm font-black ${textPrimary}`}>
                بازنشانی پیشرفت چارت و سبد ترم بعد
              </h3>
              <p className={`text-xs leading-relaxed mt-1.5 ${textMuted}`}>
                تمام دروس علامت‌خورده و برنامه موقت ترم بعد پاک می‌شوند. آیا مطمئن هستید؟
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsResetConfirmOpen(false)}
                  className={`h-10 rounded-xl border text-xs font-bold transition-colors ${iconBtnClass}`}
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
                >
                  تأیید بازنشانی
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
