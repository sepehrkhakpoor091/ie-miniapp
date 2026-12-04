/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Gamified 4-Step Onboarding Wizard for Engineering Students
 * Supports dynamic Student Avatars Catalog, Unique Student ID Lock, and Dispute Ticket Submission
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  AdminStudentDossier,
  AvatarCatalogItem,
  StudentIdDisputeTicket,
  ThemeMode,
  UserProfile,
} from '../../types';
import { PixelImage } from '../PixelImage';
import { PushButton } from '../ui/PushButton';
import {
  isValidPersianName,
  extractCohortFromStudentId,
  sanitizeInput,
  getRealTelegramUser,
} from '../../utils/security';
import {
  registerStudentProfileOnBot,
  submitStudentIdDisputeToBot,
} from '../../utils/apiBridge';
import { calculateLevelFromScore } from '../../utils/gamification';
import {
  playCoin,
  playError,
  playFanfare,
  playTick,
} from '../../utils/soundEngine';
import {
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Check,
  User,
  GraduationCap,
  Phone,
  Gift,
  X,
  AlertTriangle,
} from 'lucide-react';

const DEFAULT_STUDENT_AVATARS: AvatarCatalogItem[] = [
  {
    id: 'av-student-1',
    title: 'کاراکتر ۱',
    targetRole: 'student',
    imageUrl: '01_avatar_boy.png',
    addedBy: 'سیستم',
  },
  {
    id: 'av-student-2',
    title: 'کاراکتر ۲',
    targetRole: 'student',
    imageUrl: '02_avatar_girl.png',
    addedBy: 'سیستم',
  },
  {
    id: 'av-student-3',
    title: 'کاراکتر ۳',
    targetRole: 'student',
    imageUrl: '07_char_laptop.png',
    addedBy: 'سیستم',
  },
  {
    id: 'av-student-4',
    title: 'کاراکتر ۴',
    targetRole: 'student',
    imageUrl: '06_char_victory.png',
    addedBy: 'سیستم',
  },
];

function getCleanCharacterLabel(title: string, idx: number): string {
  const numLabel = `کاراکتر ${(idx + 1).toLocaleString('fa-IR')}`;
  if (!title || title.includes('مهندس') || title.includes('برنامه') || title.includes('قهرمان')) {
    return numLabel;
  }
  return title;
}

function detectInitialReferralFromTelegram(): string {
  try {
    if (typeof window === 'undefined') return '';
    const startParam = (window.Telegram?.WebApp?.initDataUnsafe?.start_param || '').trim();
    if (startParam) {
      if (startParam.toLowerCase().startsWith('ref_')) {
        return `REF-${startParam.slice(4)}`.toUpperCase();
      }
      if (startParam.toUpperCase().startsWith('REF-')) {
        return startParam.toUpperCase();
      }
    }
    const urlParams = new URLSearchParams(window.location.search);
    const startAppParam = (
      urlParams.get('tgWebAppStartParam') ||
      urlParams.get('startapp') ||
      urlParams.get('start') ||
      urlParams.get('ref') ||
      ''
    ).trim();
    if (startAppParam) {
      if (startAppParam.toLowerCase().startsWith('ref_')) {
        return `REF-${startAppParam.slice(4)}`.toUpperCase();
      }
      if (startAppParam.toUpperCase().startsWith('REF-')) {
        return startAppParam.toUpperCase();
      }
    }
  } catch {
    // Ignore
  }
  return '';
}

interface OnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (
    profile: Partial<UserProfile>,
    updatedStudents?: AdminStudentDossier[],
    referralCodeUsed?: string
  ) => void;
  currentProfile: UserProfile;
  themeMode: ThemeMode;
  studentAvatars?: AvatarCatalogItem[];
  existingStudents?: AdminStudentDossier[];
  onDisputeSubmitted?: (ticket: StudentIdDisputeTicket) => void;
  onRefreshFromServer?: () => Promise<void> | void;
  /** Single-step avatar-only mode for students already registered/verified in the Telegram Bot */
  avatarOnlyMode?: boolean;
  onCompleteAvatarOnly?: (selectedAvatar: string) => Promise<void> | void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  currentProfile,
  themeMode,
  studentAvatars,
  existingStudents = [],
  onDisputeSubmitted,
  onRefreshFromServer,
  avatarOnlyMode = false,
  onCompleteAvatarOnly,
}) => {
  const isNight = themeMode === 'night';
  const [step, setStep] = useState(1);
  const [isSavingAvatarOnly, setIsSavingAvatarOnly] = useState(false);

  const availableAvatars =
    Array.isArray(studentAvatars) && studentAvatars.length > 0
      ? studentAvatars.filter((a) => a.targetRole === 'student')
      : DEFAULT_STUDENT_AVATARS;

  const isEditingExisting = Boolean(
    currentProfile.onboardingCompleted &&
      currentProfile.studentId &&
      currentProfile.studentId.trim().length >= 6
  );

  const [selectedAvatar, setSelectedAvatar] = useState(
    currentProfile.avatar || '01_avatar_boy.png'
  );
  // For new users, initial values MUST be completely empty ("") so user never has to delete pre-typed text
  const [firstName, setFirstName] = useState(
    isEditingExisting ? currentProfile.firstName || '' : ''
  );
  const [lastName, setLastName] = useState(
    isEditingExisting ? currentProfile.lastName || '' : ''
  );
  const [nameError, setNameError] = useState('');

  const [studentId, setStudentId] = useState(
    isEditingExisting ? currentProfile.studentId || '' : ''
  );
  const [detectedCohort, setDetectedCohort] = useState(
    isEditingExisting ? currentProfile.cohortYear || '' : ''
  );
  const [idError, setIdError] = useState('');
  const [isDuplicateStudentId, setIsDuplicateStudentId] = useState(false);

  // Dispute Form State (when DUPLICATE_STUDENT_ID occurs)
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeName, setDisputeName] = useState('');
  const [disputePhone, setDisputePhone] = useState('');
  const [disputeExplanation, setDisputeExplanation] = useState('');
  const [isSubmittingDispute, setIsSubmittingDispute] = useState(false);
  const [disputeSuccessMsg, setDisputeSuccessMsg] = useState('');

  const [phoneNumber, setPhoneNumber] = useState(
    isEditingExisting ? currentProfile.verifiedTelegramPhone || '' : ''
  );
  const [referralCode, setReferralCode] = useState<string>(() =>
    detectInitialReferralFromTelegram()
  );
  const [phoneError, setPhoneError] = useState('');
  const [isPhoneVerified, setIsPhoneVerified] = useState(
    Boolean(isEditingExisting && currentProfile.verifiedTelegramPhone)
  );
  const [isSubmittingRegistration, setIsSubmittingRegistration] = useState(false);
  const inFlightRequestRef = useRef<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      const editing = Boolean(
        currentProfile.onboardingCompleted &&
          currentProfile.studentId &&
          currentProfile.studentId.trim().length >= 6
      );
      setFirstName(editing ? currentProfile.firstName || '' : '');
      setLastName(editing ? currentProfile.lastName || '' : '');
      setStudentId(editing ? currentProfile.studentId || '' : '');
      setDetectedCohort(editing ? currentProfile.cohortYear || '' : '');
      setPhoneNumber(editing ? currentProfile.verifiedTelegramPhone || '' : '');
      setIsPhoneVerified(Boolean(editing && currentProfile.verifiedTelegramPhone));
      const detectedRef = detectInitialReferralFromTelegram();
      if (detectedRef) {
        setReferralCode(detectedRef);
      } else if (!editing) {
        setReferralCode('');
      }
      setIdError('');
      setIsDuplicateStudentId(false);
      setShowDisputeForm(false);
      setDisputeSuccessMsg('');
      if (avatarOnlyMode) {
        setStep(1);
        setSelectedAvatar(
          currentProfile.avatar && currentProfile.avatar.trim()
            ? currentProfile.avatar
            : availableAvatars[0]?.imageUrl || '01_avatar_boy.png'
        );
      }
    }
  }, [isOpen, avatarOnlyMode, currentProfile.onboardingCompleted, currentProfile.studentId]);

  if (!isOpen) return null;

  const handleSelectAvatar = (avatar: string) => {
    setSelectedAvatar(avatar);
    playTick();
  };

  const handleConfirmAvatarOnly = async () => {
    if (isSavingAvatarOnly) return;
    setIsSavingAvatarOnly(true);
    try {
      const chosenAvatar =
        selectedAvatar || availableAvatars[0]?.imageUrl || '01_avatar_boy.png';
      playFanfare();
      if (onCompleteAvatarOnly) {
        await onCompleteAvatarOnly(chosenAvatar);
      } else {
        onComplete({ avatar: chosenAvatar, onboardingCompleted: true });
      }
      onClose();
    } finally {
      setIsSavingAvatarOnly(false);
    }
  };

  if (avatarOnlyMode) {
    const displayName =
      (currentProfile.fullName || '').trim() &&
      currentProfile.fullName !== 'دانشجوی مهندسی صنایع'
        ? currentProfile.fullName.trim()
        : (currentProfile.firstName || 'دانشجوی عزیز').trim();
    const displayStudentId = (currentProfile.studentId || '').trim();
    const displayCohort = (currentProfile.cohortYear || '').trim();

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in select-none">
        <div
          className={`w-full max-w-md rounded-3xl border overflow-hidden flex flex-col max-h-[92vh] shadow-2xl ${
            isNight
              ? 'bg-[#141C24] border-[#253247] text-[#F6F1E7]'
              : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]'
          }`}
        >
          {/* Compact Verified Welcome Header */}
          <div
            className={`p-4 border-b flex items-center justify-between gap-2 ${
              isNight ? 'border-[#253247] bg-[#101622]' : 'border-[#C8BFA8] bg-[#EAE3D2]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-500 font-black text-[11px] shrink-0">
                ✓ احرازشده
              </span>
              <span className="font-black text-sm truncate">انتخاب آواتار پروفایل</span>
            </div>
            <Sparkles className="w-4 h-4 text-[#D4AB58] shrink-0" />
          </div>

          <div className="p-5 overflow-y-auto space-y-4 text-center">
            {/* Read-only Bot Profile Summary Card */}
            <div
              className={`rounded-2xl p-3.5 border text-right space-y-2 ${
                isNight
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-emerald-500/10 border-emerald-700/25'
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-500 shrink-0">
                  <Check className="w-5 h-5 stroke-[2.8]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black leading-snug break-words">
                    خوش آمدی {displayName} · اطلاعاتت از ربات بارگذاری شد
                  </p>
                  <p className="text-[11px] opacity-75 mt-0.5">
                    نیازی به ثبت‌نام مجدد نیست؛ فقط آواتار خودت را انتخاب کن.
                  </p>
                </div>
              </div>

              {(displayStudentId || displayCohort) && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                  {displayStudentId && (
                    <span
                      className={`px-2.5 py-1 rounded-lg border ${
                        isNight
                          ? 'bg-[#101622] border-[#253247] text-[#F6F1E7]'
                          : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B]'
                      }`}
                    >
                      کد دانشجویی: <span dir="ltr" className="font-mono font-black">{displayStudentId}</span>
                    </span>
                  )}
                  {displayCohort && (
                    <span
                      className={`px-2.5 py-1 rounded-lg border ${
                        isNight
                          ? 'bg-[#101622] border-[#253247] text-[#D4AB58]'
                          : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#8F6B24]'
                      }`}
                    >
                      ورودی {displayCohort}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-black text-sm">آواتار پیکسلی خودت رو انتخاب کن</h3>
              <p className="text-[11px] opacity-75 mt-0.5">
                شخصیت انتخابی در پروفایل، جدول امتیازها و بلیط‌ها نمایش داده می‌شود.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
              {availableAvatars.map((av, idx) => {
                const isSelected = selectedAvatar === av.imageUrl;
                const charLabel = getCleanCharacterLabel(av.title, idx);
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => handleSelectAvatar(av.imageUrl)}
                    className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 relative cursor-pointer ${
                      isSelected
                        ? 'border-[#D4AB58] bg-[#D4AB58]/15 shadow-[0_0_15px_rgba(212,171,88,0.25)]'
                        : isNight
                        ? 'border-white/10 bg-white/5 hover:border-white/25'
                        : 'border-[#C8BFA8] bg-[#FFFFFF] hover:border-[#354B40]'
                    }`}
                  >
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#D4AB58] text-[#101622] flex items-center justify-center text-xs">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    )}
                    <div className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center border border-current/10 bg-black/15">
                      <PixelImage
                        filename={av.imageUrl}
                        alt={charLabel}
                        className="w-14 h-14 object-contain"
                      />
                    </div>
                    <span className="text-xs font-black truncate max-w-full">{charLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1">
              <PushButton
                variant="gold"
                size="lg"
                fullWidth
                disabled={isSavingAvatarOnly}
                onClick={handleConfirmAvatarOnly}
                icon={<Check className="w-4 h-4" />}
              >
                {isSavingAvatarOnly ? 'در حال ذخیره آواتار...' : 'تایید و ورود به سامانه'}
              </PushButton>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleNameNext = () => {
    const cleanFirst = sanitizeInput(firstName);
    const cleanLast = sanitizeInput(lastName);

    if (!isValidPersianName(cleanFirst)) {
      playError();
      setNameError('لطفاً نام را فقط با حروف فارسی و بدون عدد/لاتین وارد کنید.');
      return;
    }

    if (!isValidPersianName(cleanLast)) {
      playError();
      setNameError('لطفاً نام خانوادگی را فقط با حروف فارسی و بدون عدد/لاتین وارد کنید.');
      return;
    }

    setNameError('');
    playTick();
    setStep(3);
  };

  const handleStudentIdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setStudentId(val);
    setIdError('');
    setIsDuplicateStudentId(false);
    setShowDisputeForm(false);
    setDisputeSuccessMsg('');

    if (val.length >= 3) {
      const cohortInfo = extractCohortFromStudentId(val.padEnd(8, '0'));
      if (cohortInfo.cohort && cohortInfo.cohort !== detectedCohort) {
        setDetectedCohort(cohortInfo.cohort);
        playCoin();
      }
    } else {
      setDetectedCohort('');
    }
  };

  const checkIsDuplicateIdLocally = (candidateId: string): boolean => {
    const clean = candidateId.trim();
    if (!clean) return false;
    const tgUser = getRealTelegramUser();
    const myTgId =
      tgUser?.id ||
      (typeof window !== 'undefined' &&
      window.Telegram?.WebApp?.initDataUnsafe?.user?.id
        ? String(window.Telegram.WebApp.initDataUnsafe.user.id)
        : currentProfile.telegramUserId || '');

    const takenInList = (Array.isArray(existingStudents) ? existingStudents : []).some(
      (s) =>
        s.studentId &&
        s.studentId.trim() === clean &&
        s.id !== currentProfile.id &&
        (!myTgId || !s.id.includes(myTgId))
    );
    if (takenInList) return true;

    try {
      const rawReg = window.localStorage.getItem('ie_registered_student_ids_v1');
      if (rawReg) {
        const parsed = JSON.parse(rawReg) as Record<string, string>;
        const ownerKey = myTgId || currentProfile.id || 'local-user';
        if (parsed[clean] && parsed[clean] !== ownerKey) {
          return true;
        }
      }
    } catch {
      // Ignore
    }
    return false;
  };

  const handleIdNext = () => {
    const result = extractCohortFromStudentId(studentId);
    if (!result.isValid) {
      playError();
      setIsDuplicateStudentId(false);
      setIdError('شماره دانشجویی باید بین ۶ تا ۱۴ رقم معتبر باشد.');
      return;
    }

    if (checkIsDuplicateIdLocally(studentId)) {
      playError();
      setIsDuplicateStudentId(true);
      setIdError(
        '⛔ این شماره دانشجویی قبلاً ثبت شده است! با هر شماره دانشجویی فقط یک اکانت می‌توان ساخت.'
      );
      setDisputeName(`${firstName.trim()} ${lastName.trim()}`.trim());
      setDisputePhone(phoneNumber.trim());
      return;
    }

    setIdError('');
    setIsDuplicateStudentId(false);
    playTick();
    setStep(4);
  };

  const handleSubmitDisputeTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeName.trim() || !disputePhone.trim() || !disputeExplanation.trim()) {
      playError();
      return;
    }
    setIsSubmittingDispute(true);
    try {
      const res = await submitStudentIdDisputeToBot({
        studentId: studentId.trim(),
        fullName: disputeName.trim(),
        phone: disputePhone.trim(),
        explanation: disputeExplanation.trim(),
        telegramUserId: currentProfile.telegramUserId,
      });
      playFanfare();
      onDisputeSubmitted?.(res.ticket);
      setDisputeSuccessMsg(
        `✅ تیکت اعتراض فوری شما با کد پیگیری (${res.disputeId}) برای ادمین ارشد انجمن ثبت و ارسال شد.`
      );
      setShowDisputeForm(false);
    } finally {
      setIsSubmittingDispute(false);
    }
  };

  const normalizePhoneDigits = (raw: string): string => {
    const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    let out = '';
    for (const ch of raw || '') {
      const pIdx = persianDigits.indexOf(ch);
      const aIdx = arabicDigits.indexOf(ch);
      if (pIdx >= 0) out += String(pIdx);
      else if (aIdx >= 0) out += String(aIdx);
      else out += ch;
    }
    let clean = out.replace(/[^\d+]/g, '');
    if (clean.startsWith('+98')) clean = '0' + clean.slice(3);
    else if (clean.startsWith('98') && clean.length === 12) clean = '0' + clean.slice(2);
    else if (clean.startsWith('9') && clean.length === 10) clean = '0' + clean;
    return clean;
  };

  const handleRequestContactFromTelegram = () => {
    playTick();
    setPhoneError('');
    const webApp = (
      typeof window !== 'undefined'
        ? (
            window as unknown as {
              Telegram?: {
                WebApp?: {
                  requestContact?: (
                    cb: (
                      shared: boolean,
                      resp?: {
                        responseUnsafe?: {
                          contact?: { phone_number?: string };
                        };
                      }
                    ) => void
                  ) => void;
                };
              };
            }
          ).Telegram?.WebApp
        : undefined
    );

    if (typeof webApp?.requestContact === 'function') {
      try {
        webApp.requestContact((shared, resp) => {
          if (shared) {
            const rawContactPhone =
              resp?.responseUnsafe?.contact?.phone_number || '';
            const normalized = normalizePhoneDigits(rawContactPhone);
            if (normalized && normalized.length >= 10) {
              setPhoneNumber(normalized);
            }
            setIsPhoneVerified(true);
            setPhoneError('');
            playFanfare();
          } else {
            setPhoneError(
              'دریافت خودکار لغو شد؛ می‌توانید شماره موبایل ۱۱ رقمی (با پیش‌شماره 09) را مستقیماً در کادر زیر تایپ کنید.'
            );
          }
        });
        return;
      } catch {
        // Fallback to manual input if client throws
      }
    }

    const normalizedManual = normalizePhoneDigits(phoneNumber);
    if (/^09\d{9}$/.test(normalizedManual)) {
      setPhoneNumber(normalizedManual);
      setIsPhoneVerified(true);
      setPhoneError('');
      playFanfare();
    } else {
      setPhoneError(
        'نسخه تلگرام شما دریافت خودکار را پشتیبانی نمی‌کند؛ لطفاً شماره موبایل ۱۱ رقمی خود (با شروع 09) را در کادر زیر وارد کنید.'
      );
    }
  };

  const handleVerifyTelegramPhone = () => {
    const normalized = normalizePhoneDigits(phoneNumber);
    if (!/^09\d{9}$/.test(normalized)) {
      playError();
      setPhoneError('لطفاً شماره موبایل ۱۱ رقمی معتبر با پیش‌شماره 09 وارد کنید (مثال: 09151234567).');
      return;
    }
    setPhoneNumber(normalized);
    setPhoneError('');
    playFanfare();
    setIsPhoneVerified(true);
  };

  const handleFinish = async () => {
    if (inFlightRequestRef.current || isSubmittingRegistration) return;
    const normalizedPhone = normalizePhoneDigits(phoneNumber);
    if (!/^09\d{9}$/.test(normalizedPhone)) {
      playError();
      setPhoneError('لطفاً شماره موبایل ۱۱ رقمی معتبر با پیش‌شماره 09 وارد کنید (مثال: 09151234567).');
      return;
    }
    setPhoneNumber(normalizedPhone);
    setPhoneError('');
    setIsPhoneVerified(true);
    inFlightRequestRef.current = true;
    setIsSubmittingRegistration(true);

    try {
      const isFirstRegistration = !currentProfile.onboardingCompleted;
      const cleanRef = referralCode.trim().toUpperCase().replace(/^REF_/i, 'REF-');
      const refBonus = isFirstRegistration && cleanRef.startsWith('REF-') ? 5 : 0;
      const nextScore = isFirstRegistration
        ? Math.max(0, Number(currentProfile.score) || 0) + 5 + refBonus
        : Math.max(0, Number(currentProfile.score) || 0);
      const levelInfo = calculateLevelFromScore(nextScore);
      const tgUser = getRealTelegramUser();
      const resolvedTgId =
        tgUser?.id ||
        (typeof window !== 'undefined' &&
        window.Telegram?.WebApp?.initDataUnsafe?.user?.id
          ? String(window.Telegram.WebApp.initDataUnsafe.user.id)
          : currentProfile.telegramUserId || `web-user-${studentId.trim()}`);

      const cleanFirst = firstName.trim();
      const cleanLast = lastName.trim();
      const cleanFull = `${cleanFirst} ${cleanLast}`.trim();
      const cleanStudentId = studentId.trim();

      const candidateProfile: UserProfile = {
        ...currentProfile,
        id: currentProfile.id && currentProfile.id !== 'usr-guest' ? currentProfile.id : `usr-${cleanStudentId}`,
        avatar: selectedAvatar,
        firstName: cleanFirst,
        lastName: cleanLast,
        fullName: cleanFull,
        studentId: cleanStudentId,
        cohortYear: detectedCohort || '۱۴۰۲',
        verifiedTelegramPhone: normalizedPhone,
        score: nextScore,
        level: levelInfo.level,
        rankTitle: levelInfo.rankTitle,
        telegramUserId: resolvedTgId,
        telegramUsername: tgUser?.username || currentProfile.telegramUsername || '',
        onboardingCompleted: true,
        kycStatus: currentProfile.kycStatus || 'verified',
        referralCode: `REF-${resolvedTgId}`,
        referredBy: cleanRef || undefined,
      };

      // Immediately persist registration snapshot in localStorage as requested
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            'ie_registered_profile_snapshot_v17',
            JSON.stringify({
              firstName: cleanFirst,
              lastName: cleanLast,
              fullName: cleanFull,
              studentId: cleanStudentId,
              phone: normalizedPhone,
              telegramUserId: resolvedTgId,
            })
          );
          window.localStorage.setItem(
            'ie_student_profile_v6',
            JSON.stringify(candidateProfile)
          );
          window.localStorage.setItem('ie_onboarding_completed_v6', 'true');
        }
      } catch {
        // Ignore storage restrictions
      }

      const botRes = await registerStudentProfileOnBot(
        candidateProfile,
        existingStudents,
        cleanRef
      );

      if (!botRes.ok && botRes.errorCode === 'DUPLICATE_STUDENT_ID') {
        playError();
        setStep(3);
        setIsDuplicateStudentId(true);
        setIdError(
          '⛔ این شماره دانشجویی قبلاً ثبت شده است! با هر شماره دانشجویی فقط یک اکانت می‌توان ساخت.'
        );
        setDisputeName(candidateProfile.fullName);
        setDisputePhone(candidateProfile.verifiedTelegramPhone);
        return;
      }

      playFanfare();
      onComplete(botRes.profile || candidateProfile, botRes.students, cleanRef || undefined);
      await onRefreshFromServer?.();
      onClose();
    } finally {
      inFlightRequestRef.current = false;
      setIsSubmittingRegistration(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in select-none">
      <div
        className={`w-full max-w-md rounded-3xl border ${
          isNight
            ? 'bg-[#141C24] border-[#253247] text-[#F6F1E7]'
            : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]'
        } shadow-2xl overflow-hidden flex flex-col max-h-[92vh]`}
      >
        {/* Progress Header */}
        <div
          className={`p-4 border-b flex items-center justify-between ${
            isNight ? 'border-[#253247] bg-[#101622]' : 'border-[#C8BFA8] bg-[#EAE3D2]'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              dir="ltr"
              className="px-2 h-6 rounded-lg bg-[#D4AB58] text-[#101622] font-mono font-black text-xs flex items-center justify-center"
            >
              {step}/4
            </span>
            <span className="font-bold text-sm">ثبت‌نام و انتخاب آواتار دانشجویی</span>
          </div>
          <button
            onClick={() => {
              playTick();
              onClose();
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-current/10 active:scale-95 cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator Bar */}
        <div className="w-full h-1.5 bg-black/20 flex">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`flex-1 transition-all duration-300 ${
                i <= step ? 'bg-[#D4AB58]' : 'bg-transparent'
              }`}
            />
          ))}
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* STEP 1: Dynamic Student Avatar Selection */}
          {step === 1 && (
            <div className="space-y-4 text-center">
              <div className="w-20 h-20 mx-auto rounded-2xl bg-current/5 border border-current/10 flex items-center justify-center p-2">
                <PixelImage
                  filename="04_char_welcome.png"
                  alt="خوش‌آمدید"
                  className="w-16 h-16 object-contain"
                />
              </div>

              <div>
                <h3 className="font-bold text-base">آواتار پیکسلی خودت رو انتخاب کن</h3>
                <p className="text-xs opacity-75 mt-1">
                  شخصیت نمادین تو در رتبه‌بندی، کارت کارگاه‌ها و پروفایل نمایش داده می‌شود ({availableAvatars.length} آواتار فعال).
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 max-h-60 overflow-y-auto pr-1">
                {availableAvatars.map((av, idx) => {
                  const isSelected = selectedAvatar === av.imageUrl;
                  const charLabel = getCleanCharacterLabel(av.title, idx);
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => handleSelectAvatar(av.imageUrl)}
                      className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-2 relative cursor-pointer ${
                        isSelected
                          ? 'border-[#D4AB58] bg-[#D4AB58]/15 shadow-[0_0_15px_rgba(212,171,88,0.25)]'
                          : isNight
                          ? 'border-white/10 bg-white/5 hover:border-white/25'
                          : 'border-[#C8BFA8] bg-[#FFFFFF] hover:border-[#354B40]'
                      }`}
                    >
                      {isSelected && (
                        <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#D4AB58] text-[#101622] flex items-center justify-center text-xs">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                      <div className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center border border-current/10 bg-black/15">
                        <PixelImage
                          filename={av.imageUrl}
                          alt={charLabel}
                          className="w-14 h-14 object-contain"
                        />
                      </div>
                      <span className="text-xs font-black truncate max-w-full">{charLabel}</span>
                    </button>
                  );
                })}
              </div>

              {isEditingExisting ? (
                <div className="space-y-3 pt-2">
                  <div className="p-3 rounded-2xl bg-amber-500/15 border border-[#D4AB58]/50 text-xs font-bold text-right leading-relaxed">
                    🔒 مشخصات هویتی شما ({currentProfile.fullName} • کد دانشجویی:{' '}
                    {currentProfile.studentId}) ثبت و قفل شده است و قابل تغییر نیست. از این بخش فقط می‌توانید آواتار پروفایل خود را تغییر دهید.
                  </div>
                  <PushButton
                    variant="gold"
                    fullWidth
                    onClick={() => {
                      playFanfare();
                      onComplete({ avatar: selectedAvatar });
                      onClose();
                    }}
                    icon={<Check className="w-4 h-4" />}
                  >
                    ذخیره آواتار جدید ✨
                  </PushButton>
                </div>
              ) : (
                <div className="pt-3">
                  <PushButton
                    variant="gold"
                    fullWidth
                    onClick={() => {
                      playTick();
                      setStep(2);
                    }}
                    icon={<ArrowLeft className="w-4 h-4" />}
                  >
                    ادامه مرحله بعد
                  </PushButton>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Strict Persian Names (Empty value, placeholder only) */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="text-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#354B40]/30 text-[#7FB69E] flex items-center justify-center border border-[#7FB69E]/30 mb-2">
                  <User className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-base">نام و نام خانوادگی رسمی</h3>
                <p className="text-xs opacity-75 mt-1">
                  جهت صدور گواهینامه‌های رسمی معتبر انجمن علمی (فقط حروف فارسی)
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 opacity-80">
                    نام (فارسی):
                  </label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      setNameError('');
                    }}
                    placeholder="مثال: علی"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-all ${
                      isNight
                        ? 'bg-[#101622] border-[#253247] text-[#F6F1E7] focus:border-[#D4AB58]'
                        : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] focus:border-[#354B40]'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 opacity-80">
                    نام خانوادگی (فارسی):
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      setNameError('');
                    }}
                    placeholder="مثال: محمدی"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none transition-all ${
                      isNight
                        ? 'bg-[#101622] border-[#253247] text-[#F6F1E7] focus:border-[#D4AB58]'
                        : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] focus:border-[#354B40]'
                    }`}
                  />
                </div>
              </div>

              {nameError && (
                <div className="p-2.5 rounded-xl bg-[#E77F6E]/10 border border-[#E77F6E]/30 text-xs text-[#E77F6E]">
                  {nameError}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <PushButton
                  variant="secondary"
                  onClick={() => {
                    playTick();
                    setStep(1);
                  }}
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  قبلی
                </PushButton>
                <PushButton
                  variant="gold"
                  fullWidth
                  onClick={handleNameNext}
                  disabled={!firstName.trim() || !lastName.trim()}
                  icon={<ArrowLeft className="w-4 h-4" />}
                >
                  تأیید و مرحله بعد
                </PushButton>
              </div>
            </div>
          )}

          {/* STEP 3: Student ID, Instant Cohort Recognition & Duplicate ID Dispute Ticket */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="text-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 text-[#D4AB58] flex items-center justify-center border border-amber-500/30 mb-2">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-base">شماره دانشجویی و ورودی</h3>
                <p className="text-xs opacity-75 mt-1">
                  سال ورود شما از روی پیش‌شماره به طور خودکار استخراج می‌گردد.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 opacity-80">
                  شماره دانشجویی (۱۰ رقمی):
                </label>
                <input
                  type="text"
                  value={studentId}
                  onChange={handleStudentIdChange}
                  placeholder="مثال: 402123456"
                  maxLength={14}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tracking-widest text-center focus:outline-none transition-all ${
                    isNight
                      ? 'bg-[#101622] border-[#253247] text-[#F6F1E7] focus:border-[#D4AB58]'
                      : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] focus:border-[#354B40]'
                  }`}
                  dir="ltr"
                />
              </div>

              {detectedCohort && !isDuplicateStudentId && (
                <div className="p-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-amber-500/20 border-2 border-[#D4AB58] text-center space-y-1 shadow-[0_0_15px_rgba(212,171,88,0.25)] animate-fade-in">
                  <span className="text-base">🎓</span>
                  <div className="text-sm font-bold text-[#D4AB58]">
                    ورودی {detectedCohort} به صورت هوشمند شناسایی شد!
                  </div>
                  <p className="text-[11px] opacity-80">
                    دسترسی به گروه‌ها و رویدادهای مختص دانشجویان ورودی {detectedCohort} فعال می‌گردد.
                  </p>
                </div>
              )}

              {idError && (
                <div className="space-y-2.5 animate-fade-in">
                  <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/60 text-xs font-bold text-rose-200 leading-relaxed">
                    {idError}
                  </div>

                  {isDuplicateStudentId && (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          playTick();
                          setShowDisputeForm((prev) => !prev);
                        }}
                        className="w-full py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border-2 border-[#D4AB58] text-[#D4AB58] text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          🚨 من هنوز ثبت‌نام نکرده‌ام اما از شماره دانشجویی من استفاده شده (ثبت تیکت اعتراض)
                        </span>
                      </button>

                      {showDisputeForm && (
                        <form
                          onSubmit={handleSubmitDisputeTicket}
                          className={`p-3.5 rounded-2xl border space-y-2.5 text-xs animate-fade-in ${
                            isNight
                              ? 'bg-[#101622] border-[#D4AB58]/50 text-[#F6F1E7]'
                              : 'bg-[#FFFFFF] border-[#8F6B24] text-[#14201B]'
                          }`}
                        >
                          <div className="font-black text-[#D4AB58]">
                            📝 فرم ثبت تیکت فوری اعتراض شماره دانشجویی ({studentId}):
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold mb-1">
                              نام و نام خانوادگی شما:
                            </label>
                            <input
                              type="text"
                              value={disputeName}
                              onChange={(e) => setDisputeName(e.target.value)}
                              placeholder="مثال: علی محمدی"
                              className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                isNight
                                  ? 'bg-[#141C24] border-[#253247] text-[#F6F1E7]'
                                  : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]'
                              }`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold mb-1">
                              شماره تماس مستقیم:
                            </label>
                            <input
                              type="tel"
                              dir="ltr"
                              value={disputePhone}
                              onChange={(e) => setDisputePhone(e.target.value)}
                              placeholder="مثال: 09151234567"
                              className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold text-center ${
                                isNight
                                  ? 'bg-[#141C24] border-[#253247] text-[#F6F1E7]'
                                  : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]'
                              }`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold mb-1">
                              توضیحات شما برای ادمین انجمن:
                            </label>
                            <textarea
                              rows={2}
                              value={disputeExplanation}
                              onChange={(e) => setDisputeExplanation(e.target.value)}
                              placeholder="توضیح دهید که این شماره دانشجویی متعلق به شماست..."
                              className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                isNight
                                  ? 'bg-[#141C24] border-[#253247] text-[#F6F1E7]'
                                  : 'bg-[#FAF7F0] border-[#C8BFA8] text-[#14201B]'
                              }`}
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={
                              isSubmittingDispute ||
                              !disputeName.trim() ||
                              !disputePhone.trim() ||
                              !disputeExplanation.trim()
                            }
                            className="w-full py-2.5 rounded-xl bg-[#D4AB58] text-[#101622] font-black text-xs cursor-pointer disabled:opacity-50"
                          >
                            {isSubmittingDispute
                              ? 'در حال ارسال تیکت فوری...'
                              : '🚀 ارسال تیکت اعتراض فوری برای ادمین'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {disputeSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 text-xs font-bold leading-relaxed animate-fade-in">
                  {disputeSuccessMsg}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <PushButton
                  variant="secondary"
                  onClick={() => {
                    playTick();
                    setStep(2);
                  }}
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  قبلی
                </PushButton>
                <PushButton
                  variant="gold"
                  fullWidth
                  onClick={handleIdNext}
                  disabled={!studentId.trim()}
                  icon={<ArrowLeft className="w-4 h-4" />}
                >
                  مرحله آخر
                </PushButton>
              </div>
            </div>
          )}

          {/* STEP 4: Direct Telegram Phone Capture + Active Manual 11-Digit 09 Input & Registration Submit */}
          {step === 4 && (
            <div className="space-y-4 text-center">
              <div className="relative inline-block">
                <div className="w-24 h-24 mx-auto rounded-3xl bg-current/5 border border-current/10 flex items-center justify-center p-2">
                  <PixelImage
                    filename="06_char_victory.png"
                    alt="جشن موفقیت"
                    className="w-20 h-20 object-contain"
                  />
                </div>
                <div className="absolute -bottom-1 -left-1 bg-[#D4AB58] text-black p-1 rounded-full shadow">
                  <Sparkles className="w-4 h-4" />
                </div>
              </div>

              <div>
                <h3 className="font-bold text-base">تأیید شماره تماس و جایزه خوش‌آمدگویی!</h3>
                <p className="text-xs opacity-75 mt-1">
                  ثبت شماره همراه جهت احراز هویت در ربات تلگرام و دریافت بلیط کارگاه‌ها
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#354B40] border border-[#7FB69E]/50 flex items-center gap-3 text-right text-[#F6F1E7]">
                <div className="w-10 h-10 rounded-xl bg-[#D4AB58]/20 flex items-center justify-center text-[#D4AB58] flex-shrink-0">
                  <Gift className="w-5 h-5 animate-bounce" />
                </div>
                <div>
                  <div className="font-bold text-xs text-[#D4AB58]">+۵ امتیاز هدیه خوش‌آمدگویی!</div>
                  <p className="text-[11px] text-[#E2ECE7]">
                    به محض اتمام ثبت‌نام، به امتیازات کاربری شما افزوده می‌شود.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-current/5 border border-current/10 text-right space-y-2.5">
                <button
                  type="button"
                  onClick={handleRequestContactFromTelegram}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#354B40] hover:bg-[#3f5a4d] text-xs font-black text-[#F6F1E7] border-2 border-[#D4AB58] flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer shadow"
                >
                  <Phone className="w-4 h-4 text-[#D4AB58]" />
                  <span>📱 دریافت خودکار شماره از تلگرام</span>
                </button>

                <label className="block text-xs font-semibold opacity-85 pt-1">
                  یا ورود مستقیم شماره موبایل ۱۱ رقمی (با پیش‌شماره 09):
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phoneNumber}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPhoneNumber(val);
                    setPhoneError('');
                    const norm = normalizePhoneDigits(val);
                    if (/^09\d{9}$/.test(norm)) {
                      setIsPhoneVerified(true);
                    }
                  }}
                  placeholder="مثال: 09151234567"
                  maxLength={14}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tracking-wider text-center focus:outline-none transition-all ${
                    isNight
                      ? 'bg-[#101622] border-[#253247] text-[#F6F1E7] focus:border-[#D4AB58]'
                      : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] focus:border-[#354B40]'
                  }`}
                />

                {phoneError && (
                  <div className="text-xs font-bold text-[#E77F6E] leading-relaxed">
                    {phoneError}
                  </div>
                )}

                {!isPhoneVerified ? (
                  <button
                    type="button"
                    onClick={handleVerifyTelegramPhone}
                    className="w-full py-2 px-3 rounded-xl bg-[#253247] hover:bg-[#2F3F59] text-xs font-bold text-[#F6F1E7] border border-[#354661] flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>تأیید شماره موبایل واردشده</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-bold bg-emerald-950/40 p-2 rounded-xl border border-emerald-800">
                    <Check className="w-4 h-4" />
                    <span>شماره تماس با موفقیت تأیید گردید.</span>
                  </div>
                )}
                <div className="pt-2 border-t border-current/10 space-y-1.5">
                  <label className="block text-xs font-bold text-[#D4AB58]">
                    🎁 کد دعوت دوست (اختیاری - دریافت +۵ امتیاز هدیه ورود):
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="مثال: REF-12345678"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono tracking-wider text-center focus:outline-none transition-all ${
                      isNight
                        ? 'bg-[#101622] border-[#253247] text-[#F6F1E7] focus:border-[#D4AB58]'
                        : 'bg-[#FFFFFF] border-[#C8BFA8] text-[#14201B] focus:border-[#354B40]'
                    }`}
                  />
                  {referralCode.trim().startsWith('REF-') && (
                    <div className="text-[11px] font-bold text-emerald-400">
                      ✨ کد دعوت شناسایی شد! در صورت تایید، +۵ امتیاز هدیه به شما و +۱۰ امتیاز به معرف اعطا می‌گردد.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <PushButton
                  variant="secondary"
                  onClick={() => {
                    playTick();
                    setStep(3);
                  }}
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  قبلی
                </PushButton>
                <PushButton
                  variant="gold"
                  size="lg"
                  fullWidth
                  disabled={isSubmittingRegistration || !phoneNumber.trim()}
                  onClick={handleFinish}
                  icon={<Sparkles className="w-5 h-5" />}
                >
                  {isSubmittingRegistration
                    ? 'در حال ثبت در سرور ربات...'
                    : 'تکمیل ثبت‌نام و ورود ✨'}
                </PushButton>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

