/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Industrial Engineering Student Association - Telegram Mini App & Responsive Desktop Web App
 * Full End-to-End Real-Time State Synchronization:
 * - Real ISO/IEC 18004 QR Code Generation & Image Scanner + Separate Ticket History Page
 * - Receipts & Student ID Cards (KYC) Pending / Approved / Rejected Folders
 * - Two-Way User Lock/Unlock (Account Ban & KYC Lock) + Custom Arbitrary Point Addition/Deduction
 * - Scheduled Timers with Exact Start Date & One-Time Execution
 * - Dynamic Medal Creator & Universal Avatar Studio (Student & Professor Avatars)
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  AboutAssociationConfig,
  AdminReceiptItem,
  AdminStudentDossier,
  AdminUser,
  AvatarCatalogItem,
  BadgeItem,
  BotConfigSettings,
  CertificateInfo,
  ChannelAnnouncement,
  DEFAULT_ABOUT_CONFIG,
  DiscountRuleConfig,
  DiscountVoucher,
  EventItem,
  FeatureFlags,
  KycStatus,
  LootboxConfig,
  OnlineSessionUser,
  PointTransaction,
  Professor,
  ScheduledTimer,
  StudentIdDisputeTicket,
  SupportTicket,
  TabType,
  ThemeMode,
  TicketRecord,
  UserProfile,
  WeeklyQuest,
} from './types';
import {
  DEFAULT_CHANNEL_URL,
  DEFAULT_ISEFUM_ANNOUNCEMENTS,
  getSavedChannelUrl,
  loadStoredAnnouncements,
  saveChannelUrl,
  saveStoredAnnouncements,
  syncAnnouncementsFromTelegramChannel,
} from './utils/channelSync';
import {
  isSoundEnabled,
  playCoin,
  playError,
  toggleSound,
} from './utils/soundEngine';
import {
  MASTER_ADMIN_TELEGRAM_ID,
  applyAdminOverridesToStudents,
  clearAdminSession,
  computeStateChecksum,
  getAdminOverrideForStudent,
  getRealTelegramUser,
  getScopedStorageKey,
  getValidAdminSession,
  isFakeTestAccount,
  isMasterAdminTelegramUser,
  isProtectedMasterAccount,
  safeJsonParse,
  saveAdminStudentOverride,
  touchAdminSession,
  verifyStateIntegrity,
} from './utils/security';
import {
  DEFAULT_CERTIFICATES,
  DEFAULT_LOOTBOX_CONFIG,
  EXTENDED_BADGES,
  INITIAL_POINT_TRANSACTIONS,
  INITIAL_WEEKLY_QUESTS,
  calculateLevelFromScore,
} from './utils/gamification';
import {
  EVENTS_DATA,
  decrementEventCapacityOnRegistration,
  generateTicketPayload,
  normalizeEvent,
  normalizeEventsList,
} from './utils/events';
import {
  BOT_WORKER_BASE_URL,
  fetchMiniAppBootstrap,
  getLocalSiteSwitchesOverride,
  loadStoredBotConfig,
  loadStoredCustomUiTexts,
  loadStoredSupportChats,
  normalizeSupportTicketsList,
  resolveReceiptOrKycImageUrl,
  saveStoredBotConfig,
  saveStoredCustomUiTexts,
  saveStoredSupportChats,
  sendHeartbeatToBot,
  syncUserProfileToBot,
} from './utils/apiBridge';
import { resolveBootstrapOnboardingDecision } from './utils/bootstrapProfile';

// Error Boundary & Core UI
import { PixelErrorBoundary } from './components/ui/PixelErrorBoundary';
import { SectionMaintenanceBanner } from './components/ui/SectionMaintenanceBanner';

// Tab Views, Desktop Sidebar & Admin Panel
import { HomeTab } from './components/home/HomeTab';
import { EventsTab } from './components/events/EventsTab';
import { ProfileTab } from './components/profile/ProfileTab';
import { AchievementsTab } from './components/achievements/AchievementsTab';
import { BottomNav } from './components/layout/BottomNav';
import { DesktopSidebar } from './components/layout/DesktopSidebar';
import {
  AdminPanel,
  DEFAULT_ADMINS,
  DEFAULT_AVATARS_CATALOG,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_RECEIPTS,
  DEFAULT_STUDENTS,
  DEFAULT_TIMERS,
  mergeSiteSwitchesIntoFlags,
} from './components/admin/AdminPanel';
import { VisualTextEditorOverlay } from './components/admin/VisualTextEditorOverlay';

// Drawers & Modals
import { QuickMenuDrawer } from './components/ui/QuickMenuDrawer';
import { CheckoutDrawer } from './components/events/CheckoutDrawer';
import { AdminVaultModal } from './components/modals/AdminVaultModal';
import { KycLockOverlay } from './components/modals/KycLockOverlay';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { AnnouncementsDrawer } from './components/modals/AnnouncementsDrawer';
import { CurriculumModal } from './components/modals/CurriculumModal';
import { ProfessorsModal, PROFESSORS_DATA } from './components/modals/ProfessorsModal';
import {
  extractDeepLinkProfessorId,
  resolveProfessorsOrDefault,
  shouldFallbackToDefaultProfessors,
} from './utils/professors';
import {
  loadStoredChartProgress,
  normalizePassedCourseIds,
  saveStoredChartProgress,
} from './utils/curriculumEngine';
import { RemindersModal } from './components/modals/RemindersModal';
import { SupportModal } from './components/modals/SupportModal';

function sanitizeAdminsForStorage(list: AdminUser[]): AdminUser[] {
  return list.map((adm) => ({
    ...adm,
    personalPassword: '',
  }));
}

export const APP_STORAGE_VERSION = 'v17_clean';
const APP_STORAGE_VERSION_KEY = 'ie_app_storage_version';

const USER_STORAGE_KEY = 'ie_student_profile_v6';
const CHECKSUM_STORAGE_KEY = 'ie_student_checksum_v6';
const THEME_STORAGE_KEY = 'ie_theme_mode';
const TICKETS_STORAGE_KEY = 'ie_student_tickets_v6';
const CERTIFICATES_STORAGE_KEY = 'ie_student_certificates_v4';
const TRANSACTIONS_STORAGE_KEY = 'ie_student_transactions_v6';
const VOUCHERS_STORAGE_KEY = 'ie_student_vouchers_v6';
const QUESTS_STORAGE_KEY = 'ie_student_quests_v4';
const EVENTS_STORAGE_KEY = 'ie_events_catalog_v4';
const PROFESSORS_STORAGE_KEY = 'ie_professors_catalog_v5';
const ADMINS_STORAGE_KEY = 'ie_admins_catalog_v5';
const FEATURE_FLAGS_STORAGE_KEY = 'ie_feature_flags_v4';
const STUDENTS_STORAGE_KEY = 'ie_students_catalog_v6';
const RECEIPTS_STORAGE_KEY = 'ie_receipts_catalog_v6';
const TIMERS_STORAGE_KEY = 'ie_timers_catalog_v5';
const BADGES_STORAGE_KEY = 'ie_badges_catalog_v5';
const AVATARS_STORAGE_KEY = 'ie_avatars_catalog_v5';
const DISCOUNT_RULE_STORAGE_KEY = 'ie_discount_rule_v6';
const LOOTBOX_CONFIG_STORAGE_KEY = 'ie_lootbox_config_v1';
const DISPUTE_TICKETS_STORAGE_KEY = 'ie_dispute_tickets_v1';
const FEATURED_EVENT_STORAGE_KEY = 'ie_featured_event_id_v1';
const ABOUT_CONFIG_STORAGE_KEY = 'ie_about_config_v1';

const ONBOARDING_COMPLETED_KEY = 'ie_onboarding_completed_v6';
const AVATAR_SELECTED_STORAGE_KEY = 'ie_selected_avatar_v1';

// Clean unauthenticated default profile — zero hardcoded personal names or student IDs
const DEFAULT_PROFILE: UserProfile = {
  id: 'usr-guest',
  firstName: '',
  lastName: '',
  fullName: 'دانشجوی مهندسی صنایع',
  studentId: '',
  cohortYear: '۱۴۰۲',
  avatar: '01_avatar_boy.png',
  score: 0,
  level: 1,
  rankTitle: 'سطح ۱ - دانشجوی نوپا',
  verifiedTelegramPhone: '',
  kycStatus: 'verified',
  telegramUserId: 'web-local-student',
  onboardingCompleted: false,
};

const DEFAULT_CHECKSUM = computeStateChecksum(
  DEFAULT_PROFILE.score,
  DEFAULT_PROFILE.studentId,
  DEFAULT_PROFILE.level,
  DEFAULT_PROFILE.telegramUserId
);

// Zero fake tickets — populated only from real student registrations
const INITIAL_ALL_TICKETS: TicketRecord[] = [];

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>('night');
  const [isSoundActive, setIsSoundActive] = useState(true);

  const [user, setUser] = useState<UserProfile>(DEFAULT_PROFILE);
  const [stateChecksum, setStateChecksum] = useState<string>(DEFAULT_CHECKSUM);

  // Global Synchronized Catalogs
  const [allTickets, setAllTickets] = useState<TicketRecord[]>(INITIAL_ALL_TICKETS);
  const [certificates, setCertificates] = useState<CertificateInfo[]>(DEFAULT_CERTIFICATES);
  const [transactions, setTransactions] = useState<PointTransaction[]>(
    INITIAL_POINT_TRANSACTIONS
  );
  const [vouchers, setVouchers] = useState<DiscountVoucher[]>([]);
  const [quests, setQuests] = useState<WeeklyQuest[]>(INITIAL_WEEKLY_QUESTS);
  const [eventsCatalog, setEventsCatalog] = useState<EventItem[]>(EVENTS_DATA);
  const [professorsCatalog, setProfessorsCatalog] = useState<Professor[]>(PROFESSORS_DATA);
  const [adminsCatalog, setAdminsCatalog] = useState<AdminUser[]>(DEFAULT_ADMINS);
  const [featureFlags, setFeatureFlags] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS);
  const [studentsCatalog, setStudentsCatalog] =
    useState<AdminStudentDossier[]>(DEFAULT_STUDENTS);
  const [receiptsCatalog, setReceiptsCatalog] =
    useState<AdminReceiptItem[]>(DEFAULT_RECEIPTS);
  const [timersCatalog, setTimersCatalog] =
    useState<ScheduledTimer[]>(DEFAULT_TIMERS);
  const [badgesCatalog, setBadgesCatalog] =
    useState<BadgeItem[]>(EXTENDED_BADGES);
  const [avatarsCatalog, setAvatarsCatalog] =
    useState<AvatarCatalogItem[]>(DEFAULT_AVATARS_CATALOG);
  const [discountRule, setDiscountRule] = useState<DiscountRuleConfig>({
    pointsStep: 20,
    discountTomansPerStep: 10000,
    minPoints: 20,
    maxPoints: 100,
  });
  const [lootboxConfig, setLootboxConfig] =
    useState<LootboxConfig>(DEFAULT_LOOTBOX_CONFIG);
  const [disputeTickets, setDisputeTickets] = useState<StudentIdDisputeTicket[]>([]);
  const [supportTicketsCatalog, setSupportTicketsCatalog] = useState<SupportTicket[]>(
    () => loadStoredSupportChats()
  );
  const [announcementsCatalog, setAnnouncementsCatalog] = useState<ChannelAnnouncement[]>(
    () => loadStoredAnnouncements()
  );
  const [officialChannelUrl, setOfficialChannelUrl] = useState<string>(() =>
    getSavedChannelUrl()
  );
  const [isSyncingChannel, setIsSyncingChannel] = useState(false);
  const [serverReferralStats, setServerReferralStats] = useState<
    { referredCount: number; pointsEarned: number } | undefined
  >(undefined);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [onlineUsers, setOnlineUsers] = useState<OnlineSessionUser[]>([]);

  const [featuredEventId, setFeaturedEventId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(FEATURED_EVENT_STORAGE_KEY);
      if (saved) return saved;
    } catch {
      // Ignore storage error
    }
    return 'ev-project-mgmt';
  });

  const [aboutConfig, setAboutConfig] = useState<AboutAssociationConfig>(() => {
    try {
      const saved = localStorage.getItem(ABOUT_CONFIG_STORAGE_KEY);
      if (saved) {
        const parsed = safeJsonParse<Partial<AboutAssociationConfig> | null>(saved, null);
        if (parsed && typeof parsed.title === 'string') {
          return {
            ...DEFAULT_ABOUT_CONFIG,
            ...parsed,
          };
        }
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_ABOUT_CONFIG;
  });

  const activeFeaturedEvent = useMemo(() => {
    const safeEvs = normalizeEventsList(
      Array.isArray(eventsCatalog) && eventsCatalog.length > 0
        ? eventsCatalog
        : EVENTS_DATA
    );
    const chosen =
      safeEvs.find((e) => e.id === featuredEventId) ||
      safeEvs.find((e) => e.id === 'ev-project-mgmt') ||
      safeEvs[0];
    return normalizeEvent(chosen);
  }, [eventsCatalog, featuredEventId]);

  // Navigation tab & Authenticated Admin Panel State
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [adminInitialModule, setAdminInitialModule] = useState<
    1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  >(1);
  const [authenticatedAdmin, setAuthenticatedAdmin] = useState<AdminUser | null>(null);
  const [uiTexts, setUiTexts] = useState<Record<string, string>>(() =>
    loadStoredCustomUiTexts()
  );
  const [botConfig, setBotConfig] = useState<BotConfigSettings>(() =>
    loadStoredBotConfig()
  );
  const [isVisualEditMode, setIsVisualEditMode] = useState<boolean>(false);

  // Modal States
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [profileInitialModal, setProfileInitialModal] = useState<
    'settings' | 'history' | null
  >(null);
  const [isAdminVaultOpen, setIsAdminVaultOpen] = useState(false);
  const [isKycTestActive, setIsKycTestActive] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isAvatarOnlyOnboarding, setIsAvatarOnlyOnboarding] = useState(false);
  const [isBotPreRegistered, setIsBotPreRegistered] = useState(false);
  const [isAnnouncementsDrawerOpen, setIsAnnouncementsDrawerOpen] = useState(false);
  const [announcementsInitialTab, setAnnouncementsInitialTab] = useState<'channel' | 'about'>(
    'channel'
  );
  const [isCurriculumModalOpen, setIsCurriculumModalOpen] = useState(false);
  const [chartProgressIds, setChartProgressIds] = useState<string[]>(() =>
    loadStoredChartProgress()
  );
  const [isProfessorsModalOpen, setIsProfessorsModalOpen] = useState(false);
  const [deepLinkProfessorId, setDeepLinkProfessorId] = useState<string | null>(null);
  const [isRemindersModalOpen, setIsRemindersModalOpen] = useState(false);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
  const [selectedEventForCheckout, setSelectedEventForCheckout] =
    useState<EventItem | null>(null);

  // Filter tickets belonging to the active student for ProfileTab
  const currentStudentTickets = useMemo(() => {
    if (!user.studentId) return [];
    const safe = Array.isArray(allTickets) ? allTickets : [];
    return safe.filter((t) => t.studentId === user.studentId);
  }, [allTickets, user.studentId]);

  // Check if current student account is locked/banned in studentsCatalog (Master Admin 629890497 is 100% immune)
  const isCurrentStudentBanned = useMemo(() => {
    if (
      isMasterAdminTelegramUser(user.telegramUserId) ||
      isProtectedMasterAccount(user)
    ) {
      return false;
    }
    if (!user.studentId) return false;
    const found = (Array.isArray(studentsCatalog) ? studentsCatalog : []).find(
      (s) => s.studentId === user.studentId
    );
    if (found && isProtectedMasterAccount(found)) return false;
    return !!found?.isBanned;
  }, [studentsCatalog, user]);

  const stealthTapTimestampsRef = useRef<number[]>([]);

  const handleStealthTapGesture = () => {
    const now = Date.now();
    const recentTaps = stealthTapTimestampsRef.current.filter((t) => now - t < 3000);
    recentTaps.push(now);
    stealthTapTimestampsRef.current = recentTaps;

    if (recentTaps.length >= 5) {
      stealthTapTimestampsRef.current = [];
      playCoin();
      setIsAdminVaultOpen(true);
    }
  };

  const persistVerifiedProfile = (nextUser: UserProfile) => {
    const safeScore =
      typeof nextUser.score === 'number' && !Number.isNaN(nextUser.score) && nextUser.score >= 0
        ? nextUser.score
        : 0;
    const dynamicLvl = calculateLevelFromScore(safeScore);
    const realTg = getRealTelegramUser();
    const rawTgId =
      window.Telegram?.WebApp?.initDataUnsafe?.user?.id || realTg?.id;
    const resolvedTgId =
      (rawTgId !== undefined ? String(rawTgId) : '') ||
      nextUser.telegramUserId ||
      'web-local-student';

    const isMasterOwner =
      isMasterAdminTelegramUser(resolvedTgId) ||
      isProtectedMasterAccount(nextUser) ||
      resolvedTgId === MASTER_ADMIN_TELEGRAM_ID;

    const hasValidStudentId =
      Boolean(nextUser.studentId) &&
      String(nextUser.studentId).trim().length >= 6;

    const normalizedUser: UserProfile = {
      ...nextUser,
      score: safeScore,
      level: dynamicLvl.level,
      rankTitle: dynamicLvl.rankTitle,
      telegramUserId: resolvedTgId,
      telegramUsername: realTg?.username || nextUser.telegramUsername || '',
      onboardingCompleted: Boolean(nextUser.onboardingCompleted || hasValidStudentId),
      kycStatus: isMasterOwner ? 'verified' : nextUser.kycStatus || 'verified',
    };

    const nextChecksum = computeStateChecksum(
      normalizedUser.score,
      normalizedUser.studentId,
      normalizedUser.level,
      resolvedTgId
    );
    setUser(normalizedUser);
    setStateChecksum(nextChecksum);

    const scopedUserKey = getScopedStorageKey(USER_STORAGE_KEY, resolvedTgId);
    const scopedChecksumKey = getScopedStorageKey(CHECKSUM_STORAGE_KEY, resolvedTgId);
    const scopedOnboardingKey = getScopedStorageKey(ONBOARDING_COMPLETED_KEY, resolvedTgId);
    const scopedAvatarKey = getScopedStorageKey(AVATAR_SELECTED_STORAGE_KEY, resolvedTgId);

    localStorage.setItem(scopedUserKey, JSON.stringify(normalizedUser));
    localStorage.setItem(scopedChecksumKey, nextChecksum);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalizedUser));
    localStorage.setItem(CHECKSUM_STORAGE_KEY, nextChecksum);

    if (normalizedUser.onboardingCompleted || hasValidStudentId) {
      localStorage.setItem(scopedOnboardingKey, 'true');
      localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
      if (normalizedUser.avatar && normalizedUser.avatar.trim()) {
        localStorage.setItem(scopedAvatarKey, normalizedUser.avatar.trim());
        localStorage.setItem(AVATAR_SELECTED_STORAGE_KEY, normalizedUser.avatar.trim());
      }
    }
    if (normalizedUser.onboardingCompleted && normalizedUser.studentId) {
      void syncUserProfileToBot(normalizedUser, allTickets, nextChecksum);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        playCoin();
        setIsAdminVaultOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Periodic Admin Session Expiry Enforcement (20-Minute Inactivity Auto-Lock)
  useEffect(() => {
    if (!isAdminPanelOpen) return;
    const checkSession = () => {
      const validSession = getValidAdminSession();
      if (!validSession) {
        setIsAdminPanelOpen(false);
        setAuthenticatedAdmin(null);
      }
    };
    checkSession();
    const timer = setInterval(checkSession, 15000);
    return () => clearInterval(timer);
  }, [isAdminPanelOpen]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.Telegram?.WebApp) {
      window.Telegram.WebApp.ready?.();
      window.Telegram.WebApp.expand?.();
    }

    // Purge any corrupted previous cache when upgrading to APP_STORAGE_VERSION = 'v17_clean'
    try {
      const currentStorageVersion = localStorage.getItem(APP_STORAGE_VERSION_KEY);
      if (currentStorageVersion !== APP_STORAGE_VERSION) {
        const keysToClean: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k === STUDENTS_STORAGE_KEY ||
              k === 'ie_registered_student_ids_v1' ||
              k.startsWith(USER_STORAGE_KEY) ||
              k.startsWith(CHECKSUM_STORAGE_KEY) ||
              k.startsWith(ONBOARDING_COMPLETED_KEY))
          ) {
            keysToClean.push(k);
          }
        }
        keysToClean.forEach((k) => {
          const rawVal = localStorage.getItem(k);
          if (
            k === STUDENTS_STORAGE_KEY ||
            k === 'ie_registered_student_ids_v1' ||
            (rawVal && (rawVal.includes('4011234567') || rawVal.includes('سپهر خاکپور')))
          ) {
            localStorage.removeItem(k);
          }
        });
        localStorage.setItem(APP_STORAGE_VERSION_KEY, APP_STORAGE_VERSION);
      }
    } catch {
      // Ignore storage access errors
    }

    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY) as ThemeMode | null;
    if (savedTheme === 'day' || savedTheme === 'night') {
      setThemeMode(savedTheme);
    }

    setIsSoundActive(isSoundEnabled());

    const loadJsonOrFallback = <T,>(key: string, fallback: T, setter: (v: T) => void) => {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = safeJsonParse<T | null>(raw, null);
        if (parsed !== null && parsed !== undefined) {
          setter(parsed);
          return;
        }
      }
      setter(fallback);
    };

    loadJsonOrFallback(TICKETS_STORAGE_KEY, INITIAL_ALL_TICKETS, setAllTickets);
    loadJsonOrFallback(
      TRANSACTIONS_STORAGE_KEY,
      INITIAL_POINT_TRANSACTIONS,
      setTransactions
    );
    loadJsonOrFallback(VOUCHERS_STORAGE_KEY, [], setVouchers);
    loadJsonOrFallback(CERTIFICATES_STORAGE_KEY, DEFAULT_CERTIFICATES, setCertificates);
    loadJsonOrFallback(QUESTS_STORAGE_KEY, INITIAL_WEEKLY_QUESTS, setQuests);
    loadJsonOrFallback(EVENTS_STORAGE_KEY, EVENTS_DATA, (loadedEvents) => {
      setEventsCatalog(normalizeEventsList(loadedEvents));
    });
    loadJsonOrFallback(PROFESSORS_STORAGE_KEY, PROFESSORS_DATA, (loadedProfs) => {
      setProfessorsCatalog(resolveProfessorsOrDefault(loadedProfs));
    });

    // Deep link to a specific professor timetable (?prof=ID or startapp=prof_ID)
    const linkedProfId = extractDeepLinkProfessorId(
      window.location.search,
      window.Telegram?.WebApp?.initDataUnsafe?.start_param || ''
    );
    if (linkedProfId) {
      setDeepLinkProfessorId(linkedProfId);
      setIsProfessorsModalOpen(true);
    }
    loadJsonOrFallback(ADMINS_STORAGE_KEY, DEFAULT_ADMINS, (loadedAdmins) => {
      const safe = Array.isArray(loadedAdmins) ? loadedAdmins : DEFAULT_ADMINS;
      const cleaned = sanitizeAdminsForStorage(
        safe.filter(
          (a) =>
            a.id !== 'adm-2' &&
            a.id !== 'adm-3' &&
            a.telegramId !== '@parnia_ie_edu' &&
            a.telegramId !== '@kianoosh_fin'
        )
      );
      setAdminsCatalog(cleaned.length > 0 ? cleaned : sanitizeAdminsForStorage(DEFAULT_ADMINS));
    });
    loadJsonOrFallback(FEATURE_FLAGS_STORAGE_KEY, DEFAULT_FEATURE_FLAGS, (loadedFlags) => {
      const localSw = getLocalSiteSwitchesOverride();
      if (localSw?.switches) {
        setFeatureFlags(mergeSiteSwitchesIntoFlags(loadedFlags, localSw.switches));
      } else {
        setFeatureFlags(loadedFlags);
      }
    });
    loadJsonOrFallback(STUDENTS_STORAGE_KEY, DEFAULT_STUDENTS, (loadedStudents) => {
      const safeList = Array.isArray(loadedStudents) ? loadedStudents : [];
      const cleaned = applyAdminOverridesToStudents(safeList);
      setStudentsCatalog(cleaned);
    });
    loadJsonOrFallback(RECEIPTS_STORAGE_KEY, DEFAULT_RECEIPTS, setReceiptsCatalog);
    loadJsonOrFallback(TIMERS_STORAGE_KEY, DEFAULT_TIMERS, setTimersCatalog);
    loadJsonOrFallback(BADGES_STORAGE_KEY, EXTENDED_BADGES, setBadgesCatalog);
    loadJsonOrFallback(
      AVATARS_STORAGE_KEY,
      DEFAULT_AVATARS_CATALOG,
      setAvatarsCatalog
    );
    loadJsonOrFallback(
      DISCOUNT_RULE_STORAGE_KEY,
      {
        pointsStep: 20,
        discountTomansPerStep: 10000,
        minPoints: 20,
        maxPoints: 100,
      },
      setDiscountRule
    );
    loadJsonOrFallback(
      LOOTBOX_CONFIG_STORAGE_KEY,
      DEFAULT_LOOTBOX_CONFIG,
      setLootboxConfig
    );
    loadJsonOrFallback(DISPUTE_TICKETS_STORAGE_KEY, [], setDisputeTickets);

    const realTgUser = getRealTelegramUser();
    const rawTgId =
      window.Telegram?.WebApp?.initDataUnsafe?.user?.id || realTgUser?.id;
    const tgIdForBootstrap = rawTgId !== undefined ? String(rawTgId) : undefined;

    const scopedUserKey = getScopedStorageKey(USER_STORAGE_KEY, tgIdForBootstrap);
    const scopedChecksumKey = getScopedStorageKey(CHECKSUM_STORAGE_KEY, tgIdForBootstrap);
    const scopedOnboardingKey = getScopedStorageKey(ONBOARDING_COMPLETED_KEY, tgIdForBootstrap);

    const savedProfileRaw =
      localStorage.getItem(scopedUserKey) || localStorage.getItem(USER_STORAGE_KEY);
    const savedChecksum =
      localStorage.getItem(scopedChecksumKey) || localStorage.getItem(CHECKSUM_STORAGE_KEY);
    const isOnboardingDone =
      localStorage.getItem(scopedOnboardingKey) === 'true' ||
      localStorage.getItem(ONBOARDING_COMPLETED_KEY) === 'true';

    let hasValidLocalProfile = false;
    let localSyncedUser: UserProfile | null = null;
    if (savedProfileRaw) {
      const parsed = safeJsonParse<UserProfile | null>(savedProfileRaw, null);
      const isLegacyMock =
        parsed &&
        (isFakeTestAccount(parsed) ||
          parsed.studentId === `402${'1202422'}` ||
          (parsed.fullName &&
            parsed.fullName.includes('رضایی') &&
            parsed.firstName?.startsWith('امیر')));
      if (isLegacyMock) {
        localStorage.removeItem(scopedUserKey);
        localStorage.removeItem(scopedChecksumKey);
        localStorage.removeItem(scopedOnboardingKey);
        localStorage.removeItem(USER_STORAGE_KEY);
        localStorage.removeItem(CHECKSUM_STORAGE_KEY);
        localStorage.removeItem(ONBOARDING_COMPLETED_KEY);
      } else if (
        parsed &&
        (parsed.onboardingCompleted ||
          (parsed.studentId && String(parsed.studentId).trim().length >= 6))
      ) {
        hasValidLocalProfile = true;
        const rawScore =
          typeof parsed.score === 'number' && !Number.isNaN(parsed.score) && parsed.score >= 0
            ? parsed.score
            : 0;
        const candidateLvl = calculateLevelFromScore(rawScore);
        const effectiveTgId =
          tgIdForBootstrap || parsed.telegramUserId || 'web-local-student';
        const isMasterOwner =
          isMasterAdminTelegramUser(effectiveTgId) ||
          isProtectedMasterAccount(parsed);
        const candidateUser: UserProfile = {
          ...parsed,
          score: rawScore,
          level: candidateLvl.level,
          rankTitle: candidateLvl.rankTitle,
          onboardingCompleted: true,
          kycStatus: isMasterOwner ? 'verified' : parsed.kycStatus || 'verified',
          telegramUserId: effectiveTgId,
        };

        // Fix 2: Never sign a tampered score in localStorage! If checksum verification fails, reset score to 0 until server bootstrap restores real score.
        const isIntegrityValid = verifyStateIntegrity(
          candidateUser,
          savedChecksum,
          effectiveTgId
        );
        const verifiedScore = isIntegrityValid ? rawScore : 0;
        const verifiedLvl = calculateLevelFromScore(verifiedScore);
        const syncedUser: UserProfile = {
          ...candidateUser,
          score: verifiedScore,
          level: verifiedLvl.level,
          rankTitle: verifiedLvl.rankTitle,
        };
        const freshChecksum = computeStateChecksum(
          syncedUser.score,
          syncedUser.studentId,
          syncedUser.level,
          effectiveTgId
        );
        localSyncedUser = syncedUser;
        setUser(syncedUser);
        setStateChecksum(freshChecksum);
        localStorage.setItem(scopedUserKey, JSON.stringify(syncedUser));
        localStorage.setItem(scopedChecksumKey, freshChecksum);
        localStorage.setItem(scopedOnboardingKey, 'true');
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(syncedUser));
        localStorage.setItem(CHECKSUM_STORAGE_KEY, freshChecksum);
        localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
        setIsOnboardingOpen(false);
      }
    }

    // Live Bootstrap from Telegram Bot Server (`GET ${BOT_WORKER_BASE_URL}/api/miniapp/bootstrap`)
    // Wait for server response before deciding whether to open OnboardingModal
    let bootstrapSettled = false;
    const bootstrapTimeout = setTimeout(() => {
      if (!bootstrapSettled) {
        bootstrapSettled = true;
        setIsBootstrapping(false);
        if (!hasValidLocalProfile && !isOnboardingDone) {
          setIsAvatarOnlyOnboarding(false);
          setIsOnboardingOpen(true);
        }
      }
    }, 2500);

    fetchMiniAppBootstrap(tgIdForBootstrap)
      .then((boot) => {
        clearTimeout(bootstrapTimeout);
        bootstrapSettled = true;
        applyBootstrapResponse(
          boot,
          tgIdForBootstrap,
          realTgUser?.username,
          true,
          hasValidLocalProfile,
          isOnboardingDone,
          localSyncedUser
        );
        setIsBootstrapping(false);
      })
      .catch(() => {
        clearTimeout(bootstrapTimeout);
        bootstrapSettled = true;
        setIsBootstrapping(false);
        if (!hasValidLocalProfile && !isOnboardingDone) {
          setIsOnboardingOpen(true);
        }
      });

    // Patch 1: Zero URL Parameter Backdoors!
    // Never allow ?admin=1, ?vault=1, ?kyc=1, or ?onboarding=1 to open security modals.

    // Live Channel Sync with https://t.me/Isefum (`GET ${BOT_WORKER_BASE_URL}/api/miniapp/channel-sync?channel=Isefum`)
    // Continuously pin all displayed channel posts
    const savedChan = getSavedChannelUrl() || DEFAULT_CHANNEL_URL;
    setOfficialChannelUrl(savedChan);
    const syncAndPinChannel = () => {
      syncAnnouncementsFromTelegramChannel(savedChan)
        .then((res) => {
          if (Array.isArray(res.announcements) && res.announcements.length > 0) {
            setAnnouncementsCatalog(
              res.announcements.map((a) => ({ ...a, isPinned: true }))
            );
          }
        })
        .catch(() => {
          setAnnouncementsCatalog(
            DEFAULT_ISEFUM_ANNOUNCEMENTS.map((a) => ({ ...a, isPinned: true }))
          );
        });
    };
    syncAndPinChannel();
    const channelPinTimer = window.setInterval(syncAndPinChannel, 60000);
    return () => {
      clearTimeout(bootstrapTimeout);
      window.clearInterval(channelPinTimer);
    };
  }, []);

  const applyBootstrapResponse = (
    boot: Awaited<ReturnType<typeof fetchMiniAppBootstrap>>,
    tgIdForBootstrap?: string,
    tgUsername?: string,
    isInitialMount = false,
    hasValidLocalProfile = true,
    isOnboardingDone = true,
    localProfileParam?: UserProfile | null
  ) => {
    const activeUser = localProfileParam || user;
    let latestServerKycStatusForCurrentUser: KycStatus | undefined;

    if (Array.isArray(boot.students) && boot.students.length > 0) {
      const serverStudents = applyAdminOverridesToStudents(boot.students);
      for (const s of serverStudents) {
        if (s && s.studentId) {
          const protectedStu = isProtectedMasterAccount(s);
          const resolvedKyc = protectedStu ? 'verified' : s.kycStatus;
          if (
            (activeUser.studentId && s.studentId === activeUser.studentId) ||
            (tgIdForBootstrap && s.telegramUserId === tgIdForBootstrap)
          ) {
            latestServerKycStatusForCurrentUser = resolvedKyc;
          }
        }
      }
      setStudentsCatalog((prev) => {
        const safePrev = applyAdminOverridesToStudents(
          Array.isArray(prev) ? prev : []
        );
        const prevMap = new Map<string, AdminStudentDossier>();
        for (const loc of safePrev) {
          if (loc && loc.studentId) {
            prevMap.set(loc.studentId, loc);
          }
        }

        const map = new Map<string, AdminStudentDossier>();
        for (const s of serverStudents) {
          if (s && s.studentId) {
            const protectedStu = isProtectedMasterAccount(s);
            const existingLocal = prevMap.get(s.studentId);
            const ov = getAdminOverrideForStudent(s) || getAdminOverrideForStudent(existingLocal);
            if (ov?.deleted) continue;

            const resolvedKyc = protectedStu
              ? 'verified'
              : ov?.kycStatus ?? existingLocal?.kycStatus ?? s.kycStatus;
            const resolvedBan = protectedStu
              ? false
              : typeof ov?.isBanned === 'boolean'
              ? ov.isBanned
              : typeof existingLocal?.isBanned === 'boolean'
              ? existingLocal.isBanned
              : s.isBanned;
            const resolvedScore =
              typeof ov?.score === 'number'
                ? ov.score
                : typeof existingLocal?.score === 'number'
                ? existingLocal.score
                : s.score;

            map.set(s.studentId, {
              ...s,
              fullName: ov?.fullName || existingLocal?.fullName || s.fullName || 'دانشجوی مهندسی صنایع',
              studentId: ov?.studentId || s.studentId,
              cohortYear: (ov?.cohortYear ||
                existingLocal?.cohortYear ||
                s.cohortYear) as AdminStudentDossier['cohortYear'],
              avatar: ov?.avatar || existingLocal?.avatar || s.avatar,
              score: resolvedScore,
              phone: s.phone || existingLocal?.phone || '',
              attendedEvents: Array.isArray(s.attendedEvents) ? s.attendedEvents : [],
              badges: Array.isArray(s.badges) ? s.badges : [],
              payments: Array.isArray(s.payments) ? s.payments : [],
              chatLogs: Array.isArray(s.chatLogs) ? s.chatLogs : [],
              kycStatus: resolvedKyc,
              isBanned: resolvedBan,
            });
          }
        }
        for (const localStu of safePrev) {
          if (localStu && localStu.studentId && !map.has(localStu.studentId)) {
            const protectedStu = isProtectedMasterAccount(localStu);
            map.set(localStu.studentId, {
              ...localStu,
              fullName: localStu.fullName || 'دانشجوی مهندسی صنایع',
              phone: localStu.phone || '',
              attendedEvents: Array.isArray(localStu.attendedEvents)
                ? localStu.attendedEvents
                : [],
              badges: Array.isArray(localStu.badges) ? localStu.badges : [],
              payments: Array.isArray(localStu.payments) ? localStu.payments : [],
              chatLogs: Array.isArray(localStu.chatLogs) ? localStu.chatLogs : [],
              kycStatus: protectedStu ? 'verified' : localStu.kycStatus,
              isBanned: protectedStu ? false : localStu.isBanned,
            });
          }
        }
        const mergedList = applyAdminOverridesToStudents(Array.from(map.values()));
        localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(mergedList));
        return mergedList;
      });
    }

    if (boot.lootboxConfig) {
      setLootboxConfig(boot.lootboxConfig);
      localStorage.setItem(
        LOOTBOX_CONFIG_STORAGE_KEY,
        JSON.stringify(boot.lootboxConfig)
      );
    }

    const incomingBadges =
      Array.isArray(boot.badgesCatalog) && boot.badgesCatalog.length > 0
        ? boot.badgesCatalog
        : Array.isArray(boot.botConfig?.badgesCatalog) &&
          boot.botConfig!.badgesCatalog!.length > 0
        ? boot.botConfig!.badgesCatalog!
        : undefined;
    if (incomingBadges) {
      setBadgesCatalog(incomingBadges);
      localStorage.setItem(BADGES_STORAGE_KEY, JSON.stringify(incomingBadges));
    }

    // Fix 2-1 & 2-2: Hydrate botConfig, adminsCatalog, timersCatalog, questsCatalog, and certificates from Cloudflare Server
    if (boot.botConfig && typeof boot.botConfig === 'object') {
      setBotConfig((prev) => {
        const mergedCfg: BotConfigSettings = {
          ...prev,
          ...boot.botConfig,
        };
        saveStoredBotConfig(mergedCfg);
        return mergedCfg;
      });
    }

    if (Array.isArray(boot.chartProgress)) {
      const normalizedServerChart = normalizePassedCourseIds(boot.chartProgress);
      setChartProgressIds(normalizedServerChart);
      saveStoredChartProgress(normalizedServerChart);
    }

    const incomingAdmins =
      Array.isArray(boot.adminsCatalog) && boot.adminsCatalog.length > 0
        ? boot.adminsCatalog
        : Array.isArray(boot.botConfig?.adminsCatalog) &&
          boot.botConfig!.adminsCatalog!.length > 0
        ? boot.botConfig!.adminsCatalog!
        : undefined;
    if (incomingAdmins) {
      const safeAdmins = sanitizeAdminsForStorage(incomingAdmins);
      setAdminsCatalog(safeAdmins);
      localStorage.setItem(ADMINS_STORAGE_KEY, JSON.stringify(safeAdmins));
    }

    const incomingTimers =
      Array.isArray(boot.timersCatalog) && boot.timersCatalog.length > 0
        ? boot.timersCatalog
        : Array.isArray(boot.botConfig?.timersCatalog) &&
          boot.botConfig!.timersCatalog!.length > 0
        ? boot.botConfig!.timersCatalog!
        : undefined;
    if (incomingTimers) {
      setTimersCatalog(incomingTimers);
      localStorage.setItem(TIMERS_STORAGE_KEY, JSON.stringify(incomingTimers));
    }

    const incomingQuests =
      Array.isArray(boot.questsCatalog) && boot.questsCatalog.length > 0
        ? boot.questsCatalog
        : Array.isArray(boot.botConfig?.questsCatalog) &&
          boot.botConfig!.questsCatalog!.length > 0
        ? boot.botConfig!.questsCatalog!
        : undefined;
    if (incomingQuests) {
      setQuests(incomingQuests);
      localStorage.setItem(QUESTS_STORAGE_KEY, JSON.stringify(incomingQuests));
    }

    if (Array.isArray(boot.certificates) && boot.certificates.length > 0) {
      setCertificates((prev) => {
        const map = new Map<string, CertificateInfo>();
        for (const c of [...boot.certificates!, ...(Array.isArray(prev) ? prev : [])]) {
          if (c && c.certificateId) {
            map.set(c.certificateId, c);
          }
        }
        const mergedCerts = Array.from(map.values());
        localStorage.setItem(CERTIFICATES_STORAGE_KEY, JSON.stringify(mergedCerts));
        return mergedCerts;
      });
    }

    if (Array.isArray(boot.events) && boot.events.length > 0) {
      setEventsCatalog((prev) => {
        const localMap = new Map<string, EventItem>();
        for (const loc of Array.isArray(prev) ? prev : []) {
          if (loc && loc.id) localMap.set(loc.id, loc);
        }
        const mergedBootEvents = boot.events!.map((srvEv) => {
          const normSrv = normalizeEvent(srvEv);
          const locEv = localMap.get(normSrv.id);
          if (!locEv) return normSrv;
          return normalizeEvent({
            ...normSrv,
            hasCapacityLimit:
              (srvEv as Partial<EventItem>)?.hasCapacityLimit !== undefined
                ? normSrv.hasCapacityLimit
                : locEv.hasCapacityLimit,
            registeredCount:
              (srvEv as Partial<EventItem>)?.registeredCount !== undefined
                ? normSrv.registeredCount
                : locEv.registeredCount,
            allowPointsDiscount:
              (srvEv as Partial<EventItem>)?.allowPointsDiscount !== undefined
                ? normSrv.allowPointsDiscount
                : locEv.allowPointsDiscount,
            discountPointsStep:
              (srvEv as Partial<EventItem>)?.discountPointsStep !== undefined
                ? normSrv.discountPointsStep
                : locEv.discountPointsStep,
            discountTomansPerStep:
              (srvEv as Partial<EventItem>)?.discountTomansPerStep !== undefined
                ? normSrv.discountTomansPerStep
                : locEv.discountTomansPerStep,
            discountMinPoints:
              (srvEv as Partial<EventItem>)?.discountMinPoints !== undefined
                ? normSrv.discountMinPoints
                : locEv.discountMinPoints,
            discountMaxPoints:
              (srvEv as Partial<EventItem>)?.discountMaxPoints !== undefined
                ? normSrv.discountMaxPoints
                : locEv.discountMaxPoints,
          });
        });
        localStorage.setItem(
          EVENTS_STORAGE_KEY,
          JSON.stringify(mergedBootEvents)
        );
        return mergedBootEvents;
      });
    }

    if (Array.isArray(boot.professors) && !shouldFallbackToDefaultProfessors(boot.professors)) {
      const normalizedBootProfs = resolveProfessorsOrDefault(boot.professors);
      setProfessorsCatalog(normalizedBootProfs);
      localStorage.setItem(
        PROFESSORS_STORAGE_KEY,
        JSON.stringify(normalizedBootProfs)
      );
    }

    if (typeof boot.allowStudentTimers === 'boolean' || boot.siteSwitches) {
      setFeatureFlags((prev) => {
        let nextFlags: FeatureFlags = {
          ...prev,
          ...(typeof boot.allowStudentTimers === 'boolean'
            ? { allowStudentTimers: boot.allowStudentTimers }
            : {}),
        };
        const localOverride = getLocalSiteSwitchesOverride();
        const hasRecentUnsyncedLocal =
          localOverride &&
          (localOverride.syncedWithServer === false ||
            Date.now() - localOverride.updatedAt < 20000);
        if (hasRecentUnsyncedLocal && localOverride.switches) {
          nextFlags = mergeSiteSwitchesIntoFlags(nextFlags, localOverride.switches);
        } else if (boot.siteSwitches) {
          nextFlags = mergeSiteSwitchesIntoFlags(nextFlags, boot.siteSwitches);
        } else if (localOverride?.switches) {
          nextFlags = mergeSiteSwitchesIntoFlags(nextFlags, localOverride.switches);
        }
        localStorage.setItem(FEATURE_FLAGS_STORAGE_KEY, JSON.stringify(nextFlags));
        return nextFlags;
      });
    }

    if (typeof boot.onlineCount === 'number' && boot.onlineCount >= 0) {
      setOnlineCount(Math.max(1, boot.onlineCount));
    }
    if (Array.isArray(boot.onlineUsers)) {
      setOnlineUsers(boot.onlineUsers);
      if (typeof boot.onlineCount !== 'number') {
        setOnlineCount(Math.max(1, boot.onlineUsers.length));
      }
    }

    if (boot.referralStats) {
      setServerReferralStats(boot.referralStats);
    }

    if (boot.uiTexts && typeof boot.uiTexts === 'object') {
      setUiTexts((prev) => {
        const merged = { ...prev, ...boot.uiTexts };
        saveStoredCustomUiTexts(merged);
        return merged;
      });
    }

    const serverDisputes = boot.disputeTickets || boot.disputes;
    if (Array.isArray(serverDisputes) && serverDisputes.length > 0) {
      setDisputeTickets(serverDisputes);
      localStorage.setItem(
        DISPUTE_TICKETS_STORAGE_KEY,
        JSON.stringify(serverDisputes)
      );
    }

    const serverApprovals = boot.pendingApprovals || boot.receipts;
    if (Array.isArray(serverApprovals)) {
      for (const item of serverApprovals) {
        if (item && item.id) {
          const isKycItem =
            item.type === 'kyc' || item.type === 'student_card';
          const belongsToUser =
            (activeUser.studentId && item.studentId === activeUser.studentId) ||
            (tgIdForBootstrap &&
              (item.telegramUserId === tgIdForBootstrap ||
                String(item.userId || '') === tgIdForBootstrap));
          if (isKycItem && belongsToUser) {
            if (item.status === 'approved') {
              latestServerKycStatusForCurrentUser = 'verified';
            } else if (item.status === 'rejected') {
              latestServerKycStatusForCurrentUser = 'kyc_locked';
            } else if (item.status === 'pending') {
              latestServerKycStatusForCurrentUser = 'pending_review';
            }
          }
        }
      }
      setReceiptsCatalog((prev) => {
        const safePrev = Array.isArray(prev) ? prev : [];
        const prevMap = new Map<string, AdminReceiptItem>();
        for (const loc of safePrev) {
          if (loc && loc.id) prevMap.set(loc.id, loc);
        }

        const map = new Map<string, AdminReceiptItem>();
        for (const item of serverApprovals) {
          if (item && item.id) {
            const matchedLocal =
              prevMap.get(item.id) ||
              safePrev.find(
                (loc) =>
                  (loc.trackingCode &&
                    item.trackingCode &&
                    loc.trackingCode === item.trackingCode) ||
                  (loc.studentId &&
                    item.studentId &&
                    loc.studentId === item.studentId &&
                    ((loc.eventId && item.eventId && loc.eventId === item.eventId) ||
                      (loc.eventTitle &&
                        (item.eventTitle === loc.eventTitle ||
                          item.title?.includes(loc.eventTitle)))))
              );
            const resolvedImg = resolveReceiptOrKycImageUrl(item);
            const fallbackLocalImg =
              matchedLocal?.receiptImageUrl || matchedLocal?.imageUrl || '';
            const normalizedItem: AdminReceiptItem = {
              ...matchedLocal,
              ...item,
              eventId: item.eventId || matchedLocal?.eventId,
              eventTitle: item.eventTitle || matchedLocal?.eventTitle || item.title,
              studentId: item.studentId || matchedLocal?.studentId || '',
              telegramUserId:
                item.telegramUserId ||
                (item.userId ? String(item.userId) : undefined) ||
                matchedLocal?.telegramUserId,
              imageUrl: resolvedImg || item.imageUrl || fallbackLocalImg,
              receiptImageUrl: resolvedImg || item.receiptImageUrl || fallbackLocalImg,
              imageBase64:
                item.imageBase64 ||
                resolvedImg ||
                matchedLocal?.imageBase64 ||
                fallbackLocalImg,
            };
            map.set(item.id, normalizedItem);
          }
        }

        // Preserve any local pending receipts submitted by the current student that are not yet in serverApprovals
        for (const loc of safePrev) {
          if (!loc || !loc.id || loc.status !== 'pending') continue;
          const alreadyInServer = Array.from(map.values()).some(
            (srv) =>
              srv.id === loc.id ||
              (srv.trackingCode &&
                loc.trackingCode &&
                srv.trackingCode === loc.trackingCode) ||
              (srv.studentId &&
                loc.studentId &&
                srv.studentId === loc.studentId &&
                ((srv.eventId && loc.eventId && srv.eventId === loc.eventId) ||
                  (srv.eventTitle &&
                    loc.eventTitle &&
                    srv.eventTitle === loc.eventTitle)))
          );
          if (!alreadyInServer) {
            map.set(loc.id, loc);
          }
        }

        const mergedReceipts = Array.from(map.values());
        localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(mergedReceipts));
        return mergedReceipts;
      });
    }

    const serverSupportChats = boot.supportTickets || boot.chats;
    if (Array.isArray(serverSupportChats)) {
      const normalizedServerChats = normalizeSupportTicketsList(serverSupportChats);
      setSupportTicketsCatalog((prev) => {
        const safePrev = Array.isArray(prev) ? prev : [];
        const prevMap = new Map<string, SupportTicket>();
        for (const loc of safePrev) {
          if (loc && loc.id) prevMap.set(loc.id, loc);
        }

        const map = new Map<string, SupportTicket>();
        for (const sc of normalizedServerChats) {
          const loc = prevMap.get(sc.id);
          if (loc) {
            const msgMap = new Map<string, SupportTicket['messages'][number]>();
            for (const m of [...(loc.messages || []), ...(sc.messages || [])]) {
              msgMap.set(m.id, m);
            }
            map.set(sc.id, {
              ...loc,
              ...sc,
              messages: Array.from(msgMap.values()),
            });
          } else {
            map.set(sc.id, sc);
          }
        }
        const mergedChats = Array.from(map.values());
        saveStoredSupportChats(mergedChats);
        return mergedChats;
      });
    }

    const currentAdminOverride =
      getAdminOverrideForStudent(activeUser) ||
      getAdminOverrideForStudent(boot.profile) ||
      (tgIdForBootstrap ? getAdminOverrideForStudent({ telegramUserId: tgIdForBootstrap }) : null);

    const resolvedStudentId =
      currentAdminOverride?.studentId ||
      boot.profile?.studentId ||
      activeUser.studentId ||
      '';
    const resolvedFullName =
      currentAdminOverride?.fullName ||
      boot.profile?.fullName ||
      activeUser.fullName ||
      'دانشجوی مهندسی صنایع';

    // Sync boot.myRegistrations from Telegram Bot into allTickets (TicketRecord[])
    if (Array.isArray(boot.myRegistrations) && boot.myRegistrations.length > 0) {
      const referenceEvents =
        Array.isArray(boot.events) && boot.events.length > 0
          ? boot.events
          : eventsCatalog;
      setAllTickets((prev) => {
        const safePrev = Array.isArray(prev) ? prev : [];
        const ticketMap = new Map<string, TicketRecord>();
        for (const existing of safePrev) {
          if (existing && (existing.trackingCode || existing.id)) {
            ticketMap.set(existing.trackingCode || existing.id, existing);
          }
        }

        for (const reg of boot.myRegistrations!) {
          if (!reg) continue;
          const rawReg = reg as Record<string, unknown>;
          const evId = String(reg.eventId || rawReg.workshopId || 'ev-bot');
          const matchedEv = referenceEvents.find((e) => e.id === evId);
          const stuId = String(reg.studentId || resolvedStudentId || '402100000');
          const stuName = String(reg.studentName || resolvedFullName);
          const trackingCode = String(
            reg.trackingCode ||
              rawReg.code ||
              `IE-${evId.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6)}-${stuId.slice(-4)}`
          );
          const qrPayload = String(
            reg.qrPayload || generateTicketPayload(evId, stuId, trackingCode)
          );

          const existingTicket = ticketMap.get(trackingCode);
          const normalizedTicket: TicketRecord = {
            id: String(reg.id || existingTicket?.id || `tkt-bot-${trackingCode}`),
            eventId: evId,
            eventTitle: String(
              reg.eventTitle ||
                rawReg.title ||
                matchedEv?.title ||
                existingTicket?.eventTitle ||
                'کارگاه انجمن علمی مهندسی صنایع'
            ),
            eventDate: String(
              reg.eventDate ||
                rawReg.date ||
                matchedEv?.date ||
                existingTicket?.eventDate ||
                '۱۴۰۴'
            ),
            eventTime: String(
              reg.eventTime ||
                rawReg.time ||
                matchedEv?.time ||
                existingTicket?.eventTime ||
                '۱۶:۰۰'
            ),
            location: String(
              reg.location ||
                matchedEv?.location ||
                existingTicket?.location ||
                'دانشکده مهندسی صنایع'
            ),
            studentId: stuId,
            studentName: stuName,
            trackingCode,
            qrPayload,
            paidAmount:
              typeof reg.paidAmount === 'number'
                ? reg.paidAmount
                : existingTicket?.paidAmount ?? (matchedEv?.basePrice || 0),
            discountPointsUsed:
              typeof reg.discountPointsUsed === 'number'
                ? reg.discountPointsUsed
                : existingTicket?.discountPointsUsed ?? 0,
            issuedAt: String(
              reg.issuedAt ||
                rawReg.createdAt ||
                existingTicket?.issuedAt ||
                new Date().toLocaleDateString('fa-IR')
            ),
            sentToTelegram: Boolean(reg.sentToTelegram ?? true),
            voucherCodeUsed: reg.voucherCodeUsed || existingTicket?.voucherCodeUsed,
            checkedIn: Boolean(reg.checkedIn ?? existingTicket?.checkedIn ?? false),
            checkedInAt: reg.checkedInAt || existingTicket?.checkedInAt,
          };
          ticketMap.set(trackingCode, normalizedTicket);
        }

        const mergedTickets = Array.from(ticketMap.values());
        localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(mergedTickets));
        return mergedTickets;
      });
    }

    const scopedAvatarKey = getScopedStorageKey(
      AVATAR_SELECTED_STORAGE_KEY,
      tgIdForBootstrap
    );
    const savedExplicitAvatar = (
      localStorage.getItem(scopedAvatarKey) ||
      localStorage.getItem(AVATAR_SELECTED_STORAGE_KEY) ||
      ''
    ).trim();
    const localKnownAvatar =
      savedExplicitAvatar ||
      (hasValidLocalProfile && isOnboardingDone && !isAvatarOnlyOnboarding
        ? String(activeUser.avatar || '').trim()
        : '');

    const onboardingDecision = resolveBootstrapOnboardingDecision({
      rawProfile: boot.profile,
      fallbackTelegramId: tgIdForBootstrap,
      hasValidLocalProfile,
      localAvatar: localKnownAvatar,
      isOnboardingDone,
      completedProfileFlag: boot.completedProfile,
    });

    if (onboardingDecision.isPreRegisteredFromBot && onboardingDecision.normalizedProfile) {
      const botProf = onboardingDecision.normalizedProfile;
      setIsBotPreRegistered(true);
      setIsKycTestActive(false);

      const resolvedKyc: KycStatus =
        currentAdminOverride?.kycStatus ||
        latestServerKycStatusForCurrentUser ||
        botProf.kycStatus ||
        activeUser.kycStatus ||
        'verified';

      const resolvedScore =
        typeof currentAdminOverride?.score === 'number'
          ? currentAdminOverride.score
          : typeof botProf.score === 'number'
          ? botProf.score
          : activeUser.score ?? 0;
      const lvlInfo = calculateLevelFromScore(resolvedScore);
      const resolvedTgId =
        tgIdForBootstrap ||
        botProf.telegramUserId ||
        activeUser.telegramUserId ||
        'web-local-student';

      const hydratedProfile: UserProfile = {
        ...DEFAULT_PROFILE,
        ...activeUser,
        ...botProf,
        firstName: botProf.firstName || activeUser.firstName || '',
        lastName: botProf.lastName || activeUser.lastName || '',
        fullName:
          currentAdminOverride?.fullName ||
          botProf.fullName ||
          activeUser.fullName ||
          'دانشجوی مهندسی صنایع',
        studentId:
          currentAdminOverride?.studentId ||
          botProf.studentId ||
          activeUser.studentId ||
          '',
        cohortYear:
          (currentAdminOverride?.cohortYear as string | undefined) ||
          botProf.cohortYear ||
          activeUser.cohortYear ||
          '۱۴۰۲',
        verifiedTelegramPhone:
          botProf.verifiedTelegramPhone || activeUser.verifiedTelegramPhone || '',
        telegramUserId: resolvedTgId,
        telegramUsername:
          tgUsername || botProf.telegramUsername || activeUser.telegramUsername || '',
        score: resolvedScore,
        level: lvlInfo.level,
        rankTitle: lvlInfo.rankTitle,
        kycStatus: resolvedKyc,
        avatar: onboardingDecision.resolvedAvatar || DEFAULT_PROFILE.avatar,
        onboardingCompleted: !onboardingDecision.needsAvatarOnly,
      };

      if (onboardingDecision.needsAvatarOnly) {
        // Hydrate verified bot identity directly into app state and show ONLY the single-step avatar selector
        const freshChecksum = computeStateChecksum(
          hydratedProfile.score,
          hydratedProfile.studentId,
          hydratedProfile.level,
          resolvedTgId
        );
        setUser(hydratedProfile);
        setStateChecksum(freshChecksum);
        setIsAvatarOnlyOnboarding(true);
        setIsOnboardingOpen(true);
      } else {
        persistVerifiedProfile({
          ...hydratedProfile,
          avatar: onboardingDecision.resolvedAvatar,
          onboardingCompleted: true,
        });
        setIsAvatarOnlyOnboarding(false);
        setIsOnboardingOpen(false);
      }
    } else if (
      (currentAdminOverride?.kycStatus || latestServerKycStatusForCurrentUser) &&
      activeUser.studentId
    ) {
      const nextKyc = currentAdminOverride?.kycStatus || latestServerKycStatusForCurrentUser!;
      persistVerifiedProfile({
        ...activeUser,
        kycStatus: nextKyc,
      });
      if (nextKyc === 'verified' || nextKyc === 'pending_review') {
        setIsKycTestActive(false);
      }
    } else if (isInitialMount) {
      if (hasValidLocalProfile || isOnboardingDone) {
        if (localProfileParam) {
          persistVerifiedProfile(localProfileParam);
        }
        setIsAvatarOnlyOnboarding(false);
        setIsOnboardingOpen(false);
      } else {
        setUser({
          ...DEFAULT_PROFILE,
          telegramUserId: tgIdForBootstrap || 'web-local-student',
          telegramUsername: tgUsername || '',
          onboardingCompleted: false,
        });
        setIsAvatarOnlyOnboarding(false);
        setIsOnboardingOpen(true);
      }
    }
  };

  const refreshFromServer = async () => {
    const realTgUser = getRealTelegramUser();
    const rawTgId =
      window.Telegram?.WebApp?.initDataUnsafe?.user?.id ||
      realTgUser?.id ||
      user.telegramUserId;
    const tgIdForBootstrap = rawTgId !== undefined ? String(rawTgId) : undefined;
    try {
      const boot = await fetchMiniAppBootstrap(tgIdForBootstrap);
      applyBootstrapResponse(boot, tgIdForBootstrap, realTgUser?.username, false, true, true);
    } catch {
      // Ignore transient network errors during background poll
    }
  };

  const handleSyncWithBotServer = refreshFromServer;

  // Live 20-second background polling (only when tab is visible) + window focus/visibility sync for Cloudflare Quota Optimization
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshFromServer();
      }
    }, 20000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void handleSyncWithBotServer();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [user.studentId, user.telegramUserId, user.kycStatus]);

  // Live 45-second Heartbeat (`POST /api/miniapp/heartbeat`) for real onlineCount & onlineUsers
  useEffect(() => {
    const pageLabel = isAdminPanelOpen
      ? 'پنل مدیریت'
      : activeTab === 'events'
      ? 'کارگاه‌ها و رویدادها'
      : activeTab === 'achievements'
      ? 'افتخارات و جوایز'
      : activeTab === 'profile'
      ? 'پروفایل دانشجو'
      : 'صفحه اصلی';

    const fireHeartbeat = async () => {
      try {
        const hb = await sendHeartbeatToBot(user, pageLabel);
        if (typeof hb.onlineCount === 'number' && hb.onlineCount >= 0) {
          setOnlineCount(Math.max(1, hb.onlineCount));
        }
        if (Array.isArray(hb.onlineUsers)) {
          setOnlineUsers(hb.onlineUsers);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void fireHeartbeat();
    const hbInterval = window.setInterval(() => {
      void fireHeartbeat();
    }, 45000);

    return () => {
      window.clearInterval(hbInterval);
    };
  }, [user.studentId, user.fullName, user.cohortYear, user.telegramUserId, activeTab, isAdminPanelOpen]);

  const handleSyncTelegramChannel = async (customUrl?: string) => {
    setIsSyncingChannel(true);
    try {
      const res = await syncAnnouncementsFromTelegramChannel(
        customUrl || officialChannelUrl
      );
      setAnnouncementsCatalog(res.announcements);
      setOfficialChannelUrl(res.channelUrl);
    } finally {
      setIsSyncingChannel(false);
    }
  };

  useEffect(() => {
    const isNight = themeMode === 'night';
    if (isNight) {
      document.body.classList.remove('bg-[#F6F1E7]', 'text-[#14201B]');
      document.body.classList.add('bg-[#101622]', 'text-[#F6F1E7]');
    } else {
      document.body.classList.remove('bg-[#101622]', 'text-[#F6F1E7]');
      document.body.classList.add('bg-[#F6F1E7]', 'text-[#14201B]');
    }
    localStorage.setItem(THEME_STORAGE_KEY, themeMode);
  }, [themeMode]);

  const handleToggleTheme = () => {
    setThemeMode((prev) => (prev === 'night' ? 'day' : 'night'));
  };

  const handleToggleSound = () => {
    const active = toggleSound();
    setIsSoundActive(active);
  };

  const handleUpdateProfile = (
    updatedFields: Partial<UserProfile>,
    updatedStudentsFromBot?: AdminStudentDossier[],
    referralCodeUsed?: string
  ) => {
    const isAlreadyRegistered = Boolean(
      user.onboardingCompleted &&
        user.studentId &&
        String(user.studentId).trim().length >= 6
    );
    const isCompletingOnboarding =
      Boolean(updatedFields.onboardingCompleted) && !isAlreadyRegistered;

    // Allow explicit identity updates from OnboardingModal or AdminPanel
    const safeUpdatedFields: Partial<UserProfile> = isAlreadyRegistered
      ? {
          ...updatedFields,
          firstName: updatedFields.firstName ?? user.firstName,
          lastName: updatedFields.lastName ?? user.lastName,
          fullName: updatedFields.fullName ?? user.fullName,
          studentId: updatedFields.studentId ?? user.studentId,
          cohortYear: updatedFields.cohortYear ?? user.cohortYear,
          verifiedTelegramPhone:
            updatedFields.verifiedTelegramPhone ?? user.verifiedTelegramPhone,
          onboardingCompleted: true,
        }
      : updatedFields;

    const merged = { ...user, ...safeUpdatedFields };
    persistVerifiedProfile(merged);

    if (isCompletingOnboarding) {
      appendTransaction({
        id: `tx-onb-${Date.now()}`,
        title: 'پاداش خوشآمدگویی و تکمیل ثبت‌نام دانشجویی',
        amount: 5,
        date: new Date().toLocaleDateString('fa-IR'),
        category: 'onboarding',
        referenceCode: `ONB-${merged.studentId || '402'}`,
      });
      if (referralCodeUsed && referralCodeUsed.startsWith('REF-')) {
        appendTransaction({
          id: `tx-ref-bonus-${Date.now() + 1}`,
          title: `پاداش هدیه ورود با کد دعوت (${referralCodeUsed})`,
          amount: 5,
          date: new Date().toLocaleDateString('fa-IR'),
          category: 'onboarding',
          referenceCode: referralCodeUsed,
        });
      }
    }

    if (Array.isArray(updatedStudentsFromBot) && updatedStudentsFromBot.length > 0) {
      const overriddenFromBot = applyAdminOverridesToStudents(updatedStudentsFromBot);
      setStudentsCatalog(overriddenFromBot);
      localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(overriddenFromBot));
      return;
    }

    // Also sync active student in studentsCatalog if they have a valid studentId
    if (merged.studentId) {
      const cleanRefTargetId = (referralCodeUsed || '')
        .toUpperCase()
        .replace(/^REF[-_]/i, '')
        .trim();

      setStudentsCatalog((prev) => {
        const safePrev = Array.isArray(prev) ? prev : [];
        const exists = safePrev.some((s) => s.studentId === merged.studentId);
        const baseList = exists
          ? safePrev.map((s) =>
              s.studentId === merged.studentId
                ? {
                    ...s,
                    fullName: merged.fullName,
                    score: merged.score,
                    level: merged.level,
                    kycStatus: merged.kycStatus,
                    avatar: merged.avatar,
                    referredBy: merged.referredBy || s.referredBy,
                  }
                : s
            )
          : [
              {
                id: `stu-${Date.now()}`,
                fullName: merged.fullName,
                studentId: merged.studentId,
                telegramUserId: merged.telegramUserId,
                cohortYear: (merged.cohortYear as AdminStudentDossier['cohortYear']) || '1402',
                phone: merged.verifiedTelegramPhone || '',
                avatar: merged.avatar,
                score: merged.score,
                level: merged.level,
                kycStatus: merged.kycStatus,
                isBanned: false,
                attendedEvents: [],
                badges: ['20_badge_shield.png'],
                payments: [],
                chatLogs: [],
                referralCode: merged.referralCode,
                referredBy: merged.referredBy,
              },
              ...safePrev,
            ];

        // If completing onboarding with a valid referral code, award +10 points to the referrer student
        const nextRaw =
          isCompletingOnboarding && cleanRefTargetId
            ? baseList.map((s) => {
                const matchesInviter =
                  s.studentId !== merged.studentId &&
                  (s.telegramUserId === cleanRefTargetId ||
                    s.studentId === cleanRefTargetId ||
                    (s.referralCode &&
                      s.referralCode.toUpperCase() === `REF-${cleanRefTargetId}`));
                if (!matchesInviter) return s;
                return {
                  ...s,
                  score: (Number(s.score) || 0) + 10,
                  referredCount: (Number(s.referredCount) || 0) + 1,
                  referralPointsEarned: (Number(s.referralPointsEarned) || 0) + 10,
                };
              })
            : baseList;

        const next = applyAdminOverridesToStudents(nextRaw);
        localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    }
  };

  const handleCompleteAvatarOnly = async (selectedAvatar: string) => {
    const cleanAvatar = (selectedAvatar || '01_avatar_boy.png').trim();
    const realTg = getRealTelegramUser();
    const resolvedTgId =
      realTg?.id ||
      (user.telegramUserId && user.telegramUserId !== 'web-local-student'
        ? user.telegramUserId
        : 'web-local-student');
    const scopedAvatarKey = getScopedStorageKey(
      AVATAR_SELECTED_STORAGE_KEY,
      resolvedTgId
    );
    try {
      localStorage.setItem(scopedAvatarKey, cleanAvatar);
      localStorage.setItem(AVATAR_SELECTED_STORAGE_KEY, cleanAvatar);
    } catch {
      // Ignore storage quota errors
    }

    const updatedProfile: UserProfile = {
      ...user,
      avatar: cleanAvatar,
      telegramUserId: resolvedTgId,
      onboardingCompleted: true,
    };

    const nextChecksum = computeStateChecksum(
      updatedProfile.score,
      updatedProfile.studentId,
      updatedProfile.level,
      resolvedTgId
    );

    persistVerifiedProfile(updatedProfile);
    setIsAvatarOnlyOnboarding(false);
    setIsOnboardingOpen(false);

    // Ensure avatar is synced even if studentId was not yet present in a pending_review bot profile
    if (!updatedProfile.studentId) {
      await syncUserProfileToBot(updatedProfile, allTickets, nextChecksum);
    }
  };

  const handleKycStatusChange = (newStatus: KycStatus) => {
    if (
      isMasterAdminTelegramUser(user.telegramUserId) ||
      isProtectedMasterAccount(user)
    ) {
      handleUpdateProfile({ kycStatus: 'verified' });
      setIsKycTestActive(false);
      return;
    }
    saveAdminStudentOverride([user.id, user.studentId, user.telegramUserId], {
      kycStatus: newStatus,
    });
    handleUpdateProfile({ kycStatus: newStatus });
    if (newStatus === 'verified') {
      setIsKycTestActive(false);
    }
  };

  const appendTransaction = (tx: PointTransaction) => {
    setTransactions((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      const updated = [tx, ...safePrev];
      localStorage.setItem(TRANSACTIONS_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  const handleAppendReceiptItem = (item: AdminReceiptItem) => {
    setReceiptsCatalog((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      const updated = [item, ...safePrev];
      localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  const handleCompleteRegistration = (
    ticket: TicketRecord,
    pointsDeducted: number,
    pointsEarned: number
  ) => {
    const nextScore = Math.max(0, user.score - pointsDeducted + pointsEarned);
    handleUpdateProfile({ score: nextScore });

    const safeTickets = Array.isArray(allTickets) ? allTickets : [];
    const updatedTickets = [ticket, ...safeTickets];
    setAllTickets(updatedTickets);
    localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(updatedTickets));

    // Fix 1-5: Decrement workshop remaining capacity locally without overwriting the server's events list from a student client
    if (ticket.eventId) {
      setEventsCatalog((prev) => {
        const updatedEvents = decrementEventCapacityOnRegistration(
          Array.isArray(prev) ? prev : [],
          ticket.eventId
        );
        localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(updatedEvents));
        return updatedEvents;
      });
    }

    if (pointsDeducted > 0) {
      appendTransaction({
        id: `tx-disc-${Date.now()}`,
        title: `تخفیف امتیازی ثبت‌نام (${ticket.eventTitle})`,
        amount: -pointsDeducted,
        date: ticket.issuedAt,
        category: 'discount',
        referenceCode: ticket.trackingCode,
      });
    }

    if (pointsEarned > 0) {
      appendTransaction({
        id: `tx-rew-${Date.now() + 1}`,
        title: `پاداش ثبت‌نام در ${ticket.eventTitle}`,
        amount: pointsEarned,
        date: ticket.issuedAt,
        category: 'event',
        referenceCode: ticket.trackingCode,
      });
    }
  };

  const handleConsumeVoucherAndPoints = (voucherId: string, pointsDeducted: number) => {
    if (voucherId) {
      setVouchers((prev) => {
        const safePrev = Array.isArray(prev) ? prev : [];
        const next = safePrev.map((v) =>
          v.id === voucherId ? { ...v, isUsed: true } : v
        );
        localStorage.setItem(VOUCHERS_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    }
    if (pointsDeducted > 0) {
      const nextScore = Math.max(0, user.score - pointsDeducted);
      handleUpdateProfile({ score: nextScore });
      appendTransaction({
        id: `tx-disc-rcp-${Date.now()}`,
        title: 'کسر امتیاز تخفیف کارگاه (ثبت فیش واریزی)',
        amount: -pointsDeducted,
        date: new Date().toLocaleDateString('fa-IR'),
        category: 'discount',
        referenceCode: `DISC-${Date.now().toString().slice(-4)}`,
      });
    }
  };

  const handleAdminCheckInTicket = (
    checkedTicket: TicketRecord,
    issuedCert: CertificateInfo,
    rewardPoints: number
  ) => {
    setAllTickets((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      const exists = safePrev.some(
        (t) =>
          t.qrPayload === checkedTicket.qrPayload ||
          t.trackingCode === checkedTicket.trackingCode
      );
      const updated = exists
        ? safePrev.map((t) =>
            t.qrPayload === checkedTicket.qrPayload ||
            t.trackingCode === checkedTicket.trackingCode
              ? { ...t, checkedIn: true, checkedInAt: checkedTicket.checkedInAt }
              : t
          )
        : [checkedTicket, ...safePrev];
      localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });

    setCertificates((prev) => {
      const safePrev = Array.isArray(prev) ? prev : [];
      const updated = [
        issuedCert,
        ...safePrev.filter((c) => c.certificateId !== issuedCert.certificateId),
      ];
      localStorage.setItem(CERTIFICATES_STORAGE_KEY, JSON.stringify(updated));
      return updated;
    });

    if (checkedTicket.studentId === user.studentId) {
      const nextScore = user.score + rewardPoints;
      handleUpdateProfile({ score: nextScore });
      appendTransaction({
        id: `tx-chk-${Date.now()}`,
        title: `پاداش حضور در کارگاه (${checkedTicket.eventTitle})`,
        amount: rewardPoints,
        date: new Date().toLocaleDateString('fa-IR'),
        category: 'event',
        referenceCode: issuedCert.certificateId,
      });
    }
  };

  const handleRedeemLootboxSuccess = (
    costPoints: number,
    voucher?: DiscountVoucher,
    bonusPointsAwarded = 0
  ) => {
    const scopedUserKey = getScopedStorageKey(USER_STORAGE_KEY, user.telegramUserId);
    const rawSaved =
      localStorage.getItem(scopedUserKey) || localStorage.getItem(USER_STORAGE_KEY);
    if (rawSaved) {
      const parsed = safeJsonParse<UserProfile | null>(rawSaved, null);
      if (
        parsed &&
        (!verifyStateIntegrity(parsed, stateChecksum, parsed.telegramUserId) ||
          !verifyStateIntegrity(user, stateChecksum, user.telegramUserId))
      ) {
        // Fix 2: Never sign a tampered score! Reset score to 0 and resync from server.
        playError();
        const resetLvl = calculateLevelFromScore(0);
        persistVerifiedProfile({
          ...user,
          score: 0,
          level: resetLvl.level,
          rankTitle: resetLvl.rankTitle,
        });
        void refreshFromServer();
        return;
      }
    }

    const nextScore = Math.max(0, user.score - costPoints + bonusPointsAwarded);
    handleUpdateProfile({ score: nextScore });

    if (voucher) {
      const safeVouchers = Array.isArray(vouchers) ? vouchers : [];
      const updatedVouchers = [voucher, ...safeVouchers];
      setVouchers(updatedVouchers);
      localStorage.setItem(VOUCHERS_STORAGE_KEY, JSON.stringify(updatedVouchers));
    }

    appendTransaction({
      id: `tx-loot-${Date.now()}`,
      title: voucher
        ? `بازگشایی ${
            voucher.chestType === 'gold' ? 'صندوقچه طلایی صنایع' : 'صندوقچه برنزی'
          } (${voucher.title})`
        : bonusPointsAwarded > 0
        ? `بازگشایی صندوقچه شانس (+${bonusPointsAwarded} امتیاز هدیه)`
        : 'بازگشایی صندوقچه شانس (پوچ)',
      amount: -costPoints + bonusPointsAwarded,
      date: new Date().toLocaleDateString('fa-IR'),
      category: 'lootbox',
      referenceCode: voucher?.code || `LOOT-${Date.now().toString().slice(-4)}`,
    });
  };

  const handleClaimQuest = (
    questId: string,
    rewardPoints: number,
    questTitle: string
  ) => {
    const safeQuests = Array.isArray(quests) ? quests : [];
    const updatedQuests = safeQuests.map((q) =>
      q.id === questId ? { ...q, isClaimed: true } : q
    );
    setQuests(updatedQuests);
    localStorage.setItem(QUESTS_STORAGE_KEY, JSON.stringify(updatedQuests));

    const nextScore = user.score + rewardPoints;
    handleUpdateProfile({ score: nextScore });

    appendTransaction({
      id: `tx-qst-${Date.now()}`,
      title: `پاداش ماموریت: ${questTitle}`,
      amount: rewardPoints,
      date: new Date().toLocaleDateString('fa-IR'),
      category: 'quest',
      referenceCode: `QST-${questId.toUpperCase()}`,
    });
  };

  const handleUnlockSecretQuest = (questId: string, enteredCode: string): boolean => {
    const safeQuests = Array.isArray(quests) ? quests : [];
    const target = safeQuests.find((q) => q.id === questId);
    if (!target) return false;
    const expected = (target.secretCode || '').trim().toLowerCase();
    if (!expected || enteredCode.trim().toLowerCase() !== expected) {
      return false;
    }
    const updatedQuests = safeQuests.map((q) =>
      q.id === questId
        ? { ...q, unlockedByCode: true, progress: q.maxProgress || 1 }
        : q
    );
    setQuests(updatedQuests);
    localStorage.setItem(QUESTS_STORAGE_KEY, JSON.stringify(updatedQuests));
    return true;
  };

  const handleResetErrorState = () => {
    setIsAdminPanelOpen(false);
    setIsAdminVaultOpen(false);
    setIsQuickMenuOpen(false);
    setSelectedEventForCheckout(null);
    setActiveTab('home');
  };

  const existingStudentIds = useMemo(
    () =>
      (Array.isArray(studentsCatalog) ? studentsCatalog : [])
        .map((s) => s.studentId)
        .filter(Boolean),
    [studentsCatalog]
  );

  // Reference BOT_WORKER_BASE_URL for backend telemetry/binding verification
  void BOT_WORKER_BASE_URL;

  return (
    <PixelErrorBoundary onReset={handleResetErrorState}>
      <div
        className={`min-h-screen w-full max-w-full overflow-x-hidden relative flex flex-col font-sans transition-colors duration-200 text-right ${
          themeMode === 'night'
            ? 'bg-[#101622] text-[#F6F1E7]'
            : 'bg-[#F6F1E7] text-[#14201B]'
        }`}
        dir="rtl"
      >
        {isAdminPanelOpen && getValidAdminSession() ? (
          <AdminPanel
            isOpen={isAdminPanelOpen}
            initialModule={adminInitialModule}
            onClose={() => {
              clearAdminSession();
              setAuthenticatedAdmin(null);
              setIsAdminPanelOpen(false);
            }}
            themeMode={themeMode}
            currentAdmin={authenticatedAdmin}
            currentUser={user}
            userTickets={allTickets}
            certificates={certificates}
            featureFlags={featureFlags}
            students={studentsCatalog}
            events={eventsCatalog}
            receipts={receiptsCatalog}
            professors={professorsCatalog}
            admins={adminsCatalog}
            timers={timersCatalog}
            quests={quests}
            badgesCatalog={badgesCatalog}
            avatarsCatalog={avatarsCatalog}
            discountRule={discountRule}
            lootboxConfig={lootboxConfig}
            disputeTickets={disputeTickets}
            supportTickets={supportTicketsCatalog}
            onUpdateSupportTickets={(nextChats) => {
              setSupportTicketsCatalog(nextChats);
              saveStoredSupportChats(nextChats);
            }}
            announcements={announcementsCatalog}
            channelUrl={officialChannelUrl}
            featuredEventId={featuredEventId}
            aboutConfig={aboutConfig}
            botConfig={botConfig}
            uiTexts={uiTexts}
            onUpdateUiTexts={(nextUiTexts) => {
              setUiTexts(nextUiTexts);
              saveStoredCustomUiTexts(nextUiTexts);
            }}
            onUpdateBotConfig={(nextBotConfig) => {
              setBotConfig(nextBotConfig);
              saveStoredBotConfig(nextBotConfig);
            }}
            onEnterVisualEditMode={() => {
              touchAdminSession();
              setIsAdminPanelOpen(false);
              setIsVisualEditMode(true);
            }}
            onlineCount={onlineCount}
            onlineUsers={onlineUsers}
            onUpdateEvents={(nextEvents) => {
              const normalizedNext = normalizeEventsList(nextEvents);
              setEventsCatalog(normalizedNext);
              localStorage.setItem(
                EVENTS_STORAGE_KEY,
                JSON.stringify(normalizedNext)
              );
            }}
            onUpdateFeaturedEventId={(nextId) => {
              setFeaturedEventId(nextId);
              localStorage.setItem(FEATURED_EVENT_STORAGE_KEY, nextId);
            }}
            onUpdateAboutConfig={(nextAbout) => {
              setAboutConfig(nextAbout);
              localStorage.setItem(ABOUT_CONFIG_STORAGE_KEY, JSON.stringify(nextAbout));
            }}
            onUpdateProfessors={(nextProfs) => {
              setProfessorsCatalog(nextProfs);
              localStorage.setItem(PROFESSORS_STORAGE_KEY, JSON.stringify(nextProfs));
            }}
            onUpdateQuests={(nextQuests) => {
              setQuests(nextQuests);
              localStorage.setItem(QUESTS_STORAGE_KEY, JSON.stringify(nextQuests));
            }}
            onUpdateAdmins={(nextAdmins) => {
              const safeAdmins = sanitizeAdminsForStorage(nextAdmins);
              setAdminsCatalog(safeAdmins);
              localStorage.setItem(ADMINS_STORAGE_KEY, JSON.stringify(safeAdmins));
            }}
            onUpdateFeatureFlags={(nextFlags) => {
              setFeatureFlags(nextFlags);
              localStorage.setItem(FEATURE_FLAGS_STORAGE_KEY, JSON.stringify(nextFlags));
            }}
            onUpdateStudents={(nextStudents) => {
              setStudentsCatalog(nextStudents);
              localStorage.setItem(STUDENTS_STORAGE_KEY, JSON.stringify(nextStudents));
            }}
            onUpdateReceipts={(nextReceipts) => {
              setReceiptsCatalog(nextReceipts);
              localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(nextReceipts));
            }}
            onUpdateDisputeTickets={(nextDisputes) => {
              setDisputeTickets(nextDisputes);
              localStorage.setItem(DISPUTE_TICKETS_STORAGE_KEY, JSON.stringify(nextDisputes));
            }}
            onUpdateTimers={(nextTimers) => {
              setTimersCatalog(nextTimers);
              localStorage.setItem(TIMERS_STORAGE_KEY, JSON.stringify(nextTimers));
            }}
            onUpdateBadges={(nextBadges) => {
              setBadgesCatalog(nextBadges);
              localStorage.setItem(BADGES_STORAGE_KEY, JSON.stringify(nextBadges));
            }}
            onUpdateAvatars={(nextAvatars) => {
              setAvatarsCatalog(nextAvatars);
              localStorage.setItem(AVATARS_STORAGE_KEY, JSON.stringify(nextAvatars));
            }}
            onUpdateTickets={(nextTickets) => {
              setAllTickets(nextTickets);
              localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(nextTickets));
            }}
            onUpdateDiscountRule={(nextRule) => {
              setDiscountRule(nextRule);
              localStorage.setItem(DISCOUNT_RULE_STORAGE_KEY, JSON.stringify(nextRule));
            }}
            onUpdateLootboxConfig={(nextLootbox) => {
              setLootboxConfig(nextLootbox);
              localStorage.setItem(
                LOOTBOX_CONFIG_STORAGE_KEY,
                JSON.stringify(nextLootbox)
              );
            }}
            onUpdateAnnouncements={(nextAnns) => {
              setAnnouncementsCatalog(nextAnns);
              saveStoredAnnouncements(nextAnns);
            }}
            onUpdateChannelUrl={(nextUrl) => {
              const saved = saveChannelUrl(nextUrl);
              setOfficialChannelUrl(saved);
            }}
            onUpdateCurrentUserProfile={handleUpdateProfile}
            onCheckInTicket={handleAdminCheckInTicket}
            onSyncWithBotServer={handleSyncWithBotServer}
            onAwardCurrentStudentPoints={(deltaPoints, reason) => {
              const nextScore = Math.max(0, user.score + deltaPoints);
              handleUpdateProfile({ score: nextScore });
              appendTransaction({
                id: `tx-adm-${Date.now()}`,
                title: reason,
                amount: deltaPoints,
                date: new Date().toLocaleDateString('fa-IR'),
                category: 'event',
                referenceCode: 'ADM-PANEL',
              });
            }}
          />
        ) : featureFlags.globalMaintenanceMode || featureFlags.maintenanceMode ? (
          <div className="min-h-screen w-full flex flex-col items-center justify-between p-6 bg-gradient-to-b from-[#0E1520] via-[#131D2D] to-[#0B1018] text-[#F6F1E7] select-none">
            <div className="w-full max-w-md pt-6 flex items-center justify-center">
              <span className="px-3.5 py-1.5 rounded-full bg-[#D4AB58]/15 border border-[#D4AB58]/40 text-[#D4AB58] text-[11px] font-black">
                انجمن علمی مهندسی صنایع دانشگاه فردوسی مشهد
              </span>
            </div>

            <div className="my-auto max-w-lg w-full rounded-3xl border-2 border-[#D4AB58]/60 bg-[#151F2E]/95 p-6 sm:p-8 text-center space-y-4 shadow-2xl">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[#D4AB58]/15 border-2 border-[#D4AB58] flex items-center justify-center text-3xl shadow-inner">
                🛠
              </div>
              <h1 className="text-base sm:text-lg font-black text-[#D4AB58] leading-relaxed">
                🛠 مینی‌اپ انجمن علمی مهندسی صنایع در حال بروزرسانی است و موقتاً توسط مدیریت بسته شده است.
              </h1>
              <p className="text-xs font-bold text-[#A3C1AD] leading-relaxed">
                هم‌اکنون تیم فنی انجمن در حال ارتقای زیرساخت‌ها و بروزرسانی بخش‌های مینی‌اپ است. لطفاً دقایقی دیگر مجدداً مراجعه فرمایید.
              </p>
            </div>

            <div className="pb-4 pt-6 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (getValidAdminSession()) {
                    setIsAdminPanelOpen(true);
                  } else {
                    setIsAdminVaultOpen(true);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#1B2638] hover:bg-[#233148] text-[#D4AB58] border border-[#D4AB58]/40 text-[11px] font-black cursor-pointer transition-all shadow"
              >
                🔐 ورود ادمین / مدیریت
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col lg:flex-row w-full">
            <DesktopSidebar
              user={user}
              activeTab={activeTab}
              themeMode={themeMode}
              isSoundActive={isSoundActive}
              onChangeTab={setActiveTab}
              onToggleTheme={handleToggleTheme}
              onToggleSound={handleToggleSound}
              onOpenProfessorsModal={() => setIsProfessorsModalOpen(true)}
              onOpenRemindersModal={() => setIsRemindersModalOpen(true)}
              onOpenSupportModal={() => setIsSupportModalOpen(true)}
              onOpenAnnouncementsDrawer={() => setIsAnnouncementsDrawerOpen(true)}
              onOpenCurriculumModal={() => setIsCurriculumModalOpen(true)}
              onAvatarStealthTap={handleStealthTapGesture}
            />

            <main className="flex-1 w-full max-w-full min-w-0 overflow-x-hidden lg:max-w-6xl xl:max-w-7xl mx-auto lg:px-6 relative">
              {isBootstrapping && !user.studentId ? (
                <div className="p-6 lg:py-20 max-w-md mx-auto flex flex-col items-center justify-center text-center gap-3">
                  <div className="w-12 h-12 rounded-2xl border-2 border-[#D4AB58] bg-[#354B40]/30 flex items-center justify-center animate-pulse">
                    <span className="text-xl">⚙️</span>
                  </div>
                  <div className="text-xs font-black text-[#D4AB58]">
                    در حال همگام‌سازی پروفایل با سرور ربات انجمن صنایع...
                  </div>
                </div>
              ) : isCurrentStudentBanned ? (
                <div className="p-6 lg:py-16 max-w-xl mx-auto">
                  <div className="p-6 rounded-3xl border-2 border-rose-500 bg-rose-950/90 text-white text-center space-y-3 shadow-2xl">
                    <div className="text-base font-black text-rose-300">
                      🚫 دسترسی این حساب دانشجویی توسط ادمین انجمن صنایع قفل شده است
                    </div>
                    <p className="text-xs opacity-85 leading-relaxed">
                      در صورت نیاز به بررسی وضعیت حساب کاربری خود، از طریق ربات رسمی تلگرام انجمن علمی مهندسی صنایع با پشتیبانی در ارتباط باشید.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {activeTab === 'home' && (
                    <HomeTab
                      user={user}
                      themeMode={themeMode}
                      isSoundActive={isSoundActive}
                      announcements={announcementsCatalog}
                      channelUrl={officialChannelUrl}
                      featuredEvent={activeFeaturedEvent}
                      userTickets={currentStudentTickets}
                      receipts={receiptsCatalog}
                      realStudents={studentsCatalog}
                      serverReferralStats={serverReferralStats}
                      onToggleTheme={handleToggleTheme}
                      onToggleSound={handleToggleSound}
                      onChangeTab={setActiveTab}
                      onOpenQuickMenu={() => setIsQuickMenuOpen(true)}
                      onOpenAnnouncementsDrawer={(initialTab = 'channel') => {
                        setAnnouncementsInitialTab(initialTab);
                        setIsAnnouncementsDrawerOpen(true);
                      }}
                      onOpenProfessorsModal={() => setIsProfessorsModalOpen(true)}
                      onOpenRemindersModal={() => setIsRemindersModalOpen(true)}
                      onOpenSupportModal={() => setIsSupportModalOpen(true)}
                      onOpenCurriculumModal={() => setIsCurriculumModalOpen(true)}
                      onStealthTap={handleStealthTapGesture}
                      onOpenEventDetails={(clickedEventId) => {
                        if (!featureFlags.eventsRegistrationEnabled) {
                          setActiveTab('events');
                          return;
                        }
                        const safeEvs = normalizeEventsList(
                          Array.isArray(eventsCatalog) && eventsCatalog.length > 0
                            ? eventsCatalog
                            : EVENTS_DATA
                        );
                        const ev =
                          safeEvs.find((e) => e.id === clickedEventId) ||
                          activeFeaturedEvent ||
                          safeEvs[0];
                        setSelectedEventForCheckout(normalizeEvent(ev));
                      }}
                    />
                  )}

                  {activeTab === 'events' && (
                    <EventsTab
                      themeMode={themeMode}
                      events={eventsCatalog}
                      user={user}
                      userTickets={currentStudentTickets}
                      receipts={receiptsCatalog}
                      registrationEnabled={featureFlags.eventsRegistrationEnabled}
                      onBackToHome={() => setActiveTab('home')}
                      onSelectEventForCheckout={(event) =>
                        setSelectedEventForCheckout(normalizeEvent(event))
                      }
                      onTriggerStealthAdmin={() => setIsAdminVaultOpen(true)}
                    />
                  )}

                  {activeTab === 'achievements' && (
                    <AchievementsTab
                      user={user}
                      themeMode={themeMode}
                      storedChecksum={stateChecksum}
                      vouchers={vouchers}
                      quests={quests}
                      userTickets={currentStudentTickets}
                      realStudents={studentsCatalog}
                      badgesCatalog={badgesCatalog}
                      lootboxConfig={lootboxConfig}
                      leaderboardEnabled={featureFlags.leaderboardEnabled}
                      lootboxStoreEnabled={featureFlags.lootboxStoreEnabled}
                      onBackToHome={() => setActiveTab('home')}
                      onRedeemLootboxSuccess={handleRedeemLootboxSuccess}
                      onTamperReset={() => persistVerifiedProfile(user)}
                      onClaimQuest={handleClaimQuest}
                      onUnlockSecretQuest={handleUnlockSecretQuest}
                    />
                  )}

                  {activeTab === 'profile' && (
                    <ProfileTab
                      user={user}
                      themeMode={themeMode}
                      isSoundActive={isSoundActive}
                      userTickets={currentStudentTickets}
                      certificates={certificates}
                      transactions={transactions}
                      vouchers={vouchers}
                      badgesCatalog={badgesCatalog}
                      studentAvatars={avatarsCatalog}
                      realStudents={studentsCatalog}
                      serverReferralStats={serverReferralStats}
                      initialOpenModal={profileInitialModal}
                      onClearInitialModal={() => setProfileInitialModal(null)}
                      onSelectAvatar={(avatarUrl) => handleUpdateProfile({ avatar: avatarUrl })}
                      onBackToHome={() => setActiveTab('home')}
                      onToggleTheme={handleToggleTheme}
                      onToggleSound={handleToggleSound}
                      onOpenOnboardingEdit={() => setIsOnboardingOpen(true)}
                      onOpenCurriculumModal={() => setIsCurriculumModalOpen(true)}
                      onStealthTap={handleStealthTapGesture}
                    />
                  )}
                </>
              )}
            </main>

            <BottomNav
              activeTab={activeTab}
              onChangeTab={setActiveTab}
              themeMode={themeMode}
            />
          </div>
        )}

        <QuickMenuDrawer
          isOpen={isQuickMenuOpen}
          onClose={() => setIsQuickMenuOpen(false)}
          themeMode={themeMode}
          isSoundActive={isSoundActive}
          onToggleTheme={handleToggleTheme}
          onToggleSound={handleToggleSound}
          onEditProfileAvatar={() => {
            setActiveTab('profile');
            setProfileInitialModal('settings');
          }}
          onOpenActiveEvents={() => {
            setActiveTab('events');
          }}
          onOpenEventHistory={() => {
            setActiveTab('profile');
            setProfileInitialModal('history');
          }}
        />

        <CheckoutDrawer
          event={selectedEventForCheckout}
          isOpen={!!selectedEventForCheckout}
          onClose={() => setSelectedEventForCheckout(null)}
          user={user}
          themeMode={themeMode}
          botConfig={botConfig}
          userTickets={currentStudentTickets}
          receipts={receiptsCatalog}
          vouchers={vouchers}
          onConsumeVoucher={handleConsumeVoucherAndPoints}
          discountRule={{
            pointsStep: discountRule.pointsStep,
            discountTomansPerStep: discountRule.discountTomansPerStep,
            minPoints: discountRule.minPoints,
            maxPoints: discountRule.maxPoints,
            pointsUnit: discountRule.pointsStep,
            discountToman: discountRule.discountTomansPerStep,
          }}
          onCompleteRegistration={handleCompleteRegistration}
          onSubmitReceipt={handleAppendReceiptItem}
          onRefreshFromServer={refreshFromServer}
        />

        {!isAdminPanelOpen &&
          !isVisualEditMode &&
          !isOnboardingOpen &&
          !isMasterAdminTelegramUser(user.telegramUserId) &&
          !isProtectedMasterAccount(user) &&
          ((!isBotPreRegistered &&
            (user.kycStatus === 'required' || user.kycStatus === 'kyc_locked')) ||
            isKycTestActive) && (
            <KycLockOverlay
              status={
                isKycTestActive && user.kycStatus === 'verified'
                  ? 'required'
                  : user.kycStatus
              }
              themeMode={themeMode}
              onUpdateStatus={handleKycStatusChange}
              studentId={user.studentId}
              fullName={user.fullName}
              cohortYear={user.cohortYear}
              onSubmitKycCard={handleAppendReceiptItem}
              onRefreshFromServer={refreshFromServer}
            />
          )}

        <AdminVaultModal
          isOpen={isAdminVaultOpen}
          onClose={() => setIsAdminVaultOpen(false)}
          admins={adminsCatalog}
          profileTelegramId={user.telegramUserId}
          onUnlockSuccess={(matchedAdmin) => {
            setAuthenticatedAdmin(matchedAdmin || null);
            setAdminInitialModule(1);
            setIsAdminVaultOpen(false);
            setIsAdminPanelOpen(true);
          }}
          themeMode={themeMode}
        />

        <OnboardingModal
          isOpen={isOnboardingOpen && !isAdminPanelOpen && !isAdminVaultOpen && !isVisualEditMode}
          onClose={() => {
            setIsOnboardingOpen(false);
            setIsAvatarOnlyOnboarding(false);
          }}
          onComplete={handleUpdateProfile}
          currentProfile={user}
          themeMode={themeMode}
          studentAvatars={avatarsCatalog}
          existingStudents={studentsCatalog}
          onRefreshFromServer={refreshFromServer}
          avatarOnlyMode={isAvatarOnlyOnboarding}
          onCompleteAvatarOnly={handleCompleteAvatarOnly}
          onDisputeSubmitted={(ticket) => {
            setDisputeTickets((prev) => {
              const next = [ticket, ...(Array.isArray(prev) ? prev : [])];
              localStorage.setItem(DISPUTE_TICKETS_STORAGE_KEY, JSON.stringify(next));
              return next;
            });
          }}
        />

        <AnnouncementsDrawer
          isOpen={isAnnouncementsDrawerOpen}
          onClose={() => setIsAnnouncementsDrawerOpen(false)}
          themeMode={themeMode}
          announcements={announcementsCatalog}
          channelUrl={officialChannelUrl}
          aboutConfig={aboutConfig}
          initialSubTab={announcementsInitialTab}
          onSyncChannel={() => handleSyncTelegramChannel()}
          isSyncing={isSyncingChannel}
        />

        <CurriculumModal
          isOpen={isCurriculumModalOpen}
          onClose={() => setIsCurriculumModalOpen(false)}
          themeMode={themeMode}
          studentCohortYear={user.cohortYear}
          chartEnabled={featureFlags.chartEnabled !== false}
          telegramId={user.telegramUserId || user.id}
          passedCourseIds={chartProgressIds}
          onUpdatePassedCourseIds={(nextIds) => {
            const clean = saveStoredChartProgress(nextIds);
            setChartProgressIds(clean);
          }}
          professors={professorsCatalog}
          onOpenProfessorSchedule={(profId) => {
            setIsCurriculumModalOpen(false);
            setDeepLinkProfessorId(profId);
            setIsProfessorsModalOpen(true);
          }}
        />

        <ProfessorsModal
          isOpen={isProfessorsModalOpen}
          onClose={() => {
            setIsProfessorsModalOpen(false);
            setDeepLinkProfessorId(null);
          }}
          themeMode={themeMode}
          professors={professorsCatalog}
          professorsDirectoryEnabled={featureFlags.professorsDirectoryEnabled}
          showVroomButton={botConfig.showVroomButton !== false}
          initialProfessorId={deepLinkProfessorId}
          onClearInitialProfessor={() => setDeepLinkProfessorId(null)}
        />

        <RemindersModal
          isOpen={isRemindersModalOpen}
          onClose={() => setIsRemindersModalOpen(false)}
          themeMode={themeMode}
          scheduledTimers={timersCatalog}
          allowStudentTimers={featureFlags.allowStudentTimers !== false}
        />

        <SupportModal
          isOpen={isSupportModalOpen}
          onClose={() => setIsSupportModalOpen(false)}
          themeMode={themeMode}
          user={user}
          certificates={certificates}
          supportTickets={supportTicketsCatalog}
          onUpdateSupportTickets={(nextChats) => {
            setSupportTicketsCatalog(nextChats);
            saveStoredSupportChats(nextChats);
          }}
          supportTicketsEnabled={featureFlags.supportTicketsEnabled}
          onTriggerStealthAdmin={() => setIsAdminVaultOpen(true)}
        />

        <VisualTextEditorOverlay
          uiTexts={uiTexts}
          isVisualEditMode={isVisualEditMode}
          themeMode={themeMode}
          adminTelegramId={authenticatedAdmin?.telegramId || user.telegramUserId}
          onUpdateUiTexts={(nextUiTexts) => {
            setUiTexts(nextUiTexts);
            saveStoredCustomUiTexts(nextUiTexts);
          }}
          onExitVisualEditMode={() => {
            touchAdminSession();
            setIsVisualEditMode(false);
            setAdminInitialModule(10);
            setIsAdminPanelOpen(true);
          }}
        />
      </div>
    </PixelErrorBoundary>
  );
}
