/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Official Industrial Engineering Undergraduate Curriculum (B.Sc.)
 * Ferdowsi University of Mashhad — Approved 1399 (مصوب ۱۳۹۹) — Total: 142 Units
 * Breakdown: 17 Basic + 22 General + 84 Specialized (incl. 2 Internship) + 19 Elective (incl. 2 Life Skills)
 */

export type CurriculumCourseCategory =
  | 'basic'
  | 'general'
  | 'specialized'
  | 'elective'
  | 'internship';

export type CurriculumTermSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 'internship' | 'elective';

export interface OfficialCourse {
  id: string;
  title: string;
  units: number;
  category: CurriculumCourseCategory;
  term: CurriculumTermSlot;
  prereqs: string[];
  coreqs: string[];
  note?: string;
}

export const CURRICULUM_TOTAL_UNITS = 142;

export const CATEGORY_UNIT_TARGETS = {
  basic: 17,
  general: 22,
  specialized: 84, // Includes 2-unit internship
  elective: 19, // Includes 2-unit life_skills + 17 elective units
} as const;

export const CATEGORY_LABELS_FA: Record<CurriculumCourseCategory, string> = {
  basic: 'پایه',
  general: 'عمومی',
  specialized: 'تخصصی',
  elective: 'اختیاری',
  internship: 'کارآموزی',
};

export const TERM_ELECTIVE_PLACEHOLDERS: Record<
  7 | 8,
  {
    term: 7 | 8;
    units: number;
    label: string;
  }
> = {
  7: {
    term: 7,
    units: 9,
    label: '+ ۹ واحد درس اختیاری (۳ درس)',
  },
  8: {
    term: 8,
    units: 8,
    label: '+ ۸ واحد درس اختیاری (دو درس ۳ واحدی و یک درس ۲ واحدی)',
  },
};

export const TERM_EXPECTED_UNITS: Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, number> = {
  1: 17,
  2: 18,
  3: 18,
  4: 17,
  5: 18,
  6: 18,
  7: 18, // 9 mandatory + 9 elective
  8: 16, // 8 mandatory + 8 elective (+ 2 internship from year 3 onward)
};

export const TERM_COURSES_1399: OfficialCourse[] = [
  // --- ترم ۱ (۱۷ واحد) ---
  {
    id: 'math1',
    title: 'ریاضی عمومی ۱',
    units: 3,
    category: 'basic',
    term: 1,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'phys1',
    title: 'فیزیک ۱',
    units: 3,
    category: 'basic',
    term: 1,
    prereqs: [],
    coreqs: ['math1'],
  },
  {
    id: 'econ1',
    title: 'اقتصاد عمومی ۱',
    units: 2,
    category: 'basic',
    term: 1,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'intro_ie',
    title: 'آشنایی با مهندسی صنایع',
    units: 1,
    category: 'basic',
    term: 1,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'tech_draw1',
    title: 'نقشه‌کشی صنعتی ۱',
    units: 2,
    category: 'specialized',
    term: 1,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'workshop1',
    title: 'کارگاه عمومی ۱',
    units: 1,
    category: 'specialized',
    term: 1,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'life_skills',
    title: 'مهارت‌های زندگی دانشجویی',
    units: 2,
    category: 'elective',
    term: 1,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'gen_eng',
    title: 'زبان خارجه عمومی',
    units: 3,
    category: 'general',
    term: 1,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۲ (۱۸ واحد) ---
  {
    id: 'math2',
    title: 'ریاضی عمومی ۲',
    units: 3,
    category: 'basic',
    term: 2,
    prereqs: ['math1'],
    coreqs: [],
  },
  {
    id: 'econ2',
    title: 'اقتصاد عمومی ۲',
    units: 2,
    category: 'basic',
    term: 2,
    prereqs: ['econ1'],
    coreqs: [],
  },
  {
    id: 'comp_prog',
    title: 'برنامه‌نویسی کامپیوتر',
    units: 3,
    category: 'specialized',
    term: 2,
    prereqs: ['math1'],
    coreqs: [],
  },
  {
    id: 'mgmt_org',
    title: 'اصول مدیریت و تئوری سازمان',
    units: 2,
    category: 'specialized',
    term: 2,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'eng_design1',
    title: 'مبانی طراحی مهندسی ۱',
    units: 2,
    category: 'specialized',
    term: 2,
    prereqs: ['math1', 'phys1'],
    coreqs: [],
  },
  {
    id: 'accounting',
    title: 'اصول حسابداری و هزینه‌یابی',
    units: 3,
    category: 'specialized',
    term: 2,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'workshop2',
    title: 'کارگاه عمومی ۲',
    units: 1,
    category: 'specialized',
    term: 2,
    prereqs: ['workshop1'],
    coreqs: [],
  },
  {
    id: 'maaref1',
    title: 'معارف اسلامی (۱)',
    units: 2,
    category: 'general',
    term: 2,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۳ (۱۸ واحد) ---
  {
    id: 'diff_eq',
    title: 'معادلات دیفرانسیل',
    units: 3,
    category: 'basic',
    term: 3,
    prereqs: ['math2'],
    coreqs: [],
  },
  {
    id: 'prob',
    title: 'نظریه احتمال و کاربردها',
    units: 3,
    category: 'specialized',
    term: 3,
    prereqs: ['math2'],
    coreqs: [],
  },
  {
    id: 'or_basics',
    title: 'مبانی تحقیق در عملیات',
    units: 2,
    category: 'specialized',
    term: 3,
    prereqs: [],
    coreqs: ['math2'],
  },
  {
    id: 'elec_basics',
    title: 'مبانی مهندسی برق و کارگاه',
    units: 3,
    category: 'specialized',
    term: 3,
    prereqs: ['phys1', 'tech_draw1'],
    coreqs: [],
  },
  {
    id: 'prod_proc1',
    title: 'فرایندهای تولید ۱',
    units: 2,
    category: 'specialized',
    term: 3,
    prereqs: ['workshop1', 'tech_draw1', 'eng_design1'],
    coreqs: [],
  },
  {
    id: 'persian',
    title: 'فارسی عمومی',
    units: 3,
    category: 'general',
    term: 3,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'maaref2',
    title: 'معارف اسلامی (۲)',
    units: 2,
    category: 'general',
    term: 3,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۴ (۱۷ واحد) ---
  {
    id: 'or1',
    title: 'تحقیق در عملیات ۱',
    units: 3,
    category: 'specialized',
    term: 4,
    prereqs: ['or_basics'],
    coreqs: ['comp_prog'],
  },
  {
    id: 'eng_stat',
    title: 'آمار مهندسی',
    units: 3,
    category: 'specialized',
    term: 4,
    prereqs: ['prob'],
    coreqs: [],
  },
  {
    id: 'proj_mgmt',
    title: 'مدیریت پروژه',
    units: 2,
    category: 'specialized',
    term: 4,
    prereqs: ['mgmt_org'],
    coreqs: [],
  },
  {
    id: 'eng_econ',
    title: 'اقتصاد مهندسی',
    units: 3,
    category: 'specialized',
    term: 4,
    prereqs: ['accounting'],
    coreqs: ['prob'],
  },
  {
    id: 'prod_proc2',
    title: 'فرآیندهای تولید ۲',
    units: 3,
    category: 'specialized',
    term: 4,
    prereqs: ['prod_proc1'],
    coreqs: [],
  },
  {
    id: 'pe_gen',
    title: 'تربیت بدنی',
    units: 1,
    category: 'general',
    term: 4,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'maaref3',
    title: 'معارف اسلامی (۳)',
    units: 2,
    category: 'general',
    term: 4,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۵ (۱۸ واحد) ---
  {
    id: 'proj_ctrl',
    title: 'برنامه‌ریزی و کنترل پروژه',
    units: 3,
    category: 'specialized',
    term: 5,
    prereqs: ['or1', 'prob', 'proj_mgmt'],
    coreqs: [],
  },
  {
    id: 'work_study',
    title: 'ارزیابی کار و زمان',
    units: 3,
    category: 'specialized',
    term: 5,
    prereqs: ['prod_proc1'],
    coreqs: [],
  },
  {
    id: 'inv_ctrl1',
    title: 'برنامه‌ریزی و کنترل موجودی ۱',
    units: 3,
    category: 'specialized',
    term: 5,
    prereqs: ['or1', 'prob'],
    coreqs: [],
  },
  {
    id: 'sys_analysis',
    title: 'تحلیل سیستم‌ها',
    units: 3,
    category: 'specialized',
    term: 5,
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'decision_th',
    title: 'نظریه تصمیم‌گیری',
    units: 3,
    category: 'specialized',
    term: 5,
    prereqs: ['or1', 'prob'],
    coreqs: [],
  },
  {
    id: 'sport1',
    title: 'ورزش ۱',
    units: 1,
    category: 'general',
    term: 5,
    prereqs: ['pe_gen'],
    coreqs: [],
  },
  {
    id: 'maaref4',
    title: 'معارف اسلامی (۴)',
    units: 2,
    category: 'general',
    term: 5,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۶ (۱۸ واحد) ---
  {
    id: 'facility_plan',
    title: 'طرح‌ریزی واحدهای صنعتی',
    units: 3,
    category: 'specialized',
    term: 6,
    prereqs: ['work_study', 'or1'],
    coreqs: [],
  },
  {
    id: 'comp_app_ie',
    title: 'کاربرد کامپیوتر در مهندسی صنایع',
    units: 3,
    category: 'specialized',
    term: 6,
    prereqs: ['inv_ctrl1', 'proj_ctrl'],
    coreqs: [],
  },
  {
    id: 'sqc',
    title: 'کنترل کیفیت آماری',
    units: 3,
    category: 'specialized',
    term: 6,
    prereqs: ['eng_stat'],
    coreqs: [],
  },
  {
    id: 'or2',
    title: 'تحقیق در عملیات ۲',
    units: 3,
    category: 'specialized',
    term: 6,
    prereqs: ['or1'],
    coreqs: [],
  },
  {
    id: 'eng_design2',
    title: 'مبانی طراحی مهندسی ۲',
    units: 2,
    category: 'specialized',
    term: 6,
    prereqs: ['eng_design1'],
    coreqs: [],
  },
  {
    id: 'spec_eng',
    title: 'زبان تخصصی',
    units: 2,
    category: 'specialized',
    term: 6,
    prereqs: ['gen_eng'],
    coreqs: [],
  },
  {
    id: 'maaref5',
    title: 'معارف اسلامی (۵)',
    units: 2,
    category: 'general',
    term: 6,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۷ (۱۸ واحد: ۹ واحد الزامی + ۹ واحد اختیاری) ---
  {
    id: 'simulation',
    title: 'اصول شبیه‌سازی',
    units: 3,
    category: 'specialized',
    term: 7,
    prereqs: ['eng_stat', 'comp_prog'],
    coreqs: [],
  },
  {
    id: 'mis1',
    title: 'سیستم‌های اطلاعات مدیریت ۱',
    units: 3,
    category: 'specialized',
    term: 7,
    prereqs: ['comp_app_ie'],
    coreqs: [],
  },
  {
    id: 'qc_lab',
    title: 'آزمایشگاه اندازه‌گیری و کنترل کیفیت',
    units: 1,
    category: 'specialized',
    term: 7,
    prereqs: ['sqc', 'prod_proc1'],
    coreqs: [],
  },
  {
    id: 'maaref6',
    title: 'معارف اسلامی (۶)',
    units: 2,
    category: 'general',
    term: 7,
    prereqs: [],
    coreqs: [],
  },

  // --- ترم ۸ (۱۶ واحد: ۸ واحد الزامی + ۸ واحد اختیاری) ---
  {
    id: 'prod_plan',
    title: 'برنامه‌ریزی تولید',
    units: 3,
    category: 'specialized',
    term: 8,
    prereqs: ['or2', 'inv_ctrl1'],
    coreqs: [],
  },
  {
    id: 'plant_design',
    title: 'پروژه طراحی ایجاد صنایع',
    units: 3,
    category: 'specialized',
    term: 8,
    prereqs: ['prod_proc2', 'facility_plan', 'eng_econ'],
    coreqs: [],
  },
  {
    id: 'maaref7',
    title: 'معارف اسلامی (۷)',
    units: 2,
    category: 'general',
    term: 8,
    prereqs: [],
    coreqs: [],
  },

  // --- کارآموزی (سال سوم به بعد - ۲ واحد، محاسبه در سقف تخصصی ۸۴ واحدی) ---
  {
    id: 'internship',
    title: 'کارآموزی (سال سوم به بعد)',
    units: 2,
    category: 'internship',
    term: 'internship',
    prereqs: [],
    coreqs: [],
    note: 'قابل اخذ از سال سوم به بعد',
  },
];

// --- لیست کامل ۱۶ درس اختیاری مصوب ---
export const ELECTIVE_COURSES_1399: OfficialCourse[] = [
  {
    id: 'el_entrepreneur',
    title: 'کارآفرینی',
    units: 2,
    category: 'elective',
    term: 'elective',
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'el_hrm',
    title: 'مدیریت منابع انسانی',
    units: 2,
    category: 'elective',
    term: 'elective',
    prereqs: ['mgmt_org'],
    coreqs: [],
  },
  {
    id: 'el_mat_flow',
    title: 'مدیریت جریان مواد',
    units: 2,
    category: 'elective',
    term: 'elective',
    prereqs: ['facility_plan'],
    coreqs: [],
  },
  {
    id: 'el_tqm',
    title: 'مدیریت کیفیت و بهره‌وری',
    units: 2,
    category: 'elective',
    term: 'elective',
    prereqs: ['mgmt_org', 'sqc'],
    coreqs: [],
  },
  {
    id: 'el_ergonomics',
    title: 'مهندسی فاکتورهای انسانی',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['work_study'],
    coreqs: [],
  },
  {
    id: 'el_maintenance',
    title: 'برنامه‌ریزی نگهداری و تعمیرات',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['eng_stat', 'eng_econ'],
    coreqs: [],
  },
  {
    id: 'el_inv_ctrl2',
    title: 'برنامه‌ریزی و کنترل موجودی ۲',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['inv_ctrl1'],
    coreqs: [],
  },
  {
    id: 'el_safety',
    title: 'تحلیل و طراحی سیستم‌های ایمنی',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['prob'],
    coreqs: [],
  },
  {
    id: 'el_app_stat',
    title: 'تحلیل آماری کاربردی',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['eng_stat'],
    coreqs: [],
  },
  {
    id: 'el_marketing',
    title: 'اصول بازاریابی',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['econ2', 'eng_econ'],
    coreqs: [],
  },
  {
    id: 'el_transport',
    title: 'برنامه‌ریزی حمل و نقل',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['or1', 'eng_stat'],
    coreqs: [],
  },
  {
    id: 'el_mis2',
    title: 'سیستم‌های اطلاعات مدیریت ۲',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: [],
    coreqs: ['mis1'],
  },
  {
    id: 'el_fin_eng',
    title: 'مدیریت و مهندسی مالی',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['eng_econ'],
    coreqs: [],
  },
  {
    id: 'el_strategy',
    title: 'مدیریت و تفکر استراتژیک',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: ['mgmt_org'],
    coreqs: [],
  },
  {
    id: 'el_project',
    title: 'پروژه',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: [],
    coreqs: [],
  },
  {
    id: 'el_other_dept',
    title: 'یک درس اختیاری از دیگر رشته‌ها',
    units: 3,
    category: 'elective',
    term: 'elective',
    prereqs: [],
    coreqs: [],
    note: 'با تأیید گروه و استاد راهنما',
  },
];

export const ALL_OFFICIAL_COURSES_1399: OfficialCourse[] = [
  ...TERM_COURSES_1399,
  ...ELECTIVE_COURSES_1399,
];
