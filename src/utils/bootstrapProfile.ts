/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Pure Bootstrap Profile Normalization & Verified-Student Onboarding Routing
 */

import { KycStatus, UserProfile } from '../types';
import { extractCohortFromStudentId } from './security';

export interface RawBootstrapProfile extends Partial<UserProfile> {
  name?: string;
  entryYear?: string | number;
  phone?: string;
  telegramId?: string | number;
}

export interface NormalizedBootstrapProfile extends Partial<UserProfile> {
  /** Preserves exact avatar string from server ("" when not chosen yet). */
  avatar: string;
}

export interface BootstrapOnboardingDecision {
  isPreRegisteredFromBot: boolean;
  needsAvatarOnly: boolean;
  needsFullOnboarding: boolean;
  shouldBlockWithKyc: boolean;
  resolvedAvatar: string;
  normalizedProfile?: NormalizedBootstrapProfile;
}

const VALID_KYC_STATUSES: ReadonlySet<KycStatus> = new Set([
  'verified',
  'pending_review',
  'required',
  'kyc_locked',
]);

const PLACEHOLDER_NAMES = new Set([
  'دانشجوی مهندسی صنایع',
  'دانشجو',
  'کاربر جدید',
  'مهمان',
]);

function cleanString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const clean = fullName.trim().replace(/\s+/g, ' ');
  if (!clean) return { firstName: '', lastName: '' };
  const parts = clean.split(' ');
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

/**
 * Normalizes a raw profile object returned by GET /api/miniapp/bootstrap
 * supporting both canonical miniapp keys (fullName, cohortYear, verifiedTelegramPhone, telegramUserId)
 * and Telegram bot KV keys (name, entryYear, phone, telegramId).
 *
 * IMPORTANT: Never invents a default avatar so callers can reliably detect `!avatar`.
 */
export function normalizeBootstrapProfile(
  rawProfile?: RawBootstrapProfile | Record<string, unknown> | null,
  fallbackTelegramId?: string
): NormalizedBootstrapProfile | undefined {
  if (!rawProfile || typeof rawProfile !== 'object') {
    return undefined;
  }

  const raw = rawProfile as RawBootstrapProfile & Record<string, unknown>;
  const rawFullName =
    cleanString(raw.fullName) ||
    cleanString(raw.name) ||
    `${cleanString(raw.firstName)} ${cleanString(raw.lastName)}`.trim();

  const split = splitFullName(rawFullName);
  const firstName = cleanString(raw.firstName) || split.firstName;
  const lastName = cleanString(raw.lastName) || split.lastName;
  const studentId = cleanString(raw.studentId);

  let cohortYear = cleanString(raw.cohortYear) || cleanString(raw.entryYear);
  if (!cohortYear && studentId.length >= 6) {
    const extracted = extractCohortFromStudentId(studentId);
    if (extracted.cohort) {
      cohortYear = extracted.cohort;
    }
  }

  const verifiedTelegramPhone =
    cleanString(raw.verifiedTelegramPhone) || cleanString(raw.phone);

  const rawTgId =
    cleanString(raw.telegramUserId) ||
    cleanString(raw.telegramId) ||
    cleanString(fallbackTelegramId);

  const rawKyc = cleanString(raw.kycStatus) as KycStatus;
  const kycStatus = VALID_KYC_STATUSES.has(rawKyc) ? rawKyc : undefined;

  const avatar = cleanString(raw.avatar);

  const rawScore =
    typeof raw.score === 'number' && Number.isFinite(raw.score) && raw.score >= 0
      ? raw.score
      : undefined;

  return {
    ...(raw as Partial<UserProfile>),
    ...(cleanString(raw.id) ? { id: cleanString(raw.id) } : {}),
    firstName,
    lastName,
    fullName: rawFullName,
    studentId,
    ...(cohortYear ? { cohortYear } : {}),
    verifiedTelegramPhone,
    ...(rawTgId ? { telegramUserId: rawTgId } : {}),
    ...(cleanString(raw.telegramUsername)
      ? { telegramUsername: cleanString(raw.telegramUsername) }
      : {}),
    ...(kycStatus ? { kycStatus } : {}),
    ...(rawScore !== undefined ? { score: rawScore } : {}),
    avatar,
  };
}

/**
 * Checks whether the student is already registered or verified in the Telegram Bot:
 * - Has a real name (`name`/`fullName`) AND a valid `studentId` (>= 6 chars), OR
 * - `kycStatus === 'verified'` or `'pending_review'`.
 */
export function isBotPreRegisteredStudent(
  rawProfile?: RawBootstrapProfile | Record<string, unknown> | null
): boolean {
  const normalized = normalizeBootstrapProfile(rawProfile);
  if (!normalized) return false;

  if (
    normalized.kycStatus === 'verified' ||
    normalized.kycStatus === 'pending_review'
  ) {
    return true;
  }

  const hasMeaningfulName = Boolean(
    normalized.fullName &&
      normalized.fullName.length >= 2 &&
      !PLACEHOLDER_NAMES.has(normalized.fullName)
  );
  const hasStudentId = Boolean(
    normalized.studentId && normalized.studentId.length >= 6
  );

  return hasMeaningfulName && hasStudentId;
}

/**
 * Resolves exact onboarding & KYC routing after GET /api/miniapp/bootstrap settles.
 */
export function resolveBootstrapOnboardingDecision(params: {
  rawProfile?: RawBootstrapProfile | Record<string, unknown> | null;
  fallbackTelegramId?: string;
  hasValidLocalProfile: boolean;
  localAvatar?: string;
  isOnboardingDone: boolean;
  completedProfileFlag?: boolean;
}): BootstrapOnboardingDecision {
  const normalized = normalizeBootstrapProfile(
    params.rawProfile,
    params.fallbackTelegramId
  );
  const isPreRegisteredFromBot = isBotPreRegisteredStudent(normalized);

  if (isPreRegisteredFromBot && normalized) {
    const serverAvatar = cleanString(normalized.avatar);
    const localAvatar = cleanString(params.localAvatar);
    const resolvedAvatar = serverAvatar || localAvatar;

    return {
      isPreRegisteredFromBot: true,
      needsAvatarOnly: !resolvedAvatar,
      needsFullOnboarding: false,
      shouldBlockWithKyc: false,
      resolvedAvatar,
      normalizedProfile: normalized,
    };
  }

  const hasCompletedOnServer = Boolean(
    params.completedProfileFlag ||
      normalized?.onboardingCompleted ||
      (normalized?.studentId && normalized.studentId.length >= 6)
  );

  if (hasCompletedOnServer && normalized) {
    const serverAvatar = cleanString(normalized.avatar);
    const localAvatar = cleanString(params.localAvatar);
    const resolvedAvatar = serverAvatar || localAvatar;
    return {
      isPreRegisteredFromBot: true,
      needsAvatarOnly: !resolvedAvatar,
      needsFullOnboarding: false,
      shouldBlockWithKyc: false,
      resolvedAvatar,
      normalizedProfile: normalized,
    };
  }

  return {
    isPreRegisteredFromBot: false,
    needsAvatarOnly: false,
    needsFullOnboarding: !params.hasValidLocalProfile && !params.isOnboardingDone,
    shouldBlockWithKyc: false,
    resolvedAvatar: cleanString(params.localAvatar),
    normalizedProfile: normalized,
  };
}
