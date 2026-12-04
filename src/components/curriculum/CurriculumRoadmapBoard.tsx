/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Interactive 8-Term Visual Curriculum Roadmap (SVG Cubic Bezier Dependency Engine)
 * + Compact Zoom Controls, One-Click Pass Entire Term, Professor Offering Link,
 * and Non-Blocking Bottom Action Bar.
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ThemeMode } from '../../types';
import {
  CATEGORY_LABELS_FA,
  CurriculumCourseCategory,
  OfficialCourse,
  TERM_COURSES_1399,
  TERM_ELECTIVE_PLACEHOLDERS,
  TERM_EXPECTED_UNITS,
} from '../../data/curriculumData';
import {
  CourseStatusEvaluation,
  evaluateCourseStatus,
  formatTermLabelFa,
  getCourseById,
} from '../../utils/curriculumEngine';
import {
  CourseGraphEdge,
  getCourseRelationGraph,
  ProfessorCourseOffering,
} from '../../utils/curriculumPlanner';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  CheckCheck,
  ChevronLeft,
  GraduationCap,
  Layers,
  Lock,
  Package,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface CurriculumRoadmapBoardProps {
  themeMode: ThemeMode;
  passedCourseIds: string[];
  basketIds: string[];
  selectedCourseId: string | null;
  onSelectCourse: (courseId: string | null) => void;
  onTogglePassed: (course: OfficialCourse) => void;
  onToggleTermPassed: (term: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8) => void;
  onToggleBasket: (course: OfficialCourse) => void;
  onOpenElectivesSheet: () => void;
  onOpenProfessorSchedule?: (professorId: string) => void;
  offeringsMap: Map<string, ProfessorCourseOffering[]>;
  electivePassedUnits: number;
  electiveRequiredUnits: number;
}

const TERM_NUMBERS: (1 | 2 | 3 | 4 | 5 | 6 | 7 | 8)[] = [1, 2, 3, 4, 5, 6, 7, 8];
const ZOOM_LEVELS = [0.75, 1, 1.15] as const;

interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ComputedSvgPath {
  id: string;
  d: string;
  kind: CourseGraphEdge['kind'];
}

function toFaDigits(val: string | number): string {
  return String(val).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function getCategoryBarColor(category: CurriculumCourseCategory): string {
  switch (category) {
    case 'basic':
      return '#10B981'; // Emerald
    case 'general':
      return '#F59E0B'; // Amber
    case 'specialized':
      return '#0EA5E9'; // Sky Blue
    case 'elective':
      return '#8B5CF6'; // Violet
    case 'internship':
      return '#F97316'; // Orange
  }
}

function getCategoryTextTone(category: CurriculumCourseCategory, isNight: boolean): string {
  switch (category) {
    case 'basic':
      return isNight ? 'text-emerald-300' : 'text-emerald-700';
    case 'general':
      return isNight ? 'text-amber-300' : 'text-amber-700';
    case 'specialized':
      return isNight ? 'text-sky-300' : 'text-sky-700';
    case 'elective':
      return isNight ? 'text-violet-300' : 'text-violet-700';
    case 'internship':
      return isNight ? 'text-orange-300' : 'text-orange-700';
  }
}

export const CurriculumRoadmapBoard: React.FC<CurriculumRoadmapBoardProps> = ({
  themeMode,
  passedCourseIds,
  basketIds,
  selectedCourseId,
  onSelectCourse,
  onTogglePassed,
  onToggleTermPassed,
  onToggleBasket,
  onOpenElectivesSheet,
  onOpenProfessorSchedule,
  offeringsMap,
  electivePassedUnits,
  electiveRequiredUnits,
}) => {
  const isNight = themeMode === 'night';
  const [zoom, setZoom] = useState<(typeof ZOOM_LEVELS)[number]>(1);
  const [boardNaturalSize, setBoardNaturalSize] = useState<{ w: number; h: number }>({
    w: 1560,
    h: 640,
  });
  const [svgPaths, setSvgPaths] = useState<ComputedSvgPath[]>([]);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const boardInnerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const passedSet = useMemo(() => new Set(passedCourseIds), [passedCourseIds]);
  const basketSet = useMemo(() => new Set(basketIds), [basketIds]);

  const coursesByTerm = useMemo(() => {
    const map: Record<number, OfficialCourse[]> = {
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
      7: [],
      8: [],
    };
    let internshipCourse: OfficialCourse | null = null;
    for (const c of TERM_COURSES_1399) {
      if (typeof c.term === 'number') {
        map[c.term].push(c);
      } else if (c.term === 'internship') {
        internshipCourse = c;
      }
    }
    return { map, internshipCourse };
  }, []);

  const relationGraph = useMemo(
    () => (selectedCourseId ? getCourseRelationGraph(selectedCourseId) : null),
    [selectedCourseId]
  );

  const selectedCourse = useMemo(
    () => (selectedCourseId ? getCourseById(selectedCourseId) || null : null),
    [selectedCourseId]
  );

  const selectedEval: CourseStatusEvaluation | null = useMemo(() => {
    if (!selectedCourse) return null;
    return evaluateCourseStatus(selectedCourse, passedSet, basketSet);
  }, [selectedCourse, passedSet, basketSet]);

  const selectedOfferings = useMemo(() => {
    if (!selectedCourse) return [];
    return offeringsMap.get(selectedCourse.id) || [];
  }, [selectedCourse, offeringsMap]);

  // Measure unscaled board geometry and compute accurate SVG cubic Bezier paths
  const recomputeSvgOverlay = useCallback(() => {
    const inner = boardInnerRef.current;
    if (!inner) return;

    const innerRect = inner.getBoundingClientRect();
    const naturalW = Math.max(inner.scrollWidth, Math.round(innerRect.width / zoom));
    const naturalH = Math.max(inner.scrollHeight, Math.round(innerRect.height / zoom));

    setBoardNaturalSize((prev) =>
      Math.abs(prev.w - naturalW) > 1 || Math.abs(prev.h - naturalH) > 1
        ? { w: naturalW, h: naturalH }
        : prev
    );

    if (!relationGraph || relationGraph.edges.length === 0) {
      setSvgPaths([]);
      return;
    }

    const rects: Record<string, CardRect> = {};
    for (const id of relationGraph.relatedIds) {
      const el = cardRefs.current[id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      rects[id] = {
        x: (r.left - innerRect.left) / zoom,
        y: (r.top - innerRect.top) / zoom,
        w: r.width / zoom,
        h: r.height / zoom,
      };
    }

    const paths: ComputedSvgPath[] = [];
    for (const edge of relationGraph.edges) {
      const src = rects[edge.from];
      const dst = rects[edge.to];
      if (!src || !dst) continue;

      const sameColumn = Math.abs(src.x - dst.x) < 24;
      let d = '';

      if (sameColumn) {
        // Bow gently on the left edge when two connected courses are in the same term column
        const x1 = src.x + 2;
        const y1 = src.y + src.h * 0.5;
        const x2 = dst.x + 2;
        const y2 = dst.y + dst.h * 0.5;
        const bulge = 26;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 - bulge).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - bulge).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else if (src.x > dst.x) {
        // RTL normal progression: source is to the right (earlier term), destination is to the left (later term)
        const x1 = src.x;
        const y1 = src.y + src.h * 0.5;
        const x2 = dst.x + dst.w;
        const y2 = dst.y + dst.h * 0.5;
        const span = Math.abs(x1 - x2);
        const dx = Math.max(34, Math.min(115, span * 0.44));
        // If skipping one or more columns on nearly the same row, arch gently over intermediate cards
        const arch = span > 140 && Math.abs(y1 - y2) < 48 ? -42 : 0;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 - dx).toFixed(1)} ${(y1 + arch).toFixed(1)}, ${(x2 + dx).toFixed(1)} ${(y2 + arch).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else {
        // Left-to-right edge
        const x1 = src.x + src.w;
        const y1 = src.y + src.h * 0.5;
        const x2 = dst.x;
        const y2 = dst.y + dst.h * 0.5;
        const span = Math.abs(x2 - x1);
        const dx = Math.max(34, Math.min(115, span * 0.44));
        const arch = span > 140 && Math.abs(y1 - y2) < 48 ? -42 : 0;
        d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${(y1 + arch).toFixed(1)}, ${(x2 - dx).toFixed(1)} ${(y2 + arch).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      }

      paths.push({
        id: `${edge.from}-${edge.to}-${edge.kind}`,
        d,
        kind: edge.kind,
      });
    }

    setSvgPaths(paths);
  }, [relationGraph, zoom]);

  useLayoutEffect(() => {
    recomputeSvgOverlay();
  }, [recomputeSvgOverlay, passedCourseIds, basketIds]);

  useEffect(() => {
    const handleResize = () => recomputeSvgOverlay();
    window.addEventListener('resize', handleResize);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && boardInnerRef.current) {
      observer = new ResizeObserver(() => recomputeSvgOverlay());
      observer.observe(boardInnerRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [recomputeSvgOverlay]);

  // Smoothly scroll focused course into view when jumping via chips or search
  const focusCourseAndScroll = useCallback(
    (courseId: string) => {
      onSelectCourse(courseId);
      requestAnimationFrame(() => {
        const el = cardRefs.current[courseId];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
      });
    },
    [onSelectCourse]
  );

  // When selectedCourseId changes externally (e.g. from search bar), scroll card into view
  useEffect(() => {
    if (!selectedCourseId) return;
    const el = cardRefs.current[selectedCourseId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [selectedCourseId]);

  // Theme tokens matching the mini-app palette strictly
  const canvasBg = isNight ? 'bg-[#0E141D]' : 'bg-[#F5F0E4]';
  const columnBg = isNight
    ? 'bg-[#141D28]/90 border-[#263646]'
    : 'bg-[#FAF7F0] border-[#D8CEBA]';
  const columnHeaderBg = isNight
    ? 'bg-[#192432] border-[#263646]'
    : 'bg-[#EFE9DB] border-[#D8CEBA]';
  const cardBaseBg = isNight
    ? 'bg-[#17212D] border-[#2A3B4C] text-[#F6F1E7] hover:border-[#D4AB58]/55'
    : 'bg-[#FFFFFF] border-[#D5CCB8] text-[#14201B] hover:border-[#9C782E]/60';
  const textPrimary = isNight ? 'text-[#F6F1E7]' : 'text-[#14201B]';
  const textMuted = isNight ? 'text-[#9CB0C0]' : 'text-[#5C665F]';
  const barSurface = isNight
    ? 'bg-[#141C24]/95 border-[#2C3E4C]'
    : 'bg-[#FAF7F0]/95 border-[#C8BFA8]';

  const renderCourseNode = (course: OfficialCourse) => {
    const evalRes = evaluateCourseStatus(course, passedSet, basketSet);
    const isSelected = selectedCourseId === course.id;
    const isPassed = evalRes.isPassed;
    const isLocked = evalRes.status === 'locked';
    const isInBasket = basketSet.has(course.id);
    const hasOffering = (offeringsMap.get(course.id)?.length || 0) > 0;

    const isDimmed = Boolean(relationGraph && !relationGraph.relatedIds.has(course.id));
    const isDirectPrereq = Boolean(relationGraph?.directPrereqIds.includes(course.id));
    const isAncestorPrereq = Boolean(
      relationGraph?.ancestorPrereqIds.includes(course.id) && !isDirectPrereq
    );
    const isCoreq = Boolean(relationGraph?.coreqIds.includes(course.id));
    const isPostreq = Boolean(relationGraph?.postreqIds.includes(course.id));

    let ringClass = '';
    if (isSelected) {
      ringClass = isNight
        ? 'ring-2 ring-[#D4AB58] border-[#D4AB58] shadow-lg shadow-[#D4AB58]/15 z-20'
        : 'ring-2 ring-[#9C782E] border-[#9C782E] shadow-lg shadow-[#9C782E]/15 z-20';
    } else if (isDirectPrereq) {
      ringClass = 'ring-2 ring-orange-500/90 border-orange-500/80 z-10';
    } else if (isAncestorPrereq) {
      ringClass = 'ring-1 ring-orange-400/70 border-orange-400/60 z-10';
    } else if (isCoreq) {
      ringClass = 'ring-2 ring-purple-500/85 border-purple-500/80 z-10';
    } else if (isPostreq) {
      ringClass = 'ring-2 ring-emerald-500/85 border-emerald-500/80 z-10';
    }

    const passedStyle = isPassed
      ? isNight
        ? 'bg-emerald-950/35 border-emerald-500/45 text-[#E8F6EE]'
        : 'bg-emerald-50/85 border-emerald-600/40 text-[#113122]'
      : cardBaseBg;

    return (
      <button
        key={course.id}
        ref={(el) => {
          cardRefs.current[course.id] = el;
        }}
        type="button"
        data-course-id={course.id}
        onClick={(e) => {
          e.stopPropagation();
          onSelectCourse(isSelected ? null : course.id);
        }}
        className={`relative w-full text-right rounded-xl border overflow-hidden transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AB58] ${passedStyle} ${ringClass} ${
          isDimmed ? 'opacity-30' : 'opacity-100'
        }`}
      >
        {/* Top delicate category indicator strip */}
        <div
          className="h-[3px] w-full"
          style={{ backgroundColor: getCategoryBarColor(course.category) }}
        />

        <div className="px-2.5 py-2 min-h-[60px] flex flex-col justify-between gap-1.5">
          <div className="flex items-start justify-between gap-1.5">
            <span
              className={`text-[11px] font-bold leading-[1.45] line-clamp-2 ${
                isPassed ? (isNight ? 'text-emerald-100' : 'text-emerald-950') : textPrimary
              }`}
            >
              {course.title}
            </span>

            {/* Subtle top-left state marker — zero checklist checkbox clutter */}
            <span className="shrink-0 mt-0.5 flex items-center gap-1">
              {isPassed ? (
                <span
                  aria-label="پاس‌شده"
                  className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center"
                >
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              ) : isLocked ? (
                <Lock
                  aria-label="قفل"
                  className={`w-3.5 h-3.5 ${isNight ? 'text-slate-500' : 'text-stone-400'}`}
                />
              ) : null}
            </span>
          </div>

          {/* Unboxed quiet metadata footer */}
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <span className={`font-semibold tabular-nums ${textMuted}`}>
              {toFaDigits(course.units)} واحد
              <span className="mx-1 opacity-45">|</span>
              <span className={getCategoryTextTone(course.category, isNight)}>
                {CATEGORY_LABELS_FA[course.category]}
              </span>
            </span>

            <span className="flex items-center gap-1 shrink-0">
              {isInBasket && (
                <span
                  title="در برنامه ترم بعد"
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                    isNight
                      ? 'bg-[#D4AB58]/20 text-[#F6D58B]'
                      : 'bg-[#9C782E]/15 text-[#7A5B1C]'
                  }`}
                >
                  سبد
                </span>
              )}
              {hasOffering && !isPassed && (
                <span
                  title="ارائه‌شده در نیمسال جاری"
                  className={`text-[9px] font-bold ${
                    isNight ? 'text-sky-300/90' : 'text-sky-700'
                  }`}
                >
                  ارائه
                </span>
              )}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className={`relative flex-1 flex flex-col min-h-0 overflow-hidden ${canvasBg}`}>
      {/* Compact Toolbar: Zoom + Electives Quick Button + Category Key */}
      <div
        className={`shrink-0 px-3 py-1.5 border-b flex items-center justify-between gap-2 overflow-x-auto ${
          isNight ? 'bg-[#121923] border-[#243242]' : 'bg-[#F3EDE0] border-[#D8CEBA]'
        }`}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className={`inline-flex items-center rounded-lg border p-0.5 ${
              isNight ? 'bg-[#18222F] border-[#2B3C4E]' : 'bg-[#FAF7F0] border-[#CFC4AE]'
            }`}
            role="group"
            aria-label="بزرگ‌نمایی نقشه چارت"
          >
            <span className={`px-1.5 ${textMuted}`} aria-hidden="true">
              {zoom < 1 ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
            </span>
            {ZOOM_LEVELS.map((level) => {
              const active = zoom === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setZoom(level)}
                  className={`px-2 py-1 text-[10px] font-bold rounded-md tabular-nums transition-colors whitespace-nowrap ${
                    active
                      ? isNight
                        ? 'bg-[#D4AB58] text-[#101622]'
                        : 'bg-[#9C782E] text-white'
                      : `${textMuted} hover:opacity-100`
                  }`}
                >
                  {toFaDigits(Math.round(level * 100))}٪
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenElectivesSheet}
            className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              isNight
                ? 'bg-violet-500/15 border-violet-400/35 text-violet-200 hover:bg-violet-500/25'
                : 'bg-violet-500/10 border-violet-500/30 text-violet-900 hover:bg-violet-500/20'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span>۱۶ درس اختیاری مصوب</span>
            <span className="opacity-75 tabular-nums" dir="ltr">
              ({toFaDigits(electivePassedUnits)}/{toFaDigits(electiveRequiredUnits)})
            </span>
          </button>
        </div>

        {/* Quiet color key (unboxed, clean typography) */}
        <div className="hidden sm:flex items-center gap-2.5 text-[10px] shrink-0">
          {(['basic', 'general', 'specialized', 'elective', 'internship'] as CurriculumCourseCategory[]).map(
            (cat) => (
              <span key={cat} className={`flex items-center gap-1 whitespace-nowrap ${textMuted}`}>
                <span
                  className="w-2.5 h-1 rounded-full shrink-0"
                  style={{ backgroundColor: getCategoryBarColor(cat) }}
                />
                <span>{CATEGORY_LABELS_FA[cat]}</span>
              </span>
            )
          )}
        </div>
      </div>

      {/* Scrollable 8-Term + Internship Visual Canvas */}
      <div
        ref={scrollContainerRef}
        onClick={() => {
          if (selectedCourseId) onSelectCourse(null);
        }}
        className="relative flex-1 overflow-auto p-3 sm:p-4 cursor-grab active:cursor-grabbing"
        data-testid="curriculum-roadmap-scroll"
      >
        {/* Scaled Spacer ensuring exact scrollbars across 75%, 100%, 115% zoom in RTL */}
        <div
          className="relative mx-auto"
          style={{
            width: `${Math.ceil(boardNaturalSize.w * zoom)}px`,
            height: `${Math.ceil(boardNaturalSize.h * zoom)}px`,
            minWidth: `${Math.ceil(boardNaturalSize.w * zoom)}px`,
          }}
        >
          <div
            ref={boardInnerRef}
            className="absolute top-0 right-0 flex items-start gap-3.5 pb-6"
            style={{
              width: 'max-content',
              transform: `scale(${zoom})`,
              transformOrigin: 'top right',
            }}
          >
            {/* Interactive SVG Arrow Overlay (Only visible when a course is selected) */}
            {relationGraph && svgPaths.length > 0 && (
              <svg
                width={boardNaturalSize.w}
                height={boardNaturalSize.h}
                viewBox={`0 0 ${boardNaturalSize.w} ${boardNaturalSize.h}`}
                className="pointer-events-none absolute inset-0 z-30 overflow-visible"
                data-testid="curriculum-roadmap-svg"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="arrow-prereq"
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill={isNight ? '#FB923C' : '#EA580C'} />
                  </marker>
                  <marker
                    id="arrow-prereq-chain"
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill={isNight ? '#FDBA74' : '#F97316'} />
                  </marker>
                  <marker
                    id="arrow-postreq"
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill={isNight ? '#34D399' : '#059669'} />
                  </marker>
                  <marker
                    id="dot-coreq"
                    viewBox="0 0 8 8"
                    refX="4"
                    refY="4"
                    markerWidth="5"
                    markerHeight="5"
                  >
                    <circle cx="4" cy="4" r="3" fill={isNight ? '#C084FC' : '#9333EA'} />
                  </marker>
                </defs>

                {svgPaths.map((p) => {
                  if (p.kind === 'prereq') {
                    return (
                      <path
                        key={p.id}
                        d={p.d}
                        fill="none"
                        stroke={isNight ? '#FB923C' : '#EA580C'}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        markerEnd="url(#arrow-prereq)"
                        className="roadmap-arrow-animated"
                      />
                    );
                  }
                  if (p.kind === 'prereq-chain') {
                    return (
                      <path
                        key={p.id}
                        d={p.d}
                        fill="none"
                        stroke={isNight ? '#FDBA74' : '#F97316'}
                        strokeOpacity={0.72}
                        strokeWidth={1.8}
                        strokeLinecap="round"
                        markerEnd="url(#arrow-prereq-chain)"
                      />
                    );
                  }
                  if (p.kind === 'coreq') {
                    return (
                      <path
                        key={p.id}
                        d={p.d}
                        fill="none"
                        stroke={isNight ? '#C084FC' : '#9333EA'}
                        strokeWidth={2.2}
                        strokeDasharray="5 4"
                        strokeLinecap="round"
                        markerStart="url(#dot-coreq)"
                        markerEnd="url(#dot-coreq)"
                      />
                    );
                  }
                  return (
                    <path
                      key={p.id}
                      d={p.d}
                      fill="none"
                      stroke={isNight ? '#34D399' : '#059669'}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      markerEnd="url(#arrow-postreq)"
                      className="roadmap-arrow-animated"
                    />
                  );
                })}
              </svg>
            )}

            {/* 8 Term Columns (Right to Left: Term 1 -> Term 8) */}
            {TERM_NUMBERS.map((termNum) => {
              const termCourses = coursesByTerm.map[termNum] || [];
              const passedInTerm = termCourses.filter((c) => passedSet.has(c.id)).length;
              const allPassedInTerm =
                termCourses.length > 0 && passedInTerm === termCourses.length;
              const electiveSlot =
                termNum === 7 || termNum === 8 ? TERM_ELECTIVE_PLACEHOLDERS[termNum] : null;

              return (
                <section
                  key={termNum}
                  aria-label={`ترم ${toFaDigits(termNum)}`}
                  className={`w-[158px] shrink-0 rounded-2xl border flex flex-col overflow-hidden ${columnBg}`}
                >
                  {/* Column Header + One-Click Pass Entire Term */}
                  <div
                    className={`px-2.5 py-2 border-b flex items-center justify-between gap-1.5 ${columnHeaderBg}`}
                  >
                    <div className="min-w-0">
                      <div className={`text-[12px] font-black leading-tight ${textPrimary}`}>
                        ترم {toFaDigits(termNum)}
                      </div>
                      <div className={`text-[10px] tabular-nums mt-0.5 ${textMuted}`}>
                        {toFaDigits(TERM_EXPECTED_UNITS[termNum])} واحد
                        <span className="mx-1 opacity-45">|</span>
                        {toFaDigits(passedInTerm)}/{toFaDigits(termCourses.length)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTermPassed(termNum);
                      }}
                      title={
                        allPassedInTerm
                          ? `لغو پاس شدن کل ترم ${toFaDigits(termNum)}`
                          : `پاس کردن کل ترم ${toFaDigits(termNum)}`
                      }
                      aria-label={
                        allPassedInTerm
                          ? `لغو پاس شدن کل ترم ${toFaDigits(termNum)}`
                          : `پاس کردن کل ترم ${toFaDigits(termNum)}`
                      }
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                        allPassedInTerm
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : isNight
                          ? 'bg-[#131C26] border-[#2E4154] text-[#9CB0C0] hover:text-emerald-300 hover:border-emerald-400/50'
                          : 'bg-[#FAF7F0] border-[#CFC4AE] text-[#5C665F] hover:text-emerald-700 hover:border-emerald-500/50'
                      }`}
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Course Cards Stack */}
                  <div className="p-2 flex flex-col gap-2">
                    {termCourses.map((course) => renderCourseNode(course))}

                    {electiveSlot && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenElectivesSheet();
                        }}
                        className={`w-full text-right rounded-xl border border-dashed px-2.5 py-2 transition-colors ${
                          isNight
                            ? 'border-violet-400/40 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20'
                            : 'border-violet-500/40 bg-violet-500/8 text-violet-900 hover:bg-violet-500/15'
                        } ${relationGraph ? 'opacity-30' : 'opacity-100'}`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10.5px] font-bold">
                          <span>+ {toFaDigits(electiveSlot.units)} واحد اختیاری</span>
                          <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                        </div>
                        <div className="text-[9.5px] opacity-80 mt-0.5">
                          انتخاب از ۱۶ درس مصوب
                        </div>
                      </button>
                    )}
                  </div>
                </section>
              );
            })}

            {/* 9th Column: Internship & Approved Electives Gateway */}
            <section
              aria-label="کارآموزی و دروس اختیاری"
              className={`w-[162px] shrink-0 rounded-2xl border flex flex-col overflow-hidden ${columnBg}`}
            >
              <div className={`px-2.5 py-2 border-b ${columnHeaderBg}`}>
                <div className={`text-[12px] font-black leading-tight ${textPrimary}`}>
                  کارآموزی و اختیاری
                </div>
                <div className={`text-[10px] tabular-nums mt-0.5 ${textMuted}`}>
                  سال سوم به بعد
                </div>
              </div>
              <div className="p-2 flex flex-col gap-2">
                {coursesByTerm.internshipCourse &&
                  renderCourseNode(coursesByTerm.internshipCourse)}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenElectivesSheet();
                  }}
                  className={`w-full text-right rounded-xl border p-2.5 transition-colors ${
                    isNight
                      ? 'bg-violet-500/12 border-violet-400/35 text-violet-100 hover:bg-violet-500/20'
                      : 'bg-violet-50/90 border-violet-400/40 text-violet-950 hover:bg-violet-100/80'
                  } ${relationGraph ? 'opacity-35' : 'opacity-100'}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-black">۱۶ درس اختیاری مصوب</span>
                    <Layers className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  </div>
                  <div className="text-[10px] opacity-80 mt-1 tabular-nums">
                    {toFaDigits(electivePassedUnits)} از {toFaDigits(electiveRequiredUnits)} واحد
                    گذرانده‌شده
                  </div>
                  <div className="mt-2 h-1.5 rounded-full overflow-hidden bg-black/15">
                    <div
                      className="h-full rounded-full bg-violet-500 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((electivePassedUnits / electiveRequiredUnits) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Compact Floating Arrow Legend (only shown while a course is selected) */}
        {relationGraph && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`sticky bottom-2 right-2 w-fit z-40 px-2.5 py-1.5 rounded-xl border backdrop-blur-md shadow-md flex items-center gap-3 text-[10px] font-bold ${barSurface}`}
          >
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 rounded-full bg-orange-500" />
              <span className={isNight ? 'text-orange-300' : 'text-orange-700'}>پیش‌نیاز</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-purple-500" />
              <span className={isNight ? 'text-purple-300' : 'text-purple-700'}>هم‌نیاز</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 rounded-full bg-emerald-500" />
              <span className={isNight ? 'text-emerald-300' : 'text-emerald-700'}>پس‌نیاز</span>
            </span>
          </div>
        )}
      </div>

      {/* Non-Blocking Smart Bottom Action Bar (appears when any course is selected) */}
      {selectedCourse && selectedEval && relationGraph && (
        <div
          role="region"
          aria-label="پنل جزئیات و عملیات درس انتخاب‌شده"
          onClick={(e) => e.stopPropagation()}
          className={`shrink-0 border-t px-3 sm:px-4 py-2.5 backdrop-blur-md shadow-[0_-8px_24px_rgba(0,0,0,0.18)] z-40 ${barSurface}`}
        >
          <div className="max-w-5xl mx-auto flex flex-col gap-2">
            {/* Row 1: Title + Metadata + Close */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className={`text-[13px] sm:text-sm font-black leading-snug ${textPrimary}`}>
                    {selectedCourse.title}
                  </h3>
                  <span className={`text-[11px] font-semibold tabular-nums ${textMuted}`}>
                    {toFaDigits(selectedCourse.units)} واحد
                    <span className="mx-1.5 opacity-45">|</span>
                    {formatTermLabelFa(selectedCourse.term)}
                    <span className="mx-1.5 opacity-45">|</span>
                    <span className={getCategoryTextTone(selectedCourse.category, isNight)}>
                      {CATEGORY_LABELS_FA[selectedCourse.category]}
                    </span>
                  </span>
                </div>
                {selectedCourse.note && (
                  <p className={`text-[10.5px] mt-0.5 ${textMuted}`}>{selectedCourse.note}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectCourse(null)}
                aria-label="بستن نوار جزئیات درس"
                className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  isNight
                    ? 'bg-[#1B2532] border-[#2C3E4C] text-[#9CB0C0] hover:text-white'
                    : 'bg-[#EFE9DB] border-[#C8BFA8] text-[#5C665F] hover:text-[#14201B]'
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Row 2: Clickable Prereq / Coreq / Postreq Navigation Chips */}
            {(relationGraph.directPrereqIds.length > 0 ||
              relationGraph.coreqIds.length > 0 ||
              relationGraph.postreqIds.length > 0) && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {relationGraph.directPrereqIds.map((pId) => {
                  const pCourse = getCourseById(pId);
                  if (!pCourse) return null;
                  const done = passedSet.has(pId);
                  return (
                    <button
                      key={`pre-${pId}`}
                      type="button"
                      onClick={() => focusCourseAndScroll(pId)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                        isNight
                          ? 'bg-orange-500/12 border-orange-400/35 text-orange-200 hover:bg-orange-500/22'
                          : 'bg-orange-50 border-orange-300 text-orange-900 hover:bg-orange-100'
                      }`}
                    >
                      <span className="opacity-75">پیش‌نیاز:</span>
                      <span>{pCourse.title}</span>
                      {done && <Check className="w-3 h-3 text-emerald-500" />}
                    </button>
                  );
                })}

                {relationGraph.coreqIds.map((cId) => {
                  const cCourse = getCourseById(cId);
                  if (!cCourse) return null;
                  return (
                    <button
                      key={`co-${cId}`}
                      type="button"
                      onClick={() => focusCourseAndScroll(cId)}
                      className={`px-2 py-1 rounded-lg border border-dashed text-[10px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                        isNight
                          ? 'bg-purple-500/12 border-purple-400/40 text-purple-200 hover:bg-purple-500/22'
                          : 'bg-purple-50 border-purple-300 text-purple-900 hover:bg-purple-100'
                      }`}
                    >
                      <span className="opacity-75">هم‌نیاز:</span>
                      <span>{cCourse.title}</span>
                    </button>
                  );
                })}

                {relationGraph.postreqIds.map((postId) => {
                  const postCourse = getCourseById(postId);
                  if (!postCourse) return null;
                  return (
                    <button
                      key={`post-${postId}`}
                      type="button"
                      onClick={() => focusCourseAndScroll(postId)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                        isNight
                          ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/22'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                      }`}
                    >
                      <span className="opacity-75">پس‌نیاز:</span>
                      <span>{postCourse.title}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 3: Smart Professor Match Card (if offered this semester in professorsData.ts) */}
            {selectedOfferings.length > 0 && (
              <div
                className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                  isNight
                    ? 'bg-[#1A2634] border-sky-400/30 text-[#F6F1E7]'
                    : 'bg-sky-50/75 border-sky-300/70 text-[#14201B]'
                }`}
              >
                <div className="min-w-0 flex items-start gap-2">
                  <GraduationCap
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isNight ? 'text-sky-300' : 'text-sky-700'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-black leading-snug truncate">
                      ارائه این ترم: {selectedOfferings[0].professorName}
                    </div>
                    <div className={`text-[10px] leading-snug mt-0.5 ${textMuted}`}>
                      {selectedOfferings[0].summaryText}
                      {selectedOfferings[0].groupCount > 1
                        ? ` (${toFaDigits(selectedOfferings[0].groupCount)} گروه)`
                        : ''}
                    </div>
                  </div>
                </div>

                {onOpenProfessorSchedule && (
                  <button
                    type="button"
                    onClick={() => onOpenProfessorSchedule(selectedOfferings[0].professorId)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                      isNight
                        ? 'bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 border border-sky-400/35'
                        : 'bg-sky-600 text-white hover:bg-sky-700'
                    }`}
                  >
                    <span>جدول استاد</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Row 4: Quick Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onTogglePassed(selectedCourse)}
                className={`h-10 rounded-xl font-bold text-[11.5px] flex items-center justify-center gap-1.5 transition-colors ${
                  selectedEval.isPassed
                    ? isNight
                      ? 'bg-[#1D2835] border border-[#34485C] text-[#F6F1E7] hover:bg-[#253344]'
                      : 'bg-[#E8E0CE] border border-[#C8BFA8] text-[#14201B] hover:bg-[#DDD3BC]'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                }`}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{selectedEval.isPassed ? 'لغو پاس‌شدن' : 'پاس کرده‌ام'}</span>
              </button>

              <button
                type="button"
                disabled={selectedEval.isPassed}
                onClick={() => onToggleBasket(selectedCourse)}
                className={`h-10 rounded-xl font-bold text-[11.5px] border flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  basketSet.has(selectedCourse.id)
                    ? isNight
                      ? 'bg-[#D4AB58] border-[#D4AB58] text-[#101622]'
                      : 'bg-[#9C782E] border-[#9C782E] text-white'
                    : isNight
                    ? 'bg-[#1A2431] border-[#2F4356] text-[#F6F1E7] hover:border-[#D4AB58]/60'
                    : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] hover:border-[#9C782E]/70'
                }`}
              >
                {selectedEval.status === 'locked' && !basketSet.has(selectedCourse.id) ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {basketSet.has(selectedCourse.id)
                    ? 'در برنامه ترم بعد'
                    : 'افزودن به برنامه ترم بعد'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
