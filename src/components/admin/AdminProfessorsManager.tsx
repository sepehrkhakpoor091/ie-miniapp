/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Admin Panel — Professors & Weekly Schedule Manager (Module 4 -> Professors)
 * Admin-Only Features:
 * 1. AI Image Parser: Upload University Portal Schedule Screenshot -> Canvas compress (<1200px) ->
 *    POST /api/miniapp/admin-parse-prof-image -> Interactive 6x6 Preview & Quick Edit -> Save to Cloudflare
 * 2. Full Manual 6x6 Weekly Schedule & Info Editor (Create / Edit / Delete) -> POST /api/miniapp/admin-save-profs
 * 3. One-Click Sync of all 13 Default FUM Industrial Engineering Professors to Bot & Cloudflare KV
 */

import React, { useRef, useState } from 'react';
import {
  Professor,
  ProfessorDayKey,
  ProfessorSchedule,
  ProfessorSlotType,
  ProfessorTimeSlotKey,
} from '../../types';
import { DEFAULT_PROFESSORS_13, DEFAULT_SEMESTER } from '../../data/professorsData';
import {
  PROFESSOR_DAYS,
  PROFESSOR_TIME_SLOTS,
  compressImageFileToBase64,
  countProfessorDistinctClasses,
  extractOfficeHoursSummaryFromSchedule,
  extractSummaryClassesFromSchedule,
  normalizeProfessor,
  upsertProfessorByNameOrId,
} from '../../utils/professors';
import {
  parseProfessorScheduleImageOnBot,
  saveProfessorsOnBot,
} from '../../utils/apiBridge';
import { playCoin, playError, playFanfare, playTick } from '../../utils/soundEngine';
import {
  Camera,
  Check,
  CloudUpload,
  Edit3,
  Loader2,
  Plus,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';

interface AdminProfessorsManagerProps {
  professors: Professor[];
  isNight: boolean;
  subCardClass: string;
  inputClass: string;
  showVroomButton: boolean;
  onToggleShowVroomButton: (nextValue: boolean) => void;
  onUpdateProfessors: (nextProfessors: Professor[]) => void;
  onLog: (action: string, target: string, severity?: 'info' | 'success' | 'warning' | 'danger') => void;
  onToast: (message: string) => void;
}

const SLOT_TYPE_OPTIONS: { value: ProfessorSlotType; label: string }[] = [
  { value: 'class', label: 'کلاس درس (class)' },
  { value: 'office', label: 'پاسخگویی حضوری (office)' },
  { value: 'thesis', label: 'راهنمایی پایان‌نامه (thesis)' },
  { value: 'research', label: 'پژوهش / مطالعه (research)' },
  { value: 'admin', label: 'جلسات / اجرایی (admin)' },
];

function createEmptyProfessorDraft(): Professor {
  return {
    id: `prof-${Date.now()}`,
    name: '',
    semester: DEFAULT_SEMESTER,
    vroomUrl: '',
    officeRoom: 'گروه مهندسی صنایع',
    officeHours: '',
    classes: [],
    notes: '',
    schedule: {},
  };
}

export const AdminProfessorsManager: React.FC<AdminProfessorsManagerProps> = ({
  professors,
  isNight,
  subCardClass,
  inputClass,
  showVroomButton,
  onToggleShowVroomButton,
  onUpdateProfessors,
  onLog,
  onToast,
}) => {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [isParsingImage, setIsParsingImage] = useState(false);
  const [isSyncingDefaults, setIsSyncingDefaults] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  // Preview / Manual Editor state (used both after AI photo extraction and for manual Edit/Create)
  const [editorDraft, setEditorDraft] = useState<Professor | null>(null);
  const [editorSource, setEditorSource] = useState<'ai_image' | 'manual_edit' | 'manual_new'>(
    'manual_edit'
  );
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);

  const safeList = Array.isArray(professors) ? professors : [];
  const filteredList = safeList.filter((p) => {
    const q = searchFilter.trim();
    if (!q) return true;
    return (
      p.name.includes(q) ||
      (p.officeHours || '').includes(q) ||
      (Array.isArray(p.classes) && p.classes.some((c) => c.includes(q)))
    );
  });

  // 1. AI Image Upload -> Compress <1200px -> POST /api/miniapp/admin-parse-prof-image
  const handleSelectPortalImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    playTick();
    setParseError(null);
    setIsParsingImage(true);

    try {
      const compressedBase64 = await compressImageFileToBase64(file, 1150, 0.82);
      setUploadedPreviewUrl(compressedBase64);

      const res = await parseProfessorScheduleImageOnBot(compressedBase64);
      if (res.ok && res.professor) {
        const normalized = normalizeProfessor(res.professor);
        playCoin();
        setEditorSource('ai_image');
        setEditorDraft(normalized);
        onToast(
          `✨ برنامه «${normalized.name}» از تصویر استخراج شد! لطفاً پیش‌نمایش را بررسی و تایید نهایی کنید.`
        );
        onLog('استخراج خودکار برنامه استاد از عکس پورتال با هوش مصنوعی', normalized.name, 'info');
      } else {
        playError();
        setParseError(
          res.error || 'خطا در تحلیل تصویر توسط سرور کلودفلر. لطفاً تصویر واضح‌تری انتخاب کنید.'
        );
      }
    } catch (err) {
      playError();
      setParseError(
        err instanceof Error
          ? err.message
          : 'خطا در پردازش فایل تصویر انتخاب‌شده.'
      );
    } finally {
      setIsParsingImage(false);
    }
  };

  // Update a single cell in the 6x6 schedule draft
  const handleUpdateDraftCell = (
    day: ProfessorDayKey,
    slot: ProfessorTimeSlotKey,
    patch: { text?: string; type?: ProfessorSlotType }
  ) => {
    setEditorDraft((prev) => {
      if (!prev) return prev;
      const nextSchedule: ProfessorSchedule = { ...(prev.schedule || {}) };
      const currentDay = { ...(nextSchedule[day] || {}) };
      const existing = currentDay[slot] || { text: '', type: 'class' as ProfessorSlotType };
      const updatedText = patch.text !== undefined ? patch.text : existing.text;
      const updatedType = patch.type !== undefined ? patch.type : existing.type;

      if (!updatedText.trim()) {
        delete currentDay[slot];
      } else {
        currentDay[slot] = { text: updatedText, type: updatedType };
      }

      if (Object.keys(currentDay).length === 0) {
        delete nextSchedule[day];
      } else {
        nextSchedule[day] = currentDay;
      }

      return {
        ...prev,
        schedule: nextSchedule,
      };
    });
  };

  // Save draft (Upsert by Name or ID so no duplicate professor is created) + sync to Cloudflare KV
  const handleConfirmSaveDraft = async () => {
    if (!editorDraft) return;
    if (!editorDraft.name.trim()) {
      playError();
      onToast('❌ لطفاً نام استاد را وارد کنید.');
      return;
    }

    setIsSavingDraft(true);
    try {
      const derivedClasses = extractSummaryClassesFromSchedule(editorDraft.schedule || {});
      const derivedOfficeHours = extractOfficeHoursSummaryFromSchedule(editorDraft.schedule || {});

      const prepared: Professor = normalizeProfessor({
        ...editorDraft,
        name: editorDraft.name.trim(),
        semester: editorDraft.semester?.trim() || DEFAULT_SEMESTER,
        officeRoom: editorDraft.officeRoom?.trim() || 'گروه مهندسی صنایع',
        vroomUrl: editorDraft.vroomUrl?.trim() || '',
        officeHours: editorDraft.officeHours?.trim() || derivedOfficeHours,
        classes:
          derivedClasses.length > 0
            ? derivedClasses
            : Array.isArray(editorDraft.classes)
            ? editorDraft.classes
            : [],
      });

      const { list: nextList, action, professor: savedProf } = upsertProfessorByNameOrId(
        safeList,
        prepared
      );

      onUpdateProfessors(nextList);
      const syncRes = await saveProfessorsOnBot(nextList);

      playFanfare();
      setEditorDraft(null);
      setUploadedPreviewUrl(null);

      onLog(
        action === 'updated'
          ? 'بروزرسانی برنامه استاد و همگام‌سازی با کلودفلر'
          : 'افزودن استاد جدید و همگام‌سازی با کلودفلر',
        savedProf.name,
        'success'
      );

      if (syncRes.ok) {
        onToast(
          action === 'updated'
            ? `✅ اطلاعات و جدول هفتگی «${savedProf.name}» آپدیت شد و در ربات تلگرام و کلودفلر ذخیره گردید.`
            : `✅ استاد «${savedProf.name}» اضافه شد و بلافاصله در ربات تلگرام و کلودفلر ذخیره گردید.`
        );
      } else {
        onToast(
          `⚠️ «${savedProf.name}» در مینی‌اپ ذخیره شد اما پاسخ کلودفلر ناموفق بود: ${syncRes.error || 'خطای شبکه'}`
        );
      }
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Delete professor & immediately push to /api/miniapp/admin-save-profs
  const handleDeleteProfessor = async (prof: Professor) => {
    playError();
    const nextList = safeList.filter((p) => p.id !== prof.id);
    onUpdateProfessors(nextList);
    const syncRes = await saveProfessorsOnBot(nextList);
    onLog('حذف استاد از لیست و کلودفلر', prof.name, 'warning');
    onToast(
      syncRes.ok
        ? `🗑 «${prof.name}» حذف شد و لیست جدید روی ربات تلگرام ذخیره گردید.`
        : `🗑 «${prof.name}» از حافظه محلی حذف شد (خطا در اتصال کلودفلر).`
    );
  };

  // One-click sync of all 13 default FUM professors to Cloudflare KV & Bot
  const handleSync13DefaultProfessors = async () => {
    playTick();
    setIsSyncingDefaults(true);
    try {
      const normalized13 = DEFAULT_PROFESSORS_13.map((p) => normalizeProfessor(p));
      onUpdateProfessors(normalized13);
      const res = await saveProfessorsOnBot(normalized13);
      if (res.ok) {
        playFanfare();
        onLog(
          'همگام‌سازی کامل ۱۳ استاد پیش‌فرض نیمسال اول ۱۴۰۵ با کلودفلر و ربات',
          '13 Professors',
          'success'
        );
        onToast(
          '☁️ هر ۱۳ استاد کامل نیمسال اول ۱۴۰۵ با موفقیت در کلودفلر و دیتابیس ربات تلگرام ذخیره و همگام‌سازی شدند!'
        );
      } else {
        playError();
        onToast(
          `⚠️ ۱۳ استاد در مینی‌اپ بارگذاری شدند اما خطا در ارسال به سرور کلودفلر رخ داد: ${res.error || 'عدم دسترسی'}`
        );
      }
    } finally {
      setIsSyncingDefaults(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Command Bar (Admin Only) */}
      <div className={`p-4 rounded-2xl border space-y-3.5 text-xs ${subCardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-sm">
              🎓 مدیریت پیشرفته برنامه هفتگی اساتید (متصل به ربات کلودفلر)
            </h3>
            <p className="text-[11px] font-bold opacity-80 mt-0.5">
              هرگونه افزودن، استخراج از تصویر، ویرایش جدول ۶×۶ یا حذف، بلافاصله در ربات تلگرام و مینی‌اپ همگام می‌شود.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#D4AB58]/20 text-[#D4AB58] font-black text-[11px] tabular-nums">
            {safeList.length.toLocaleString('fa-IR')} استاد فعال
          </span>
        </div>

        {/* Hidden Image File Input */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={handleSelectPortalImage}
          className="hidden"
        />

        {/* Primary Admin Action Buttons */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {/* 1. AI Portal Image Extractor */}
          <button
            type="button"
            disabled={isParsingImage}
            onClick={() => {
              playTick();
              imageInputRef.current?.click();
            }}
            className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-black text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow"
          >
            {isParsingImage ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>در حال تحلیل تصویر با هوش مصنوعی...</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4 shrink-0" />
                <span>📸 افزودن/آپدیت استاد از روی عکس پورتال (هوش مصنوعی)</span>
              </>
            )}
          </button>

          {/* 2. Manual Create New Professor */}
          <button
            type="button"
            onClick={() => {
              playTick();
              setParseError(null);
              setUploadedPreviewUrl(null);
              setEditorSource('manual_new');
              setEditorDraft(createEmptyProfessorDraft());
            }}
            className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#D4AB58] hover:bg-[#c59a45] text-[#101622] font-black text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>➕ افزودن دستی استاد و جدول هفتگی</span>
          </button>

          {/* 3. One-Click Sync 13 Default Professors */}
          <button
            type="button"
            disabled={isSyncingDefaults}
            onClick={handleSync13DefaultProfessors}
            className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow"
          >
            {isSyncingDefaults ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>در حال ارسال ۱۳ استاد به کلودفلر...</span>
              </>
            ) : (
              <>
                <CloudUpload className="w-4 h-4 shrink-0" />
                <span>☁️ همگامسازی لیست ۱۳ استاد پیش‌فرض با ربات و کلودفلر</span>
              </>
            )}
          </button>
        </div>

        {/* Admin Toggle Switch: Show/Hide Vroom Button for Students */}
        <div
          className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
            isNight
              ? 'bg-[#101622] border-[#2C3E4C]'
              : 'bg-[#F4EFE3] border-[#C8BFA8]'
          }`}
        >
          <div className="min-w-0">
            <div className="font-black text-xs flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span>نمایش دکمه ورود به Vroom برای دانشجوها</span>
            </div>
            <p className="text-[10.5px] font-bold opacity-75 mt-0.5">
              با خاموش کردن این گزینه، دکمه «ورود به Vroom» و برچسب «دارای اتاق Vroom» برای تمام دانشجوها مخفی می‌شود.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showVroomButton}
            aria-label="نمایش دکمه ورود به Vroom برای دانشجوها"
            onClick={() => {
              playTick();
              onToggleShowVroomButton(!showVroomButton);
            }}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer border ${
              showVroomButton
                ? 'bg-emerald-600 border-emerald-500'
                : isNight
                ? 'bg-[#1A2424] border-[#2C3E4C]'
                : 'bg-[#D8D0C1] border-[#C8BFA8]'
            }`}
          >
            <span
              className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-all ${
                showVroomButton ? 'right-0.5' : 'left-0.5'
              }`}
            />
          </button>
        </div>

        {parseError && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-bold flex items-center justify-between gap-2">
            <span>❌ {parseError}</span>
            <button
              type="button"
              onClick={() => setParseError(null)}
              className="p-1 rounded hover:bg-rose-500/20 cursor-pointer"
              aria-label="بستن خطا"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Interactive Preview & Full 6x6 Schedule Editor (AI Result or Manual Edit/Add) */}
      {editorDraft && (
        <div
          className={`p-4 rounded-2xl border-2 space-y-4 text-xs ${
            isNight
              ? 'bg-[#141C24] border-[#D4AB58]/70 text-[#F6F1E7]'
              : 'bg-[#FAF7F0] border-[#9C782E] text-[#14201B]'
          } shadow-xl`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-current/10">
            <div>
              <h4 className="font-black text-sm text-sky-400">
                {editorSource === 'ai_image'
                  ? '✨ پیش‌نمایش و ویرایش سریع خروجی هوش مصنوعی'
                  : editorSource === 'manual_new'
                  ? '➕ ثبت استاد جدید و تکمیل جدول هفتگی ۶×۶'
                  : `✏️ ویرایش جدول و اطلاعات «${editorDraft.name}»`}
              </h4>
              <p className="text-[11px] font-bold opacity-75 mt-0.5">
                اگر استادی با همین نام از قبل وجود داشته باشد، به جای ساخت رکورد تکراری، همان استاد آپدیت می‌شود.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                playTick();
                setEditorDraft(null);
                setUploadedPreviewUrl(null);
              }}
              className="p-1.5 rounded-lg bg-current/10 hover:bg-current/20 cursor-pointer"
              aria-label="بستن فرم ویرایش استاد"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {uploadedPreviewUrl && editorSource === 'ai_image' && (
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-black/15 border border-current/10">
              <img
                src={uploadedPreviewUrl}
                alt="پیش‌نمایش تصویر جدول آپلودشده"
                className="w-24 h-16 object-cover rounded-lg border border-current/20 shrink-0"
              />
              <div className="text-[11px] font-bold opacity-85">
                تصویر پورتال با موفقیت فشرده‌سازی (زیر ۱۲۰۰ پیکسل) و تحلیل شد. سلول‌های زیر را بررسی کرده و دکمه «تایید و ذخیره نهایی» را بزنید.
              </div>
            </div>
          )}

          {/* Professor Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-black opacity-85">نام و نام خانوادگی استاد *</label>
              <input
                type="text"
                value={editorDraft.name}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                placeholder="مثلاً: دکتر محمدعلی پیرایش"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black opacity-85">نیمسال تحصیلی</label>
              <input
                type="text"
                value={editorDraft.semester}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, semester: e.target.value } : prev))
                }
                placeholder="نیمسال اول ۱۴۰۵"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black opacity-85">گروه / شماره اتاق</label>
              <input
                type="text"
                value={editorDraft.officeRoom}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, officeRoom: e.target.value } : prev))
                }
                placeholder="گروه مهندسی صنایع"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black opacity-85">لینک اتاق مجازی Vroom (اختیاری)</label>
              <input
                type="url"
                dir="ltr"
                value={editorDraft.vroomUrl}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, vroomUrl: e.target.value } : prev))
                }
                placeholder="https://vroom.um.ac.ir/..."
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold text-left ${inputClass}`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black opacity-85">
                خلاصه ساعات پاسخگویی (خالی = استخراج خودکار از جدول)
              </label>
              <input
                type="text"
                value={editorDraft.officeHours}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, officeHours: e.target.value } : prev))
                }
                placeholder="مثلاً: دوشنبه ۸-۱۰، چهارشنبه ۱۲-۱۴"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black opacity-85">توضیحات تکمیلی (اختیاری)</label>
              <input
                type="text"
                value={editorDraft.notes || ''}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, notes: e.target.value } : prev))
                }
                placeholder="نکته یا هماهنگی خاص..."
                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${inputClass}`}
              />
            </div>
          </div>

          {/* Editable 6x6 Weekly Timetable */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-black text-xs">
                🗓 ویرایش مستقیم سلول‌های جدول ۶ روز در ۶ بازه ساعتی:
              </span>
              <span className="text-[10px] font-bold opacity-75">
                سلول خالی = بدون برنامه
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-current/15">
              <table className="w-full min-w-[920px] border-collapse text-right text-[11px]">
                <thead>
                  <tr className={isNight ? 'bg-[#101622]' : 'bg-[#EFE9DB]'}>
                    <th className="p-2 border-l border-current/10 w-[82px] font-black">روز</th>
                    {PROFESSOR_TIME_SLOTS.map((slot) => (
                      <th
                        key={slot.key}
                        className="p-2 border-l border-current/10 last:border-l-0 text-center font-black"
                      >
                        {slot.labelFa}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-current/10">
                  {PROFESSOR_DAYS.map((day) => (
                    <tr key={day}>
                      <td className="p-2 border-l border-current/10 font-black align-top whitespace-nowrap">
                        {day}
                      </td>
                      {PROFESSOR_TIME_SLOTS.map((slot) => {
                        const cell = editorDraft.schedule?.[day]?.[slot.key];
                        return (
                          <td
                            key={slot.key}
                            className="p-1.5 border-l border-current/10 last:border-l-0 align-top space-y-1"
                          >
                            <textarea
                              rows={2}
                              value={cell?.text || ''}
                              onChange={(e) =>
                                handleUpdateDraftCell(day, slot.key, {
                                  text: e.target.value,
                                  type: cell?.type || 'class',
                                })
                              }
                              placeholder="—"
                              className={`w-full px-2 py-1 rounded-lg border text-[10px] font-bold resize-none ${inputClass}`}
                            />
                            {cell?.text?.trim() && (
                              <select
                                value={cell.type}
                                onChange={(e) =>
                                  handleUpdateDraftCell(day, slot.key, {
                                    type: e.target.value as ProfessorSlotType,
                                  })
                                }
                                className={`w-full px-1.5 py-1 rounded-lg border text-[10px] font-bold ${inputClass}`}
                              >
                                {SLOT_TYPE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Save & Cancel Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                playTick();
                setEditorDraft(null);
                setUploadedPreviewUrl(null);
              }}
              className="px-4 py-2.5 rounded-xl border border-current/20 font-black text-xs cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={isSavingDraft}
              onClick={handleConfirmSaveDraft}
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs inline-flex items-center gap-2 cursor-pointer shadow"
            >
              {isSavingDraft ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>در حال ذخیره در کلودفلر...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>✅ تایید و ذخیره نهایی (مینی‌اپ + ربات تلگرام)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Search Bar Inside Admin Professors List */}
      <div className="relative">
        <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 opacity-60 pointer-events-none" />
        <input
          type="text"
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          placeholder="فیلتر لیست اساتید پنل مدیریت..."
          className={`w-full pr-9 pl-3 py-2.5 rounded-xl border text-xs font-bold ${inputClass}`}
        />
      </div>

      {/* Existing Professors List with Edit & Delete */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredList.map((prof) => {
          const classCount = countProfessorDistinctClasses(prof);
          return (
            <div
              key={prof.id}
              className={`p-3.5 rounded-2xl border space-y-2.5 text-xs ${subCardClass}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-black text-sm truncate">{prof.name}</div>
                  <div className="text-[11px] font-bold opacity-80 mt-0.5 truncate">
                    {prof.semester} · {prof.officeRoom}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      playTick();
                      setUploadedPreviewUrl(null);
                      setEditorSource('manual_edit');
                      setEditorDraft(normalizeProfessor(prof));
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-400 font-black text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    aria-label={`ویرایش ${prof.name}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ویرایش جدول</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProfessor(prof)}
                    className="p-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 cursor-pointer"
                    title="حذف استاد"
                    aria-label={`حذف ${prof.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="text-[11px] font-bold opacity-90">
                <span className="text-emerald-400">ساعات پاسخگویی: </span>
                <span>{prof.officeHours || 'طبق هماهنگی'}</span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-current/10 text-[11px]">
                <span className="font-bold opacity-75">
                  {classCount.toLocaleString('fa-IR')} درس در ترم
                </span>
                {prof.vroomUrl ? (
                  <a
                    href={prof.vroomUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-400 hover:underline font-bold"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>اتاق Vroom</span>
                  </a>
                ) : (
                  <span className="opacity-50 font-bold">بدون Vroom</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
