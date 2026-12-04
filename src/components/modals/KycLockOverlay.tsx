/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Full-Screen KYC Security Lock Screen for Student ID Verification
 * Enforces strict MIME (JPG/PNG/WebP), <= 4 MB size, Magic Bytes & Dimension validation
 */

import React, { useState } from 'react';
import { AdminReceiptItem, KycStatus, ThemeMode } from '../../types';
import { PixelImage, compressImageFileToDataUrl } from '../PixelImage';
import { PushButton } from '../ui/PushButton';
import { playError, playFanfare, playTick } from '../../utils/soundEngine';
import {
  isMasterAdminTelegramUser,
  isProtectedMasterAccount,
  validateUploadedImageFile,
} from '../../utils/security';
import { uploadKycCardToBot } from '../../utils/apiBridge';
import {
  ShieldAlert,
  Upload,
  Clock,
  IdCard,
  RefreshCw,
} from 'lucide-react';

interface KycLockOverlayProps {
  status: KycStatus;
  themeMode: ThemeMode;
  onUpdateStatus: (newStatus: KycStatus) => void;
  studentId?: string;
  fullName?: string;
  cohortYear?: string;
  onSubmitKycCard?: (item: AdminReceiptItem) => void;
  onRefreshFromServer?: () => Promise<void> | void;
}

export const KycLockOverlay: React.FC<KycLockOverlayProps> = ({
  status,
  themeMode,
  onUpdateStatus,
  studentId = '---',
  fullName = 'دانشجوی مهندسی صنایع',
  cohortYear = '۱۴۰۲',
  onSubmitKycCard,
  onRefreshFromServer,
}) => {
  const isNight = themeMode === 'night';
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // 100% Permanent Immunity for Chief Admin (Telegram ID: 629890497) or already verified accounts
  if (
    status === 'verified' ||
    isMasterAdminTelegramUser() ||
    isProtectedMasterAccount({ studentId })
  ) {
    return null;
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    const validation = await validateUploadedImageFile(file);
    if (!validation.valid) {
      playError();
      setUploadError(validation.error || 'فایل انتخاب‌شده معتبر نیست.');
      setSelectedImage(null);
      e.target.value = '';
      return;
    }

    playTick();
    try {
      // Compress via Canvas to standard JPEG Base64 (quality: 0.7, max width 800px)
      const compressed = await compressImageFileToDataUrl(file, 800, 'image/jpeg', 0.7);
      setSelectedImage(compressed);
    } catch {
      playError();
      setUploadError('خطا در خواندن تصویر کارت دانشجویی. لطفاً تصویر دیگری انتخاب کنید.');
      setSelectedImage(null);
    }
  };

  const handleSubmitForReview = async () => {
    if (!selectedImage || isSubmitting) return;
    setIsSubmitting(true);
    setUploadError(null);
    playTick();

    const itemId = `kyc-${Date.now()}`;
    const trackingCode = `KYC-${Math.floor(1000 + Math.random() * 9000)}`;

    try {
      const res = await uploadKycCardToBot({
        itemId,
        studentId,
        studentName: fullName,
        cohortYear,
        trackingCode,
        imageBase64: selectedImage,
      });

      if (!res.ok) {
        playError();
        setUploadError('خطا در ارسال تصویر، لطفاً اینترنت خود را چک کرده و دوباره تلاش کنید');
        return;
      }

      onSubmitKycCard?.({
        id: itemId,
        studentId,
        studentName: fullName,
        cohortYear,
        type: 'student_card',
        title: `تایید کارت دانشجویی ورودی ${cohortYear} (${fullName})`,
        trackingCode,
        submittedAt: 'همین الان',
        status: 'pending',
        imageUrl: selectedImage,
        receiptImageUrl: selectedImage,
        imageBase64: selectedImage,
      });
      onUpdateStatus('pending_review');
      playFanfare();
    } catch {
      playError();
      setUploadError('خطا در ارسال تصویر، لطفاً اینترنت خود را چک کرده و دوباره تلاش کنید');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto overflow-x-hidden p-4 sm:p-6 animate-fade-in select-none ${
        isNight ? 'bg-[#0C121D] text-[#F6F1E7]' : 'bg-[#FAF7F0] text-[#14201B]'
      }`}
    >
      <div className="max-w-md mx-auto w-full my-auto py-6 space-y-5">
        {/* Shield / Mascot Header */}
        <div className="text-center space-y-3">
          <div className="relative inline-block">
            <div
              className={`w-24 h-24 mx-auto rounded-3xl border-2 border-[#D4AB58] flex items-center justify-center p-3 shadow-[0_0_25px_rgba(212,171,88,0.25)] ${
                isNight ? 'bg-[#1A2424]' : 'bg-[#FFFFFF]'
              }`}
            >
              <PixelImage
                filename="20_badge_shield.png"
                alt="قفل احراز هویت"
                className="w-16 h-16 object-contain"
              />
            </div>
            <div
              className={`absolute -bottom-2 -right-2 bg-[#9E2A2B] text-white p-1.5 rounded-full border-2 shadow ${
                isNight ? 'border-[#101622]' : 'border-[#FAF7F0]'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>

          <div>
            <h2
              className={`text-xl font-bold ${
                isNight ? 'text-[#F6F1E7]' : 'text-[#14201B]'
              }`}
            >
              احراز هویت کارت دانشجویی فردوسی
            </h2>
            <p
              className={`text-xs mt-1 ${
                isNight ? 'text-[#91B5BE]' : 'text-[#3D5249]'
              }`}
            >
              جهت حفظ امنیت سامانه انجمن مهندسی صنایع، دسترسی منوط به تایید تصویر کارت دانشجویی است.
            </p>
          </div>
        </div>

        {/* Student Info Pill */}
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs ${
            isNight
              ? 'bg-[#1A2424] border-[#253247]'
              : 'bg-[#FFFFFF] border-[#C8BFA8] shadow-sm'
          }`}
        >
          <div>
            <span className="opacity-65 block text-[10px]">دانشجوی متقاضی:</span>
            <span
              className={`font-bold ${
                isNight ? 'text-[#F6F1E7]' : 'text-[#14201B]'
              }`}
            >
              {fullName}
            </span>
          </div>
          <div className="text-left">
            <span className="opacity-65 block text-[10px]">شماره دانشجویی:</span>
            <span
              className={`font-bold font-mono tracking-wider ${
                isNight ? 'text-[#D4AB58]' : 'text-[#8F6B24]'
              }`}
            >
              {studentId}
            </span>
          </div>
        </div>

        {/* Body by Status */}
        {status === 'pending_review' ? (
          <div
            className={`p-5 rounded-2xl border text-center space-y-3 ${
              isNight
                ? 'bg-[#16576B]/20 border-[#16576B]'
                : 'bg-[#E9F3F5] border-[#78A6B2]'
            }`}
          >
            <div
              className={`w-12 h-12 mx-auto rounded-full flex items-center justify-center ${
                isNight
                  ? 'bg-[#16576B]/40 text-[#91B5BE]'
                  : 'bg-[#16576B]/15 text-[#16576B]'
              }`}
            >
              <Clock className="w-6 h-6 animate-spin" style={{ animationDuration: '6s' }} />
            </div>
            <div>
              <h3
                className={`font-bold text-sm ${
                  isNight ? 'text-[#91B5BE]' : 'text-[#134B5C]'
                }`}
              >
                مدارک شما در صف بررسی انجمن علمی مهندسی صنایع قرار دارد
              </h3>
              <p
                className={`text-xs mt-1 leading-relaxed ${
                  isNight ? 'text-zinc-300' : 'text-[#2D443B]'
                }`}
              >
                تصویر کارت دانشجویی شما با موفقیت دریافت و به کارتابل ادمین در ربات تلگرام و مینی‌اپ ارسال شد. به محض تایید توسط ادمین (در ربات یا مینی‌اپ)، حساب شما به صورت خودکار و آنی فعال می‌شود.
              </p>
            </div>
            {onRefreshFromServer && (
              <PushButton
                variant="gold"
                size="sm"
                fullWidth
                disabled={isCheckingStatus}
                onClick={async () => {
                  playTick();
                  setIsCheckingStatus(true);
                  try {
                    await onRefreshFromServer();
                  } finally {
                    setIsCheckingStatus(false);
                  }
                }}
                icon={
                  <RefreshCw
                    className={`w-4 h-4 ${isCheckingStatus ? 'animate-spin' : ''}`}
                  />
                }
              >
                {isCheckingStatus
                  ? 'در حال استعلام آنی از ربات...'
                  : '🔄 بررسی فوری وضعیت تایید از سرور ربات'}
              </PushButton>
            )}
            <div
              className={`pt-2 border-t ${
                isNight ? 'border-white/10' : 'border-[#16576B]/20'
              }`}
            >
              <span
                className={`text-[11px] ${
                  isNight ? 'text-zinc-400' : 'text-[#3D5249]'
                }`}
              >
                وضعیت: همگام‌سازی زنده با ربات انجمن علمی مهندسی صنایع (@Isefum)
              </span>
            </div>
          </div>
        ) : (
          <div
            className={`p-5 rounded-2xl border space-y-4 ${
              isNight
                ? 'bg-[#1A2424] border-[#253247]'
                : 'bg-[#FFFFFF] border-[#C8BFA8] shadow-sm'
            }`}
          >
            <div
              className={`flex items-center gap-2 text-xs font-bold ${
                isNight ? 'text-[#D4AB58]' : 'text-[#8F6B24]'
              }`}
            >
              <IdCard className="w-4 h-4 shrink-0" />
              <span>بارگذاری تصویر کارت فیزیکی دانشجویی (JPG / PNG / WebP حداکثر ۴ مگابایت)</span>
            </div>

            {uploadError && (
              <div
                className={`p-3 rounded-xl border text-xs font-bold leading-5 space-y-2 ${
                  isNight
                    ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#FCA5A5]'
                    : 'bg-rose-50 border-rose-300 text-rose-700'
                }`}
              >
                <div>{uploadError}</div>
                {selectedImage && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSubmitForReview}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer ${
                      isNight
                        ? 'bg-[#EF4444]/25 hover:bg-[#EF4444]/35 text-white border border-[#EF4444]/50'
                        : 'bg-rose-600 hover:bg-rose-700 text-white'
                    }`}
                  >
                    🔄 تلاش مجدد
                  </button>
                )}
              </div>
            )}

            {/* Upload Zone */}
            <div
              className={`border-2 border-dashed hover:border-[#D4AB58] rounded-xl p-4 text-center transition-colors ${
                isNight
                  ? 'border-[#253247] bg-[#101622]/40'
                  : 'border-[#C8BFA8] bg-[#FAF7F0]'
              }`}
            >
              {selectedImage ? (
                <div className="space-y-3">
                  <div
                    className={`h-32 rounded-lg flex items-center justify-center p-2 relative overflow-hidden border border-emerald-500/40 ${
                      isNight ? 'bg-black/40' : 'bg-[#EAE3D2]/60'
                    }`}
                  >
                    <img
                      src={selectedImage}
                      alt="پیش‌نمایش کارت دانشجویی"
                      className="max-h-full max-w-full object-contain rounded"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={`font-bold ${
                        isNight ? 'text-emerald-400' : 'text-emerald-700'
                      }`}
                    >
                      ✓ تصویر کارت تایید باینری شد و آماده ارسال است
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedImage(null);
                        setUploadError(null);
                      }}
                      className="text-[#D95D4E] underline hover:opacity-80 cursor-pointer font-bold"
                    >
                      تغییر تصویر
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload
                    className={`w-8 h-8 mx-auto ${
                      isNight ? 'text-[#91B5BE]' : 'text-[#354B40]'
                    }`}
                  />
                  <p
                    className={`text-xs ${
                      isNight ? 'text-zinc-300' : 'text-[#3D5249]'
                    }`}
                  >
                    تصویر واضح از روی کارت دانشجویی دانشگاه فردوسی مشهد بارگذاری نمایید
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <label
                      className={`cursor-pointer px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                        isNight
                          ? 'bg-[#253247] hover:bg-[#2F3F59] text-[#F6F1E7] border-[#354661]'
                          : 'bg-[#354B40] hover:bg-[#2B3D34] text-[#FAF7F0] border-[#26372F]'
                      }`}
                    >
                      انتخاب فایل تصویر کارت دانشجویی
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handleFileChange}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            <PushButton
              variant="gold"
              fullWidth
              disabled={!selectedImage || isSubmitting}
              onClick={handleSubmitForReview}
              icon={isSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            >
              {isSubmitting ? 'در حال ارسال به ربات و کارتابل ادمین...' : 'ارسال مدارک برای تأیید انجمن صنایع'}
            </PushButton>
          </div>
        )}
      </div>

      {/* Footer support notice */}
      <div className="text-center text-[11px] opacity-65 pb-2">
        کانال رسمی انجمن علمی مهندسی صنایع دانشگاه فردوسی مشهد (@Isefum)
      </div>
    </div>
  );
};
