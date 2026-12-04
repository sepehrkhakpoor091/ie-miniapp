/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Faculty Weekly Schedule Directory (Student View)
 * Fully harmonized with Mini-App Dark/Light theme, uncluttered mobile-first professor cards,
 * compact auto-pruned mobile weekly timetable, deep-link support, and admin Vroom visibility toggle.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Professor, ProfessorSlotType, ThemeMode } from '../../types';
import { DEFAULT_PROFESSORS_13 } from '../../data/professorsData';
import {
  formatCourseBadge,
  getTehranTimeInfo,
  getVisibleScheduleDimensions,
  matchesProfessorSearch,
  normalizePersianText,
  parseScheduleCellSegments,
  resolveProfessorsOrDefault,
} from '../../utils/professors';
import { SectionMaintenanceBanner } from '../ui/SectionMaintenanceBanner';
import { playTick } from '../../utils/soundEngine';
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Clock,
  ExternalLink,
  FileText,
  GraduationCap,
  Search,
  Video,
  X,
} from 'lucide-react';

export const PROFESSORS_DATA: Professor[] = DEFAULT_PROFESSORS_13;

interface ProfessorsModalProps {
  isOpen: boolean;
  onClose: () => void;
  themeMode: ThemeMode;
  professors?: Professor[];
  professorsDirectoryEnabled?: boolean;
  showVroomButton?: boolean;
  initialProfessorId?: string | null;
  onClearInitialProfessor?: () => void;
}

function getSlotCellStyles(
  isNight: boolean
): Record<
  ProfessorSlotType,
  {
    container: string;
    label: string;
    dot: string;
  }
> {
  return {
    class: {
      container: isNight
        ? 'bg-sky-500/15 border-sky-400/35 text-sky-100'
        : 'bg-sky-500/10 border-sky-600/30 text-sky-950',
      label: 'کلاس درس',
      dot: 'bg-sky-500',
    },
    office: {
      container: isNight
        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-100'
        : 'bg-emerald-500/12 border-emerald-600/35 text-emerald-950',
      label: 'پاسخگویی حضوری',
      dot: 'bg-emerald-500',
    },
    thesis: {
      container: isNight
        ? 'bg-amber-500/15 border-amber-400/35 text-amber-100'
        : 'bg-amber-500/12 border-amber-600/35 text-amber-950',
      label: 'راهنمایی پایان‌نامه',
      dot: 'bg-amber-500',
    },
    research: {
      container: isNight
        ? 'bg-violet-500/12 border-violet-400/30 text-violet-100'
        : 'bg-violet-500/10 border-violet-600/25 text-violet-950',
      label: 'پژوهش و مطالعه',
      dot: 'bg-violet-500',
    },
    admin: {
      container: isNight
        ? 'bg-slate-400/12 border-slate-400/30 text-slate-200'
        : 'bg-stone-500/10 border-stone-500/25 text-stone-800',
      label: 'جلسات و اجرایی',
      dot: 'bg-slate-400',
    },
  };
}

export const ProfessorsModal: React.FC<ProfessorsModalProps> = ({
  isOpen,
  onClose,
  themeMode,
  professors,
  professorsDirectoryEnabled = true,
  showVroomButton = true,
  initialProfessorId = null,
  onClearInitialProfessor,
}) => {
  const isNight = themeMode === 'night';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProfessorId, setSelectedProfessorId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!isOpen) return;
    setNowTick(new Date());
    const timer = setInterval(() => setNowTick(new Date()), 60000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const safeProfessors = useMemo(
    () => resolveProfessorsOrDefault(professors),
    [professors]
  );

  // Resolve deep-link professor synchronously so there is zero flash of the list view
  const resolvedDeepLinkProfessorId = useMemo(() => {
    if (!initialProfessorId) return null;
    const rawTarget = String(initialProfessorId).trim();
    const targetNorm = normalizePersianText(rawTarget);
    const matched = safeProfessors.find(
      (p) =>
        p.id === rawTarget ||
        p.id === `prof-${rawTarget}` ||
        normalizePersianText(p.id) === targetNorm ||
        normalizePersianText(p.id).endsWith(`-${targetNorm}`) ||
        normalizePersianText(p.name) === targetNorm ||
        normalizePersianText(p.name).includes(targetNorm)
    );
    return matched ? matched.id : null;
  }, [initialProfessorId, safeProfessors]);

  useEffect(() => {
    if (isOpen && resolvedDeepLinkProfessorId) {
      setSelectedProfessorId(resolvedDeepLinkProfessorId);
    }
  }, [isOpen, resolvedDeepLinkProfessorId]);

  const activeSelectedProfessorId = selectedProfessorId ?? resolvedDeepLinkProfessorId;

  const handleClose = () => {
    playTick();
    setSelectedProfessorId(null);
    onClearInitialProfessor?.();
    onClose();
  };

  const tehranNow = useMemo(() => getTehranTimeInfo(nowTick), [nowTick]);

  const filteredProfessors = useMemo(() => {
    return safeProfessors.filter((prof) => matchesProfessorSearch(prof, searchQuery));
  }, [safeProfessors, searchQuery]);

  const selectedProfessor = useMemo(
    () => safeProfessors.find((prof) => prof.id === activeSelectedProfessorId) || null,
    [safeProfessors, activeSelectedProfessorId]
  );

  const visibleDimensions = useMemo(
    () => getVisibleScheduleDimensions(selectedProfessor?.schedule),
    [selectedProfessor]
  );

  const slotStyles = useMemo(() => getSlotCellStyles(isNight), [isNight]);

  if (!isOpen) return null;

  // Harmonized Mini-App theme tokens (matching RemindersModal, AnnouncementsDrawer & TactileCard)
  const shellClass = isNight
    ? 'bg-[#141C24] border-[#2C3E4C] text-[#F6F1E7]'
    : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]';

  const headerClass = isNight
    ? 'bg-[#101622] border-[#2C3E4C]'
    : 'bg-[#EFE9DB] border-[#C8BFA8]';

  const cardClass = isNight
    ? 'bg-[#1A2424] border-[#2C3E4C] hover:border-[#D4AB58]/60 text-[#F6F1E7] shadow-[0_4px_12px_rgba(0,0,0,0.28)]'
    : 'bg-[#FFFFFF] border-[#C8BFA8] hover:border-[#9C782E]/70 text-[#14201B] shadow-[0_4px_12px_rgba(0,0,0,0.06)]';

  const subtleBoxClass = isNight
    ? 'bg-[#101622] border-[#2C3E4C]'
    : 'bg-[#F4EFE3] border-[#C8BFA8]';

  const mutedTextClass = isNight ? 'text-[#A3C1AD]' : 'text-[#3D5249]';

  const inputClass = isNight
    ? 'bg-[#141C24] border-[#2C3E4C] focus:border-[#D4AB58] text-[#F6F1E7] placeholder:text-[#A3C1AD]/60'
    : 'bg-[#FFFFFF] border-[#C8BFA8] focus:border-[#9C782E] text-[#14201B] placeholder:text-[#3D5249]/60';

  const closeBtnClass = isNight
    ? 'bg-[#1A2424] border-[#2C3E4C] hover:bg-[#223034] text-[#F6F1E7]'
    : 'bg-[#FFFFFF] border-[#C8BFA8] hover:bg-[#EAE3D2] text-[#14201B]';

  const tableBorderClass = isNight ? 'border-[#2C3E4C]' : 'border-[#D8D0C1]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="برنامه حضور و کلاس‌های اساتید"
    >
      <div
        dir="rtl"
        className={`w-full h-full sm:h-[90vh] sm:max-h-[90vh] sm:max-w-4xl sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${shellClass}`}
      >
        {/* Compact Header */}
        <header className={`border-b shrink-0 ${headerClass}`}>
          {selectedProfessor ? (
            /* Single compact row for Professor Detail View */
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    playTick();
                    setSelectedProfessorId(null);
                    onClearInitialProfessor?.();
                  }}
                  className={`h-8 px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${closeBtnClass}`}
                  aria-label="بازگشت به لیست اساتید"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>اساتید</span>
                </button>
                <h2 className="text-xs sm:text-sm font-black leading-tight break-words">
                  {selectedProfessor.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${closeBtnClass}`}
                aria-label="بستن پنجره اساتید"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            /* Compact Title + Single-Line Search Bar for Professors List */
            <div className="px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-[#D4AB58]/20 border border-[#D4AB58]/40 text-[#D4AB58] flex items-center justify-center shrink-0">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm font-black truncate">
                    برنامه حضور و کلاس‌های اساتید
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${closeBtnClass}`}
                  aria-label="بستن پنجره اساتید"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {professorsDirectoryEnabled && (
                <div className="relative">
                  <Search
                    className={`w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTextClass}`}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجوی نام استاد، نام درس یا شماره کلاس (مثلاً A-12)..."
                    aria-label="جستجوی نام استاد یا نام درس"
                    className={`w-full h-9 pr-8.5 pl-8 rounded-xl border text-xs font-bold outline-none transition-colors ${inputClass}`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="پاک کردن جستجو"
                      className={`w-6 h-6 rounded-lg flex items-center justify-center absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                        isNight
                          ? 'hover:bg-white/10 text-[#A3C1AD]'
                          : 'hover:bg-black/10 text-[#3D5249]'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </header>

        {!professorsDirectoryEnabled ? (
          <div className="p-5">
            <SectionMaintenanceBanner
              themeMode={themeMode}
              sectionTitle="برنامه حضور و کلاس‌های اساتید"
            />
          </div>
        ) : selectedProfessor ? (
          /* ================================================================
             COMPACT MOBILE-FIRST PROFESSOR WEEKLY TIMETABLE VIEW
             ================================================================ */
          <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3 space-y-3">
            {/* Compact Office Hours + Optional Vroom Action Box */}
            <div
              className={`rounded-2xl border p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2.5 ${
                isNight
                  ? 'bg-emerald-500/10 border-emerald-400/35'
                  : 'bg-emerald-500/10 border-emerald-600/30'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    isNight ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                />
                <div className="min-w-0 leading-snug">
                  <div
                    className={`text-[10.5px] font-bold ${
                      isNight ? 'text-emerald-300' : 'text-emerald-800'
                    }`}
                  >
                    ساعات پاسخگویی حضوری
                  </div>
                  <div className="text-xs font-black mt-0.5 break-words">
                    {selectedProfessor.officeHours || 'طبق هماهنگی با استاد'}
                  </div>
                </div>
              </div>

              {showVroomButton && selectedProfessor.vroomUrl && (
                <a
                  href={selectedProfessor.vroomUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-black inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 shadow-sm whitespace-nowrap"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>ورود به Vroom</span>
                  <ExternalLink className="w-3 h-3 opacity-85" />
                </a>
              )}
            </div>

            {selectedProfessor.notes && (
              <div
                className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold flex items-start gap-1.5 ${subtleBoxClass} ${mutedTextClass}`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{selectedProfessor.notes}</span>
              </div>
            )}

            {/* Compact Weekly Timetable (Auto-pruned empty Thursday / 18-20) */}
            <div
              className={`rounded-2xl border overflow-hidden ${
                isNight
                  ? 'bg-[#1A2424] border-[#2C3E4C]'
                  : 'bg-[#FFFFFF] border-[#C8BFA8]'
              }`}
            >
              <div className="overflow-x-auto">
                <table className="w-max min-w-full border-collapse text-right">
                  <thead>
                    <tr
                      className={`border-b ${tableBorderClass} ${
                        isNight ? 'bg-[#101622]' : 'bg-[#EFE9DB]'
                      }`}
                    >
                      <th
                        className={`sticky right-0 z-20 border-l ${tableBorderClass} w-[54px] min-w-[54px] max-w-[54px] px-1 py-2 text-center text-[10.5px] font-black whitespace-nowrap ${
                          isNight ? 'bg-[#101622] text-[#D4AB58]' : 'bg-[#EFE9DB] text-[#14201B]'
                        }`}
                      >
                        روز
                      </th>
                      {visibleDimensions.visibleSlots.map((slot) => {
                        const isCurrentSlot = tehranNow.slotKey === slot.key;
                        return (
                          <th
                            key={slot.key}
                            className={`min-w-[104px] max-w-[120px] w-[110px] px-1.5 py-2 text-center text-[10.5px] font-black border-l ${tableBorderClass} last:border-l-0 tabular-nums whitespace-nowrap ${
                              isCurrentSlot
                                ? isNight
                                  ? 'bg-sky-500/20 text-sky-200'
                                  : 'bg-sky-500/15 text-sky-900'
                                : ''
                            }`}
                          >
                            {slot.labelFa}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className={`divide-y ${isNight ? 'divide-[#2C3E4C]' : 'divide-[#D8D0C1]'}`}>
                    {visibleDimensions.visibleDays.map((day) => {
                      const daySchedule = selectedProfessor.schedule?.[day] || {};
                      const isToday = tehranNow.dayKey === day;

                      return (
                        <tr key={day} className="h-auto">
                          <th
                            scope="row"
                            className={`sticky right-0 z-10 border-l ${tableBorderClass} w-[54px] min-w-[54px] max-w-[54px] px-1 py-1.5 text-[11px] font-bold text-center align-middle whitespace-nowrap ${
                              isToday
                                ? isNight
                                  ? 'bg-[#163042] text-sky-200'
                                  : 'bg-[#DCEEFB] text-sky-900'
                                : isNight
                                ? 'bg-[#151E28] text-[#F6F1E7]'
                                : 'bg-[#EFE9DB] text-[#14201B]'
                            }`}
                          >
                            <div className="leading-tight">{day}</div>
                            {isToday && (
                              <div
                                className={`text-[9px] font-black mt-0.5 ${
                                  isNight ? 'text-sky-300' : 'text-sky-700'
                                }`}
                              >
                                امروز
                              </div>
                            )}
                          </th>

                          {visibleDimensions.visibleSlots.map((slot) => {
                            const cell = daySchedule[slot.key];
                            const isActiveCell = isToday && tehranNow.slotKey === slot.key;

                            if (!cell || !cell.text.trim()) {
                              return (
                                <td
                                  key={slot.key}
                                  className={`min-w-[104px] max-w-[120px] w-[110px] p-1 border-l ${tableBorderClass} last:border-l-0 align-middle text-center h-auto ${
                                    isActiveCell ? 'bg-sky-500/10' : ''
                                  }`}
                                >
                                  <span
                                    className={`text-[10px] select-none ${
                                      isNight ? 'text-[#F6F1E7]/20' : 'text-[#14201B]/25'
                                    }`}
                                  >
                                    —
                                  </span>
                                </td>
                              );
                            }

                            const style = slotStyles[cell.type] || slotStyles.research;
                            const segments = parseScheduleCellSegments(cell.text, cell.type);

                            return (
                              <td
                                key={slot.key}
                                className={`min-w-[104px] max-w-[120px] w-[110px] p-1 border-l ${tableBorderClass} last:border-l-0 align-top h-auto ${
                                  isActiveCell ? 'bg-sky-500/10' : ''
                                }`}
                              >
                                <div
                                  className={`rounded-lg border p-1.5 h-auto space-y-1 ${style.container} ${
                                    isActiveCell ? 'ring-1 ring-sky-400' : ''
                                  }`}
                                >
                                  {segments.map((seg, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className={
                                        sIdx > 0
                                          ? 'pt-1 border-t border-current/15 space-y-1'
                                          : 'space-y-1'
                                      }
                                    >
                                      <p className="text-[10.5px] font-bold leading-snug break-words">
                                        {seg.cleanText}
                                      </p>

                                      {(seg.roomCode || seg.parityLabel || seg.timeHint) && (
                                        <div className="flex flex-wrap items-center gap-1">
                                          {seg.roomCode && (
                                            <span
                                              dir="ltr"
                                              className={`inline-flex items-center px-1 py-0.5 rounded border text-[9.5px] font-black font-mono tabular-nums leading-none ${
                                                isNight
                                                  ? 'bg-black/30 border-sky-300/35 text-sky-200'
                                                  : 'bg-white/80 border-sky-600/30 text-sky-900'
                                              }`}
                                            >
                                              {seg.roomCode}
                                            </span>
                                          )}
                                          {seg.parityLabel && (
                                            <span
                                              className={`inline-flex items-center px-1 py-0.5 rounded text-[9.5px] font-extrabold leading-none ${
                                                seg.parity === 'even'
                                                  ? isNight
                                                    ? 'bg-indigo-400/20 text-indigo-200'
                                                    : 'bg-indigo-500/15 text-indigo-900'
                                                  : isNight
                                                  ? 'bg-teal-400/20 text-teal-200'
                                                  : 'bg-teal-500/15 text-teal-900'
                                              }`}
                                            >
                                              {seg.parityLabel}
                                            </span>
                                          )}
                                          {seg.timeHint && (
                                            <span
                                              className={`inline-flex items-center px-1 py-0.5 rounded text-[9.5px] font-bold leading-none ${
                                                isNight
                                                  ? 'bg-white/10 text-[#F6F1E7]'
                                                  : 'bg-black/10 text-[#14201B]'
                                              }`}
                                            >
                                              {seg.timeHint}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Compact Theme-Aware Color Legend */}
              <div
                className={`px-3 py-2 border-t ${tableBorderClass} flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[10.5px] font-bold ${
                  isNight ? 'bg-[#101622] text-[#A3C1AD]' : 'bg-[#EFE9DB] text-[#3D5249]'
                }`}
              >
                {(
                  ['class', 'office', 'thesis', 'research', 'admin'] as ProfessorSlotType[]
                ).map((typeKey) => (
                  <span key={typeKey} className="inline-flex items-center gap-1">
                    <span
                      className={`w-2 h-2 rounded-sm ${slotStyles[typeKey].dot}`}
                      aria-hidden="true"
                    />
                    <span>{slotStyles[typeKey].label}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ================================================================
             CLEAN, UNCLUTTERED PROFESSORS LIST VIEW (MOBILE-FIRST)
             ================================================================ */
          <div className="flex-1 overflow-y-auto p-3 sm:p-4">
            {filteredProfessors.length === 0 ? (
              <div
                className={`rounded-2xl border p-8 text-center space-y-2 max-w-md mx-auto mt-4 ${cardClass}`}
              >
                <Search className={`w-7 h-7 mx-auto opacity-45 ${mutedTextClass}`} />
                <p className="text-xs sm:text-sm font-black">
                  استادی با این عبارت یافت نشد
                </p>
                <p className={`text-[11px] font-bold ${mutedTextClass}`}>
                  نام استاد، نام درس یا شماره کلاس (مثل A-12) را جستجو کنید.
                </p>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-2 h-9 px-4 rounded-xl bg-[#D4AB58] hover:bg-[#DDB669] text-[#14201B] text-xs font-black cursor-pointer"
                  >
                    پاک کردن جستجو
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
                {filteredProfessors.map((prof) => {
                  const courseBadges = (prof.classes || []).map(formatCourseBadge);
                  const canShowVroomTag = showVroomButton && Boolean(prof.vroomUrl);

                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => {
                        playTick();
                        setSelectedProfessorId(prof.id);
                      }}
                      className={`group w-full text-right rounded-2xl border p-3.5 transition-all flex flex-col justify-between gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AB58] ${cardClass}`}
                    >
                      <div className="space-y-2 w-full">
                        {/* Full Professor Name — No Bulky Avatar, No Truncation */}
                        <h3 className="text-sm font-black leading-snug break-words">
                          {prof.name}
                        </h3>

                        {/* Clear Office Hours Line */}
                        <div className="flex items-start gap-1.5 text-[11.5px] leading-relaxed">
                          <Clock
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                              isNight ? 'text-emerald-400' : 'text-emerald-700'
                            }`}
                          />
                          <div className="min-w-0">
                            <span
                              className={`font-extrabold ${
                                isNight ? 'text-emerald-300' : 'text-emerald-800'
                              }`}
                            >
                              پاسخگویی حضوری:{' '}
                            </span>
                            <span className="font-bold">
                              {prof.officeHours || 'طبق هماهنگی'}
                            </span>
                          </div>
                        </div>

                        {/* Compact Course + Room Badges */}
                        {courseBadges.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {courseBadges.map((badge, idx) => (
                              <span
                                key={idx}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10.5px] font-bold leading-snug ${
                                  isNight
                                    ? 'bg-sky-500/10 border-sky-400/25 text-sky-100'
                                    : 'bg-sky-500/10 border-sky-600/25 text-sky-950'
                                }`}
                              >
                                <span>{badge.title}</span>
                                {badge.room && (
                                  <>
                                    <span className="opacity-50" aria-hidden="true">
                                      ·
                                    </span>
                                    <span
                                      dir="ltr"
                                      className={`font-mono font-black tabular-nums ${
                                        isNight ? 'text-sky-300' : 'text-sky-800'
                                      }`}
                                    >
                                      {badge.room}
                                    </span>
                                  </>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Compact Card Footer */}
                      <div
                        className={`w-full pt-2 border-t flex items-center justify-between gap-2 text-[11px] ${
                          isNight ? 'border-[#2C3E4C]' : 'border-[#E5DEC9]'
                        }`}
                      >
                        <div>
                          {canShowVroomTag && (
                            <span
                              className={`inline-flex items-center gap-1 text-[10.5px] font-extrabold ${
                                isNight ? 'text-sky-300' : 'text-sky-700'
                              }`}
                            >
                              <Video className="w-3 h-3" />
                              <span>دارای اتاق Vroom</span>
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 font-black group-hover:-translate-x-0.5 transition-transform whitespace-nowrap ${
                            isNight ? 'text-[#D4AB58]' : 'text-[#9C782E]'
                          }`}
                        >
                          <span>مشاهده جدول هفتگی</span>
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
