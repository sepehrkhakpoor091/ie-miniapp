import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBotPreRegisteredStudent,
  normalizeBootstrapProfile,
  resolveBootstrapOnboardingDecision,
} from './bootstrapProfile';

test('normalizeBootstrapProfile maps bot KV aliases (name, entryYear, phone, telegramId) without inventing default avatar', () => {
  const result = normalizeBootstrapProfile({
    telegramId: '512345678',
    name: 'علی رضایی',
    studentId: '4021234567',
    entryYear: '1402',
    phone: '09151234567',
    kycStatus: 'verified',
    score: 85,
  });

  assert.ok(result);
  assert.equal(result.fullName, 'علی رضایی');
  assert.equal(result.firstName, 'علی');
  assert.equal(result.lastName, 'رضایی');
  assert.equal(result.studentId, '4021234567');
  assert.equal(result.cohortYear, '1402');
  assert.equal(result.verifiedTelegramPhone, '09151234567');
  assert.equal(result.telegramUserId, '512345678');
  assert.equal(result.kycStatus, 'verified');
  assert.equal(result.score, 85);
  assert.equal(result.avatar, '');
});

test('bot-registered student without avatar routes strictly to avatar-only step and never blocks with KYC', () => {
  const decision = resolveBootstrapOnboardingDecision({
    rawProfile: {
      name: 'سارا محمدی',
      studentId: '4019876543',
      entryYear: '1401',
      phone: '09120001122',
      kycStatus: 'verified',
      avatar: '',
    },
    fallbackTelegramId: '777888999',
    hasValidLocalProfile: false,
    localAvatar: '',
    isOnboardingDone: false,
  });

  assert.equal(decision.isPreRegisteredFromBot, true);
  assert.equal(decision.needsAvatarOnly, true);
  assert.equal(decision.needsFullOnboarding, false);
  assert.equal(decision.shouldBlockWithKyc, false);
  assert.equal(decision.resolvedAvatar, '');
});

test('bot student with pending_review kycStatus skips full onboarding and KYC overlay and only asks for avatar if missing', () => {
  assert.equal(
    isBotPreRegisteredStudent({
      kycStatus: 'pending_review',
      name: 'مهسا کریمی',
    }),
    true
  );

  const decision = resolveBootstrapOnboardingDecision({
    rawProfile: {
      name: 'مهسا کریمی',
      studentId: '4031122334',
      kycStatus: 'pending_review',
    },
    hasValidLocalProfile: false,
    localAvatar: '',
    isOnboardingDone: false,
  });

  assert.equal(decision.isPreRegisteredFromBot, true);
  assert.equal(decision.needsAvatarOnly, true);
  assert.equal(decision.needsFullOnboarding, false);
  assert.equal(decision.shouldBlockWithKyc, false);
});

test('bot-verified student with server avatar enters main app directly without any onboarding', () => {
  const decision = resolveBootstrapOnboardingDecision({
    rawProfile: {
      fullName: 'حسین احمدی',
      studentId: '4004455667',
      entryYear: '1400',
      phone: '09159998877',
      kycStatus: 'verified',
      avatar: '07_char_laptop.png',
    },
    hasValidLocalProfile: false,
    localAvatar: '',
    isOnboardingDone: false,
  });

  assert.equal(decision.isPreRegisteredFromBot, true);
  assert.equal(decision.needsAvatarOnly, false);
  assert.equal(decision.needsFullOnboarding, false);
  assert.equal(decision.shouldBlockWithKyc, false);
  assert.equal(decision.resolvedAvatar, '07_char_laptop.png');
});

test('bot-verified student with saved local avatar enters main app directly', () => {
  const decision = resolveBootstrapOnboardingDecision({
    rawProfile: {
      name: 'نگار نادری',
      studentId: '4025544332',
      kycStatus: 'verified',
      avatar: '',
    },
    hasValidLocalProfile: true,
    localAvatar: '02_avatar_girl.png',
    isOnboardingDone: true,
  });

  assert.equal(decision.isPreRegisteredFromBot, true);
  assert.equal(decision.needsAvatarOnly, false);
  assert.equal(decision.resolvedAvatar, '02_avatar_girl.png');
});

test('brand-new student without bot record opens full onboarding', () => {
  const decision = resolveBootstrapOnboardingDecision({
    rawProfile: null,
    hasValidLocalProfile: false,
    localAvatar: '',
    isOnboardingDone: false,
  });

  assert.equal(decision.isPreRegisteredFromBot, false);
  assert.equal(decision.needsAvatarOnly, false);
  assert.equal(decision.needsFullOnboarding, true);
});
