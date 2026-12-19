/**
 * ملعب المليجي لكرة القدم — نظام إدارة الحجوزات والساعات والإيرادات
 * كود الخادم الكامل (ملف واحد للنشر السريع).
 * الإصدار 1.0.0 — المنطقة الزمنية Africa/Cairo
 *
 * التشغيل أول مرة: افتح محرر Apps Script وشغّل setupSystem('كلمة المرور') مرة واحدة.
 * الأقسام: Config / Db / Auth / Settings / Bookings / Finance / Reports / Code / Tests
 */


/* ==================================================================
   Config.gs — الثوابت وهيكل قاعدة البيانات
   ================================================================== */
/**
 * ملعب المليجي لكرة القدم — نظام إدارة الحجوزات والساعات والإيرادات
 * Config.gs — الثوابت، هيكل قاعدة البيانات (Google Sheets)، والقيم الافتراضية.
 *
 * تنبيه مهم: كل الأسعار وساعات العمل هنا قيم تجريبية للاختبار فقط.
 * صاحب الملعب يضبط القيم النهائية من صفحة «الإعدادات» داخل التطبيق.
 */

var APP_NAME = 'ملعب المليجي لكرة القدم';
var APP_SUB = 'نظام إدارة الحجوزات والساعات والإيرادات';
var APP_VERSION = '1.0.0';
var TIMEZONE = 'Africa/Cairo';

/**
 * معرّف جدول قاعدة البيانات على حساب الملعب.
 * يُستخدم لو المشروع مش مربوط بالجدول (سكربت مستقل)، وإلا النظام يستخدم الجدول المفتوح.
 */
var DEFAULT_SPREADSHEET_ID = '1y9_1UZt10V2xYsJUSnzldxJGQdMtCJlVlyntvs2Rf_U';

/** رابط التطبيق المستضاف على GitHub Pages (اتغيّر لو الريبو اتغيّر) */
var PAGES_URL = 'https://abou-khadyga.github.io/malegy-stadium/';

/** حالة الحجز */
var ST = {
  TENTATIVE: 'مبدئي',
  CONFIRMED: 'مؤكد',
  COMPLETED: 'مكتمل',
  CANCELLED: 'ملغي',
  NOSHOW: 'لم يحضر',
  APOLOGY: 'اعتذار'
};

/** الحالات التي تشغل الفترة الزمنية وتمنع حجزًا متعارضًا */
var ACTIVE_STATUSES = [ST.TENTATIVE, ST.CONFIRMED, ST.COMPLETED, ST.NOSHOW];

/** الحالات التي تُحتسب إيرادًا مؤكدًا */
var REVENUE_STATUSES = [ST.CONFIRMED, ST.COMPLETED];

/** نوع العملية المالية */
var PK = {
  DEPOSIT: 'عربون',
  COLLECT: 'تحصيل',
  REFUND: 'استرداد'
};

/** حالة الدفع المشتقة (لا تُخزَّن كحالة حجز مستقلة) */
var PAY_STATE = {
  UNPAID: 'غير مدفوع',
  PARTIAL: 'مدفوع جزئيًا',
  PAID: 'مدفوع بالكامل'
};

var ROLES = { OWNER: 'owner', MANAGER: 'manager' };

/**
 * هيكل قاعدة البيانات: لكل ورقة اسم عربي ظاهر + أعمدة (مفتاح داخلي، عنوان عربي).
 * الترتيب هنا هو ترتيب الأعمدة في الشيت.
 */
var SCHEMA = {
  settings: {
    sheet: 'الإعدادات',
    cols: [['key', 'المفتاح'], ['value', 'القيمة'], ['desc', 'الوصف']]
  },
  hours: {
    sheet: 'ساعات_العمل',
    cols: [['day', 'يوم الأسبوع'], ['open', 'مفتوح'], ['from', 'من'], ['to', 'إلى'], ['note', 'ملاحظات']]
  },
  pricing: {
    sheet: 'الأسعار',
    cols: [['id', 'معرّف القاعدة'], ['name', 'الاسم'], ['scope', 'النطاق'], ['day', 'يوم الأسبوع'],
           ['date', 'التاريخ'], ['from', 'من'], ['to', 'إلى'], ['rate', 'سعر الساعة'],
           ['priority', 'الأولوية'], ['active', 'مفعّل']]
  },
  bookings: {
    sheet: 'الحجوزات',
    cols: [['id', 'معرّف الحجز'], ['no', 'رقم الحجز'], ['customerId', 'معرّف العميل'],
           ['customerName', 'اسم العميل'], ['phone', 'الهاتف'], ['team', 'اسم الفريق'],
           ['date', 'التاريخ'], ['from', 'من'], ['to', 'إلى'], ['duration', 'المدة (دقيقة)'],
           ['rate', 'سعر الساعة'], ['subtotal', 'الإجمالي قبل الخصم'], ['discount', 'الخصم'],
           ['total', 'الإجمالي'], ['deposit', 'العربون'], ['paid', 'المحصّل'], ['remaining', 'المتبقي'],
           ['payMethod', 'طريقة الدفع'], ['status', 'حالة الحجز'], ['payState', 'حالة الدفع'],
           ['notes', 'ملاحظات'], ['cancelReason', 'سبب الإلغاء'], ['createdAt', 'أُنشئ في'],
           ['createdBy', 'أُنشئ بواسطة'], ['updatedAt', 'آخر تعديل'], ['requestId', 'معرّف الطلب'],
           ['seriesId', 'معرّف السلسلة'], ['seriesWeek', 'أسبوع رقم'], ['seriesCount', 'عدد أسابيع السلسلة'],
           ['apologyAt', 'وقت الاعتذار'], ['apologyBy', 'اعتذر بواسطة'], ['apologyNote', 'ملاحظة الاعتذار']]
  },
  series: {
    sheet: 'السلاسل',
    cols: [['id', 'معرّف السلسلة'], ['customerId', 'معرّف العميل'], ['customerName', 'اسم العميل'],
           ['phone', 'الهاتف'], ['team', 'اسم الفريق'], ['weekday', 'يوم الأسبوع'],
           ['from', 'من'], ['to', 'إلى'], ['startDate', 'أول موعد'], ['endDate', 'آخر موعد'],
           ['openEnded', 'مستمرة'], ['weeks', 'عدد الأسابيع المطلوبة'],
           ['createdCount', 'عدد الحجوزات المنشأة'], ['windowEnd', 'آخر موعد مُولَّد'],
           ['lastExtended', 'آخر تجديد'], ['stoppedFrom', 'موقوفة من'], ['skippedDates', 'أسابيع متخطاة'],
           ['total', 'إجمالي قيمة السلسلة'], ['paid', 'إجمالي المحصّل'],
           ['status', 'حالة السلسلة'], ['notes', 'ملاحظات'], ['createdAt', 'أُنشئ في'],
           ['createdBy', 'أُنشئ بواسطة'], ['requestId', 'معرّف الطلب']]
  },
  customers: {
    sheet: 'العملاء',
    cols: [['id', 'معرّف العميل'], ['name', 'الاسم'], ['phone', 'الهاتف'], ['team', 'اسم الفريق'],
           ['notes', 'ملاحظات'], ['bookingsCount', 'عدد الحجوزات'], ['paidTotal', 'إجمالي المدفوع'],
           ['dueTotal', 'المتبقي'], ['firstDate', 'أول حجز'], ['lastDate', 'آخر حجز'],
           ['createdAt', 'أُنشئ في']]
  },
  payments: {
    sheet: 'المدفوعات',
    cols: [['id', 'معرّف الدفعة'], ['bookingId', 'معرّف الحجز'], ['kind', 'نوع الدفعة'],
           ['amount', 'المبلغ'], ['method', 'طريقة الدفع'], ['paidAt', 'التاريخ والوقت'],
           ['note', 'ملاحظات'], ['by', 'بواسطة'], ['requestId', 'معرّف الطلب']]
  },
  expenses: {
    sheet: 'المصروفات',
    cols: [['id', 'معرّف المصروف'], ['date', 'التاريخ'], ['type', 'نوع المصروف'],
           ['amount', 'المبلغ'], ['desc', 'الوصف'], ['method', 'طريقة الدفع'],
           ['notes', 'ملاحظات'], ['createdAt', 'أُنشئ في'], ['by', 'بواسطة'],
           ['requestId', 'معرّف الطلب']]
  },
  closures: {
    sheet: 'الإغلاقات',
    cols: [['id', 'معرّف الإغلاق'], ['date', 'التاريخ'], ['from', 'من'], ['to', 'إلى'],
           ['allDay', 'إغلاق يوم كامل'], ['reason', 'السبب'], ['createdAt', 'أُنشئ في'], ['by', 'بواسطة']]
  },
  log: {
    sheet: 'سجل_العمليات',
    cols: [['id', 'معرّف السجل'], ['at', 'الوقت'], ['user', 'المستخدم'], ['action', 'العملية'],
           ['entity', 'الكيان'], ['entityId', 'معرّف الكيان'], ['details', 'التفاصيل']]
  },
  summary: {
    sheet: 'ملخص_التقارير',
    cols: [['date', 'التاريخ'], ['bookings', 'عدد الحجوزات'], ['hoursBooked', 'ساعات محجوزة'],
           ['hoursAvailable', 'ساعات متاحة'], ['gross', 'قيمة الحجوزات'], ['collected', 'المحصّل'],
           ['due', 'المتبقي'], ['cancelled', 'ملغي'], ['expenses', 'المصروفات'],
           ['net', 'صافي النقد'], ['updatedAt', 'آخر تحديث']]
  },
  users: {
    sheet: 'المستخدمون',
    cols: [['id', 'معرّف المستخدم'], ['username', 'اسم المستخدم'], ['name', 'الاسم الظاهر'],
           ['role', 'الدور'], ['hash', 'بصمة كلمة المرور'], ['salt', 'الملح'], ['active', 'نشط'],
           ['fails', 'محاولات فاشلة'], ['lockedUntil', 'مقفل حتى'], ['createdAt', 'أُنشئ في'],
           ['lastLogin', 'آخر دخول']]
    },
  sessions: {
    sheet: 'الجلسات',
    cols: [['token', 'الرمز'], ['userId', 'معرّف المستخدم'], ['createdAt', 'أُنشئ في'],
           ['expiresAt', 'ينتهي في'], ['lastSeen', 'آخر نشاط']]
  },
  tests: {
    sheet: 'نتائج_الاختبارات',
    cols: [['n', '#'], ['scenario', 'السيناريو'], ['result', 'النتيجة'],
           ['details', 'التفاصيل'], ['at', 'الوقت']]
  }
};

/** أيام الأسبوع بالعربية (0 = الأحد) */
var DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * الإعدادات الافتراضية. كلها قيم تجريبية واضحة (test_*) إلى أن يضبطها صاحب الملعب.
 * configured = false يعني أن التطبيق ما زال على القيم التجريبية ويجب تنبيه المستخدم.
 */
var DEFAULT_SETTINGS = [
  ['stadium_name', APP_NAME, 'اسم الملعب الظاهر في التطبيق'],
  ['phone', '', 'رقم التواصل'],
  ['address', '', 'عنوان الملعب'],
  ['currency', 'جنيه', 'العملة'],
  ['default_slot_minutes', '60', 'مدة الحجز الافتراضية بالدقائق'],
  ['slot_step_minutes', '60', 'خطوة عرض المواعيد بالدقائق'],
  ['default_rate', '200', 'سعر الساعة الأساسي (قيمة تجريبية)'],
  ['default_deposit', '0', 'قيمة العربون الافتراضي'],
  ['min_duration_minutes', '60', 'أقل مدة حجز بالدقائق'],
  ['max_duration_minutes', '240', 'أقصى مدة حجز بالدقائق'],
  ['allow_overnight', 'false', 'السماح بحجز يعبر منتصف الليل'],
  ['allow_outside_hours', 'false', 'السماح بالحجز خارج ساعات العمل'],
  ['cancellation_policy', 'الإلغاء قبل 24 ساعة من موعد الحجز يُرد العربون كاملًا، وبعدها يُحتسب العربون.', 'سياسة إلغاء الحجز'],
  ['payment_methods', 'نقدًا,تحويل إلكتروني,فودافون كاش,أخرى', 'طرق الدفع المتاحة (مفصولة بفاصلة)'],
  ['expense_types', 'كهرباء,مياه,صيانة,عمالة,أدوات,أخرى', 'أنواع المصروفات (مفصولة بفاصلة)'],
  ['session_hours', '12', 'مدة صلاحية الجلسة بالساعات'],
  ['configured', 'false', 'هل ضبط صاحب الملعب الأسعار وساعات العمل النهائية؟']
];

/**
 * ساعات عمل تجريبية: كل الأيام مفتوحة 15:00–23:00.
 * يجب أن يغيّرها صاحب الملعب من صفحة الإعدادات.
 */
var DEFAULT_HOURS = [
  [0, 'TRUE', '15:00', '23:00', 'قيمة تجريبية'],
  [1, 'TRUE', '15:00', '23:00', 'قيمة تجريبية'],
  [2, 'TRUE', '15:00', '23:00', 'قيمة تجريبية'],
  [3, 'TRUE', '15:00', '23:00', 'قيمة تجريبية'],
  [4, 'TRUE', '15:00', '23:00', 'قيمة تجريبية'],
  [5, 'TRUE', '15:00', '23:00', 'قيمة تجريبية'],
  [6, 'TRUE', '15:00', '23:00', 'قيمة تجريبية']
];

/** حالة السلسلة */
var SERIES_STATUS = { ACTIVE: 'نشطة', PARTIAL: 'منشأة جزئيًا', CANCELLED: 'ملغاة', STOPPED: 'موقوفة' };

/**
 * نوافذ توليد الحجوزات للسلاسل:
 * - السلسلة المستمرة ما تتولّدش لمئة سنة؛ بنولّد نافذة قدام (١٢ أسبوع) ونجددها تلقائيًا.
 * - أقصى أفق مسموح سنة واحدة قدام، وأي حجز أبعد من كده بيتحقق بقاعدة السلسلة نفسها.
 */
var SERIES_WINDOW_WEEKS = 12;
var SERIES_MAX_WEEKS = 52;
var SERIES_MAX_HORIZON_DAYS = 365;

/** نطاقات قاعدة الأسعار */
var PRICE_SCOPE = { ALL: 'الكل', WEEKDAY: 'يوم أسبوع', DATE: 'تاريخ محدد' };



/* ==================================================================
   Db.gs — طبقة الوصول للشيت + الوقت والتاريخ
   ================================================================== */
/**
 * Db.gs — طبقة الوصول إلى Google Sheets + أدوات التاريخ والوقت + سجل العمليات.
 * كل التعامل مع الشيت يمر من هنا، لتسهيل الاختبار محليًا بمحاكاة بسيطة.
 */

/** يسمح للاختبارات بتوجيه كل القراءة/الكتابة إلى شيت اختبار منفصل */
var DB_SS_OVERRIDE = null;

function ss_() {
  if (DB_SS_OVERRIDE) return DB_SS_OVERRIDE;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  // مشروع مستقل (مش مربوط بجدول): نفتح الجدول بالمعرّف
  var id = '';
  try { id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || ''; } catch (e) {}
  if (!id) id = DEFAULT_SPREADSHEET_ID;
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (e2) { return null; }
}

/** تُشغَّل مرة من المحرر لو المشروع مش مربوط بجدول */
function setSpreadsheetId(id) {
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', String(id || DEFAULT_SPREADSHEET_ID));
  return 'تم ضبط معرّف الجدول';
}

function sheetDef_(key) {
  var def = SCHEMA[key];
  if (!def) throw appError_('UNKNOWN_SHEET', 'ورقة غير معروفة: ' + key);
  return def;
}

function headersOf_(key) {
  return sheetDef_(key).cols.map(function (c) { return c[1]; });
}

function keysOf_(key) {
  return sheetDef_(key).cols.map(function (c) { return c[0]; });
}

/** يجيب ورقة الشيت، وينشئها بترويسة جاهزة لو مش موجودة */
function sheet_(key) {
  var def = sheetDef_(key);
  var ss = ss_();
  var sh = ss.getSheetByName(def.sheet);
  if (!sh) {
    sh = ss.insertSheet(def.sheet);
    initSheet_(key, sh);
  }
  ensureTextCols_(key, sh);
  return sh;
}

/**
 * الأعمدة اللي لازم تفضل نص في الشيت (زي الهاتف) — بيتظبط تنسيقها '@'
 * عشان الأرقام اللي بتبدأ بصفر (01000000000) ما تتحولش لرقم ويضيع الصفر.
 */
/** يرجّع صفر الموبايل اللي ضاع لو الرقم اتخزن كرقم في الشيت (10 أرقام تبدأ بـ1) */
function fixPhone_(v) {
  var s = String(v);
  if (/^1\d{9}$/.test(s)) return '0' + s;
  return s;
}

var TEXT_COLS = { phone: true, whatsapp: true };
var TEXT_DONE = {};
function ensureTextCols_(key, sh) {
  if (TEXT_DONE[key]) return;
  TEXT_DONE[key] = true;
  try {
    var cols = sheetDef_(key).cols;
    var rows = Math.max(sh.getMaxRows(), 2);
    for (var i = 0; i < cols.length; i++) {
      if (!TEXT_COLS[cols[i][0]]) continue;
      sh.getRange(2, i + 1, rows - 1, 1).setNumberFormat('@');
    }
  } catch (e) {}
}

function initSheet_(key, sh) {
  var heads = headersOf_(key);
  sh.clear();
  sh.getRange(1, 1, 1, heads.length).setValues([heads]);
  sh.getRange(1, 1, 1, heads.length).setFontWeight('bold').setBackground('#14532d').setFontColor('#ffffff');
  try { sh.setFrozenRows(1); } catch (e) {}
  try { sh.getRange(1, 1, sh.getMaxRows(), heads.length).setNumberFormat('@'); } catch (e) {}
  invalidate_(key);
}

/**
 * كاش داخل التنفيذ الواحد: قراءة الشيت مرة واحدة لكل ورقة.
 * التنفيذ في Apps Script قصير العمر (طلب واحد)، والكاش يتلغى مع أي كتابة.
 */
var ROWS_CACHE = {};

function invalidate_(key) { delete ROWS_CACHE[key]; }

function invalidateAll_() { ROWS_CACHE = {}; }

/** كل صفوف ورقة ككائنات بمفاتيح إنجليزية + رقم الصف الحقيقي في _row */
function readRows_(key) {
  if (ROWS_CACHE[key]) return ROWS_CACHE[key];
  var sh = sheet_(key);
  var keys = keysOf_(key);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var vals = sh.getRange(2, 1, last - 1, keys.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var row = vals[i];
    var empty = true;
    var o = { _row: i + 2 };
    for (var c = 0; c < keys.length; c++) {
      var v = row[c];
      if (v !== '' && v !== null && v !== undefined) empty = false;
      if (keys[c] === 'phone' && v !== '' && v !== null && v !== undefined) v = fixPhone_(v);
      o[keys[c]] = v;
    }
    if (!empty) out.push(o);
  }
  ROWS_CACHE[key] = out;
  return out;
}

function findRow_(key, field, value) {
  var rows = readRows_(key);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][field]) === String(value)) return rows[i];
  }
  return null;
}

function findRows_(key, field, value) {
  return readRows_(key).filter(function (r) { return String(r[field]) === String(value); });
}

function rowToArray_(key, obj) {
  return keysOf_(key).map(function (k) {
    var v = obj[k];
    return (v === undefined || v === null) ? '' : v;
  });
}

/** إضافة صف جديد وإرجاع رقم الصف */
function appendRow_(key, obj) {
  var sh = sheet_(key);
  sh.appendRow(rowToArray_(key, obj));
  var row = sh.getLastRow();
  forceTextCols_(key, sh, row, obj);
  invalidate_(key);
  return row;
}

/** يضمن إن أعمدة زي الهاتف تتخزن نص بصفرها اللي في الأول */
function forceTextCols_(key, sh, row, obj) {
  try {
    var cols = sheetDef_(key).cols;
    for (var i = 0; i < cols.length; i++) {
      if (!TEXT_COLS[cols[i][0]]) continue;
      var v = obj ? obj[cols[i][0]] : '';
      if (v === undefined || v === null || v === '') continue;
      var cell = sh.getRange(row, i + 1);
      cell.setNumberFormat('@');
      cell.setValue(String(v));
    }
  } catch (e) {}
}

/** تعديل صف موجود: يدمج القيم الجديدة مع القديمة */
function updateRow_(key, rowIndex, patch) {
  var sh = sheet_(key);
  var keys = keysOf_(key);
  var current = sh.getRange(rowIndex, 1, 1, keys.length).getValues()[0];
  var merged = {};
  for (var i = 0; i < keys.length; i++) merged[keys[i]] = current[i];
  for (var k in patch) if (patch.hasOwnProperty(k)) merged[k] = patch[k];
  sh.getRange(rowIndex, 1, 1, keys.length).setValues([rowToArray_(key, merged)]);
  forceTextCols_(key, sh, rowIndex, merged);
  invalidate_(key);
  return merged;
}

function deleteRow_(key, rowIndex) {
  var sh = sheet_(key);
  sh.deleteRow(rowIndex);
  invalidate_(key);
}

/* ============================ أدوات الوقت والتاريخ ============================ */

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

/** التاريخ الحالي في توقيت القاهرة كـ yyyy-MM-dd */
function today_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

/** الوقت الحالي كـ yyyy-MM-dd HH:mm:ss */
function nowStamp_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

/** يتحقق أن النص تاريخ صحيح بصيغة yyyy-MM-dd */
function isDateStr_(s) {
  if (!s || typeof s !== 'string') return false;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  var y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  var dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** رقم يوم الأسبوع (0 = الأحد) لتاريخ yyyy-MM-dd */
function weekdayOf_(dateStr) {
  var p = dateStr.split('-');
  return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay();
}

/** رقم اليوم المطلق (للمقارنة والفرق بين التواريخ) */
function dayNumber_(dateStr) {
  var p = dateStr.split('-');
  return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
}

function addDays_(dateStr, n) {
  var p = dateStr.split('-');
  var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  d.setUTCDate(d.getUTCDate() + n);
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

/** يحول وقت HH:mm إلى دقائق من منتصف الليل؛ يقبل 24:00 = 1440 */
function toMin_(s) {
  if (s === null || s === undefined) return NaN;
  var t = String(s).trim();
  var m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return NaN;
  var h = +m[1], mi = +m[2];
  if (mi > 59 || h > 24) return NaN;
  if (h === 24 && mi !== 0) return NaN;
  return h * 60 + mi;
}

function isTimeStr_(s) {
  var m = toMin_(s);
  return !isNaN(m) && m >= 0 && m <= 1440;
}

function fromMin_(m) {
  m = ((m % 1440) + 1440) % 1440;
  return pad2_(Math.floor(m / 60)) + ':' + pad2_(m % 60);
}

/** يحول نص وقت من الشيت (قد يكون Date من تنسيق جوجل) إلى دقائق */
function cellToMin_(v) {
  if (v === null || v === undefined || v === '') return NaN;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return v.getHours() * 60 + v.getMinutes();
  }
  return toMin_(v);
}

/** يحول خلية تاريخ من الشيت إلى نص yyyy-MM-dd */
function cellToDate_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd');
  }
  return String(v).trim();
}

function round2_(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function num_(v, dflt) {
  var n = Number(v);
  return isNaN(n) ? (dflt === undefined ? 0 : dflt) : n;
}

function truthy_(v) {
  if (v === true) return true;
  var s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'نعم' || s === 'yes';
}

/* ============================ أخطاء التطبيق ============================ */

function appError_(code, message) {
  var e = new Error(message || code);
  e.appCode = code;
  return e;
}

/* ============================ أرقام تسلسلية ============================ */

function nextSeq_(prefix) {
  var props = PropertiesService.getScriptProperties();
  var key = 'seq_' + prefix;
  var cur = Number(props.getProperty(key) || 0);
  var next = cur + 1;
  props.setProperty(key, String(next));
  return next;
}

/** يزامن العداد مع أكبر رقم موجود فعلًا في الشيت (حماية من التكرار) */
function syncSeq_(prefix, maxNumber) {
  var props = PropertiesService.getScriptProperties();
  var key = 'seq_' + prefix;
  var cur = Number(props.getProperty(key) || 0);
  if (maxNumber > cur) props.setProperty(key, String(maxNumber));
}

function id_(prefix, width) {
  var n = nextSeq_(prefix);
  var s = String(n);
  while (s.length < (width || 4)) s = '0' + s;
  return prefix + '-' + s;
}

/* ============================ سجل العمليات ============================ */

function logAction_(user, action, entity, entityId, details) {
  try {
    appendRow_('log', {
      id: id_('LOG', 5),
      at: nowStamp_(),
      user: user || 'نظام',
      action: action,
      entity: entity || '',
      entityId: entityId || '',
      details: details ? (typeof details === 'string' ? details : JSON.stringify(details)) : ''
    });
  } catch (e) {
    // السجل لا يجب أن يوقف العملية الأساسية
  }
}

/* ============================ قفل ============================ */

/**
 * ينفّذ دالة داخل قفل نصي (LockService) لمنع تعارض الحجوزات عند عمليتين متزامنتين.
 * القفل على مستوى السكربت كله، ومدة انتظار قصيرة حتى لا يعلّق المستخدم.
 */
function withLock_(fn, waitMs) {
  var lock = LockService.getScriptLock();
  var got = false;
  try {
    got = lock.tryLock(waitMs || 20000);
  } catch (e) {
    got = false;
  }
  if (!got) {
    throw appError_('BUSY', 'النظام مشغول بتسجيل عملية أخرى. جرّب تاني بعد لحظة.');
  }
  try {
    return fn();
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}



/* ==================================================================
   Auth.gs — المصادقة والصلاحيات
   ================================================================== */
/**
 * Auth.gs — المصادقة والصلاحيات على الخادم.
 *
 * - كلمات المرور لا تُخزَّن أبدًا كنص؛ تُخزَّن بصمة SHA-256 مكرّرة مع ملح عشوائي لكل مستخدم.
 * - كل استدعاء للخادم يتحقق من الرمز (session token) ومن الدور قبل تنفيذ أي عملية.
 * - إخفاء زر في الواجهة ليس حماية؛ الحماية هنا.
 */

var HASH_ROUNDS = 250;

function bytesToHex_(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] + 256) % 256;
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function hashPassword_(password, salt) {
  var data = salt + '|' + password;
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data, Utilities.Charset.UTF_8);
  for (var i = 0; i < HASH_ROUNDS; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytesToHex_(bytes) + '|' + salt, Utilities.Charset.UTF_8);
  }
  return bytesToHex_(bytes);
}

function newSalt_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 24);
}

function newToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

/** إنشاء مستخدم. لو موجود بنفس الاسم يتم تحديث كلمة المرور. */
function createUser_(username, password, displayName, role) {
  username = String(username || '').trim().toLowerCase();
  if (!username) throw appError_('VALIDATION', 'اسم المستخدم مطلوب');
  if (!password || String(password).length < 6) throw appError_('VALIDATION', 'كلمة المرور لازم 6 حروف أو أرقام على الأقل');
  role = (role === ROLES.OWNER) ? ROLES.OWNER : ROLES.MANAGER;
  var existing = readRows_('users').filter(function (u) { return String(u.username).toLowerCase() === username; })[0];
  var salt = newSalt_();
  var hash = hashPassword_(password, salt);
  if (existing) {
    updateRow_('users', existing._row, { hash: hash, salt: salt, role: role, active: 'TRUE', name: displayName || existing.name });
    return existing.id;
  }
  var uid = id_('USR', 3);
  appendRow_('users', {
    id: uid, username: username, name: displayName || username, role: role,
    hash: hash, salt: salt, active: 'TRUE', fails: 0, lockedUntil: '', createdAt: nowStamp_(), lastLogin: ''
  });
  return uid;
}

function getSettingRaw_(key) {
  var row = readRows_('settings').filter(function (r) { return String(r.key) === String(key); })[0];
  return row ? String(row.value) : '';
}

function userById_(uid) {
  return readRows_('users').filter(function (u) { return String(u.id) === String(uid); })[0] || null;
}

function userByUsername_(username) {
  var u = String(username || '').trim().toLowerCase();
  return readRows_('users').filter(function (r) { return String(r.username).toLowerCase() === u; })[0] || null;
}

function countOwners_() {
  return readRows_('users').filter(function (u) {
    return u.role === ROLES.OWNER && truthy_(u.active);
  }).length;
}

/** تسجيل الدخول — يرجع رمز جلسة + بيانات المستخدم */
function api_login(payload) {
  var username = String(payload.username || '').trim();
  var password = String(payload.password || '');
  if (!username || !password) throw appError_('VALIDATION', 'أدخل اسم المستخدم وكلمة المرور');

  var user = userByUsername_(username);
  var generic = appError_('AUTH', 'اسم المستخدم أو كلمة المرور غير صحيحة');

  if (!user) {
    logAction_('زائر', 'محاولة دخول فاشلة', 'user', username, 'مستخدم غير موجود');
    throw generic;
  }
  if (!truthy_(user.active)) throw appError_('AUTH', 'هذا الحساب موقوف. راجع صاحب الملعب.');

  // قفل مؤقت بعد 5 محاولات فاشلة
  var lockedUntil = String(user.lockedUntil || '');
  if (lockedUntil && lockedUntil > nowStamp_()) {
    throw appError_('LOCKED', 'تم إيقاف المحاولات مؤقتًا بعد عدة محاولات خاطئة. جرّب بعد ' + lockedUntil.slice(11, 16));
  }

  var hash = hashPassword_(password, String(user.salt || ''));
  if (hash !== String(user.hash)) {
    var fails = num_(user.fails) + 1;
    var patch = { fails: fails };
    if (fails >= 5) {
      patch.lockedUntil = Utilities.formatDate(new Date(Date.now() + 15 * 60000), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
      patch.fails = 0;
    }
    updateRow_('users', user._row, patch);
    logAction_(username, 'محاولة دخول فاشلة', 'user', user.id, 'محاولة رقم ' + fails);
    throw generic;
  }

  var hours = num_(getSettingRaw_('session_hours'), 12);
  var token = newToken_();
  var expires = Utilities.formatDate(new Date(Date.now() + hours * 3600000), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  appendRow_('sessions', { token: token, userId: user.id, createdAt: nowStamp_(), expiresAt: expires, lastSeen: nowStamp_() });
  updateRow_('users', user._row, { fails: 0, lockedUntil: '', lastLogin: nowStamp_() });
  cleanSessions_();
  logAction_(user.username, 'تسجيل دخول', 'user', user.id, '');

  return {
    token: token,
    user: { id: user.id, username: user.username, name: user.name, role: user.role },
    expiresAt: expires
  };
}

function cleanSessions_() {
  var now = nowStamp_();
  var rows = readRows_('sessions');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].expiresAt) < now) {
      try { deleteRow_('sessions', rows[i]._row); } catch (e) {}
    }
  }
}

/** يتحقق من الرمز ويرجع المستخدم؛ يرمي خطأ لو غير صالح */
function requireAuth_(token, allowedRoles) {
  if (!token) throw appError_('UNAUTHENTICATED', 'الجلسة منتهية. سجّل الدخول من جديد.');
  var rows = readRows_('sessions').filter(function (s) { return String(s.token) === String(token); });
  var s = rows[0];
  if (!s) throw appError_('UNAUTHENTICATED', 'الجلسة منتهية. سجّل الدخول من جديد.');
  if (String(s.expiresAt) < nowStamp_()) {
    try { deleteRow_('sessions', s._row); } catch (e) {}
    throw appError_('UNAUTHENTICATED', 'انتهت مدة الجلسة. سجّل الدخول من جديد.');
  }
  var user = userById_(s.userId);
  if (!user || !truthy_(user.active)) throw appError_('UNAUTHENTICATED', 'الحساب غير متاح.');
  if (allowedRoles && allowedRoles.length && allowedRoles.indexOf(user.role) === -1) {
    throw appError_('FORBIDDEN', 'مالك الملعب فقط يقدر ينفذ العملية دي.');
  }
  // تحديث آخر نشاط بدون إطالة تلقائية للصلاحية
  try { updateRow_('sessions', s._row, { lastSeen: nowStamp_() }); } catch (e) {}
  return { id: user.id, username: user.username, name: user.name, role: user.role };
}

function api_logout(payload, user, token) {
  var rows = readRows_('sessions').filter(function (s) { return String(s.token) === String(token); });
  if (rows[0]) {
    try { deleteRow_('sessions', rows[0]._row); } catch (e) {}
  }
  logAction_(user ? user.username : '', 'تسجيل خروج', 'user', user ? user.id : '', '');
  return { ok: true };
}

function api_me(payload, user) {
  return { user: user };
}

function api_changePassword(payload, user) {
  var oldPw = String(payload.oldPassword || '');
  var newPw = String(payload.newPassword || '');
  if (newPw.length < 6) throw appError_('VALIDATION', 'كلمة المرور الجديدة لازم 6 حروف أو أرقام على الأقل');
  var u = userById_(user.id);
  if (hashPassword_(oldPw, String(u.salt || '')) !== String(u.hash)) {
    throw appError_('AUTH', 'كلمة المرور الحالية غير صحيحة');
  }
  var salt = newSalt_();
  updateRow_('users', u._row, { hash: hashPassword_(newPw, salt), salt: salt, fails: 0, lockedUntil: '' });
  logAction_(user.username, 'تغيير كلمة المرور', 'user', user.id, '');
  return { ok: true };
}

/* ==================== إدارة المستخدمين (مالك الملعب فقط) ==================== */

function api_listUsers(payload, user) {
  var rows = readRows_('users').map(function (u) {
    return {
      id: u.id, username: u.username, name: u.name, role: u.role,
      roleLabel: u.role === ROLES.OWNER ? 'مالك الملعب' : 'مسؤول حجوزات',
      active: truthy_(u.active), lastLogin: u.lastLogin || '', createdAt: u.createdAt || ''
    };
  });
  return { users: rows };
}

function api_saveUser(payload, user) {
  var username = String(payload.username || '').trim();
  var role = payload.role === ROLES.OWNER ? ROLES.OWNER : ROLES.MANAGER;
  var name = String(payload.name || '').trim();
  if (!username) throw appError_('VALIDATION', 'اسم المستخدم مطلوب');
  var existing = userByUsername_(username);
  if (!payload.password && !existing) throw appError_('VALIDATION', 'كلمة المرور مطلوبة للمستخدم الجديد');

  // لا نسمح بإلغاء آخر مالك للملعب
  if (existing && existing.role === ROLES.OWNER && role !== ROLES.OWNER && countOwners_() <= 1) {
    throw appError_('VALIDATION', 'لازم يفضل مالك واحد على الأقل للملعب');
  }

  var uid = createUser_(username, payload.password || newSalt_() + 'Aa1', name, role);
  logAction_(user.username, existing ? 'تعديل مستخدم' : 'إضافة مستخدم', 'user', uid, username + ' / ' + role);
  return { id: uid };
}

function api_setUserActive(payload, user) {
  var target = userById_(payload.id);
  if (!target) throw appError_('NOT_FOUND', 'المستخدم غير موجود');
  var active = truthy_(payload.active);
  if (!active && target.role === ROLES.OWNER && countOwners_() <= 1) {
    throw appError_('VALIDATION', 'لازم يفضل مالك واحد على الأقل للملعب');
  }
  if (!active && String(target.id) === String(user.id)) {
    throw appError_('VALIDATION', 'مش ممكن توقف حسابك أنت');
  }
  updateRow_('users', target._row, { active: active ? 'TRUE' : 'FALSE' });
  // إيقاف الحساب يلغي جلساته
  if (!active) {
    var sessions = readRows_('sessions').filter(function (s) { return String(s.userId) === String(target.id); });
    for (var i = 0; i < sessions.length; i++) {
      try { deleteRow_('sessions', sessions[i]._row); } catch (e) {}
    }
  }
  logAction_(user.username, active ? 'تنشيط مستخدم' : 'إيقاف مستخدم', 'user', target.id, target.username);
  return { ok: true };
}


/**
 * تهيئة أول مرة عن بُعد (تُنادى مرة واحدة فقط من غير تسجيل دخول).
 * بعد ما يبقى فيه مستخدم واحد، الإجراء ده بيتقفل تمامًا.
 */
function api_setup(payload) {
  if (readRows_('users').length > 0) {
    throw appError_('FORBIDDEN', 'النظام متجهّز بالفعل');
  }
  var pw = String(payload.password || '');
  if (pw.length < 6) throw appError_('VALIDATION', 'كلمة المرور لازم 6 حروف أو أرقام على الأقل');
  var res = setupSystem(pw);
  logAction_('system', 'تهيئة النظام', 'setup', '', 'أول تشغيل');
  return { ok: true, owner: 'owner', message: 'تم تجهيز قاعدة البيانات' };
}



/* ==================================================================
   Settings.gs — الإعدادات وساعات العمل والأسعار والإغلاقات
   ================================================================== */
/**
 * Settings.gs — الإعدادات، ساعات العمل، قواعد الأسعار، الإغلاقات، وتهيئة النظام.
 */

function settingsMap_() {
  var map = {};
  var rows = readRows_('settings');
  for (var i = 0; i < rows.length; i++) map[String(rows[i].key)] = String(rows[i].value);
  return map;
}

function settingNum_(map, key, dflt) {
  var v = map[key];
  var n = Number(v);
  return (v === '' || v === undefined || isNaN(n)) ? dflt : n;
}

function settingBool_(map, key, dflt) {
  if (map[key] === undefined || map[key] === '') return dflt;
  return truthy_(map[key]);
}

/**
 * إنشاء كل أوراق العمل + القيم الافتراضية + أول مستخدم (مالك الملعب).
 * تُشغَّل مرة واحدة من محرر Apps Script: setupSystem('كلمة المرور')
 */
function setupSystem(ownerPassword) {
  var ss = ss_();
  var created = [];
  for (var key in SCHEMA) {
    if (!SCHEMA.hasOwnProperty(key)) continue;
    var name = SCHEMA[key].sheet;
    var sh = ss.getSheetByName(name);
    if (!sh) { sh = ss.insertSheet(name); created.push(name); }
    if (sh.getLastRow() < 1 || sh.getRange(1, 1).getValue() === '') initSheet_(key, sh);
  }
  // إزالة ورقة افتراضية فارغة باسم Sheet1
  var blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) {
    try { ss.deleteSheet(blank); } catch (e) {}
  }

  // الإعدادات الافتراضية
  if (readRows_('settings').length === 0) {
    for (var i = 0; i < DEFAULT_SETTINGS.length; i++) {
      appendRow_('settings', { key: DEFAULT_SETTINGS[i][0], value: DEFAULT_SETTINGS[i][1], desc: DEFAULT_SETTINGS[i][2] });
    }
  }
  // ساعات العمل الافتراضية (تجريبية)
  if (readRows_('hours').length === 0) {
    for (var h = 0; h < DEFAULT_HOURS.length; h++) {
      appendRow_('hours', { day: DEFAULT_HOURS[h][0], open: DEFAULT_HOURS[h][1], from: DEFAULT_HOURS[h][2], to: DEFAULT_HOURS[h][3], note: DEFAULT_HOURS[h][4] });
    }
  }
  // أول مستخدم مالك للملعب
  var pw = ownerPassword;
  var generated = false;
  if (!pw) {
    pw = 'Malegy' + Math.floor(1000 + Math.random() * 9000);
    generated = true;
  }
  var users = readRows_('users');
  if (users.length === 0) {
    createUser_('owner', pw, 'صاحب الملعب', ROLES.OWNER);
    if (generated) {
      Logger.log('تم إنشاء مستخدم المالك: owner — كلمة المرور المؤقتة: ' + pw);
      Logger.log('غيّرها من داخل التطبيق بعد أول دخول.');
    }
  }

  // تثبيت المنطقة الزمنية
  try { ss.setSpreadsheetTimeZone(TIMEZONE); } catch (e) {}

  var result = {
    ok: true,
    createdSheets: created,
    ownerUser: users.length === 0 ? 'owner' : '(موجود بالفعل)',
    tempPassword: (users.length === 0 && generated) ? pw : null,
    message: 'تم تجهيز قاعدة البيانات'
  };
  Logger.log(JSON.stringify(result));
  return result;
}

/** يزامن عدادات الأرقام مع أكبر قيمة موجودة (بعد استعادة نسخة احتياطية مثلًا) */
function resyncCounters() {
  var b = readRows_('bookings');
  var maxB = 0;
  for (var i = 0; i < b.length; i++) {
    var m = /-(\d+)$/.exec(String(b[i].no || ''));
    if (m) maxB = Math.max(maxB, +m[1]);
  }
  syncSeq_('B', maxB);
  var pmax = 0;
  readRows_('payments').forEach(function (p) {
    var mm = /-(\d+)$/.exec(String(p.id || ''));
    if (mm) pmax = Math.max(pmax, +mm[1]);
  });
  syncSeq_('PAY', pmax);
  return { bookings: maxB, payments: pmax };
}

/* ============================ قراءة وكتابة الإعدادات ============================ */


/** يحوّل وقت من الشيت (Date أو نص) إلى صيغة HH:MM لخانات الوقت في الواجهة */
function hhmm_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    var h = v.getHours(), m = v.getMinutes();
    return (h < 10 ? '0' + h : String(h)) + ':' + (m < 10 ? '0' + m : String(m));
  }
  var s = String(v).trim();
  var mt = s.match(/^(\d{1,2}):(\d{2})/);
  if (mt) {
    var hh = Number(mt[1]), mm = Number(mt[2]);
    return (hh < 10 ? '0' + hh : String(hh)) + ':' + (mm < 10 ? '0' + mm : String(mm));
  }
  return s;
}

function api_getSettings(payload, user) {
  var map = settingsMap_();
  var hours = readRows_('hours').map(function (h) {
    return {
      day: num_(h.day, 0), dayName: DAY_NAMES[num_(h.day, 0)],
      open: truthy_(h.open), from: hhmm_(h.from), to: hhmm_(h.to),
      note: String(h.note || ''), _row: h._row
    };
  }).sort(function (a, b) { return a.day - b.day; });

  var rules = readRows_('pricing').map(function (r) {
    return {
      id: r.id, name: r.name, scope: r.scope, day: (r.day === '' ? '' : num_(r.day, '')),
      date: String(r.date || ''), from: hhmm_(r.from), to: hhmm_(r.to),
      rate: num_(r.rate), priority: num_(r.priority), active: truthy_(r.active), _row: r._row
    };
  });

  return {
    settings: map,
    hours: hours,
    pricing: rules,
    methods: String(map.payment_methods || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean),
    expenseTypes: String(map.expense_types || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean),
    days: DAY_NAMES,
    configured: truthy_(map.configured)
  };
}

function api_saveSettings(payload, user) {
  var incoming = payload.settings || {};
  var rows = readRows_('settings');
  var byKey = {};
  rows.forEach(function (r) { byKey[String(r.key)] = r; });

  // تحقق من القيم الرقمية الحساسة
  if (incoming.default_rate !== undefined && num_(incoming.default_rate, -1) < 0) {
    throw appError_('VALIDATION', 'سعر الساعة لازم يكون صفر أو أكثر');
  }
  if (incoming.default_slot_minutes !== undefined) {
    var slot = num_(incoming.default_slot_minutes, 0);
    if (slot < 15 || slot > 240) throw appError_('VALIDATION', 'مدة الحجز الافتراضية لازم بين 15 و240 دقيقة');
  }
  if (incoming.stadium_name !== undefined && !String(incoming.stadium_name).trim()) {
    throw appError_('VALIDATION', 'اسم الملعب مطلوب');
  }

  for (var k in incoming) {
    if (!incoming.hasOwnProperty(k)) continue;
    var val = incoming[k];
    if (typeof val === 'boolean') val = val ? 'true' : 'false';
    if (byKey[k]) updateRow_('settings', byKey[k]._row, { value: String(val) });
    else appendRow_('settings', { key: k, value: String(val), desc: '' });
  }
  // أول حفظ للإعدادات = صاحب الملعب ضبط قيمه
  var cfg = byKey['configured'];
  if (payload.markConfigured) {
    if (cfg) updateRow_('settings', cfg._row, { value: 'true' });
    else appendRow_('settings', { key: 'configured', value: 'true', desc: 'هل ضبط صاحب الملعب الأسعار وساعات العمل النهائية؟' });
  }
  logAction_(user.username, 'تعديل الإعدادات', 'settings', '', Object.keys(incoming).join(','));
  return api_getSettings({}, user);
}

function api_saveHours(payload, user) {
  var hours = payload.hours || [];
  var existing = readRows_('hours');
  for (var i = 0; i < existing.length; i++) deleteRow_('hours', existing[i]._row);
  // الحذف بيغيّر أرقام الصفوف، فنقرأ من جديد ونحذف من الآخر للأول
  var again = readRows_('hours');
  for (var j = again.length - 1; j >= 0; j--) deleteRow_('hours', again[j]._row);

  for (var n = 0; n < hours.length; n++) {
    var h = hours[n];
    var day = num_(h.day, 0);
    if (day < 0 || day > 6) throw appError_('VALIDATION', 'يوم أسبوع غير صحيح');
    var isOpen = truthy_(h.open);
    var from = String(h.from || '');
    var to = String(h.to || '');
    if (isOpen) {
      if (!isTimeStr_(from) || !isTimeStr_(to)) throw appError_('VALIDATION', 'وقت غير صحيح في ' + DAY_NAMES[day]);
      if (toMin_(from) === toMin_(to)) throw appError_('VALIDATION', 'وقت الفتح والإغلاق متساويان في ' + DAY_NAMES[day]);
    }
    appendRow_('hours', { day: day, open: isOpen ? 'TRUE' : 'FALSE', from: from, to: to, note: String(h.note || '') });
  }
  logAction_(user.username, 'تعديل ساعات العمل', 'hours', '', JSON.stringify(hours));
  return api_getSettings({}, user);
}

function api_savePricing(payload, user) {
  var rule = payload.rule || {};
  var rate = num_(rule.rate, -1);
  if (rate < 0) throw appError_('VALIDATION', 'سعر الساعة لازم يكون صفر أو أكثر');
  var scope = rule.scope || PRICE_SCOPE.ALL;
  if ([PRICE_SCOPE.ALL, PRICE_SCOPE.WEEKDAY, PRICE_SCOPE.DATE].indexOf(scope) === -1) {
    throw appError_('VALIDATION', 'نطاق السعر غير صحيح');
  }
  if (scope === PRICE_SCOPE.WEEKDAY && (rule.day === '' || rule.day === undefined || rule.day === null)) {
    throw appError_('VALIDATION', 'اختر يوم الأسبوع للقاعدة');
  }
  if (scope === PRICE_SCOPE.DATE && !isDateStr_(String(rule.date || ''))) {
    throw appError_('VALIDATION', 'تاريخ القاعدة غير صحيح');
  }
  if (!isTimeStr_(String(rule.from || '')) || !isTimeStr_(String(rule.to || ''))) {
    throw appError_('VALIDATION', 'وقت بداية ونهاية القاعدة مطلوب بصيغة HH:mm');
  }
  var obj = {
    id: rule.id || id_('PR', 3),
    name: String(rule.name || 'قاعدة سعر'),
    scope: scope,
    day: (scope === PRICE_SCOPE.WEEKDAY ? num_(rule.day, 0) : ''),
    date: (scope === PRICE_SCOPE.DATE ? String(rule.date) : ''),
    from: String(rule.from), to: String(rule.to),
    rate: rate,
    priority: num_(rule.priority, 0),
    active: truthy_(rule.active) ? 'TRUE' : 'FALSE'
  };
  var existing = rule.id ? findRow_('pricing', 'id', rule.id) : null;
  if (existing) updateRow_('pricing', existing._row, obj);
  else appendRow_('pricing', obj);
  logAction_(user.username, existing ? 'تعديل قاعدة سعر' : 'إضافة قاعدة سعر', 'pricing', obj.id, JSON.stringify(obj));
  return api_getSettings({}, user);
}

function api_deletePricing(payload, user) {
  var row = findRow_('pricing', 'id', payload.id);
  if (row) deleteRow_('pricing', row._row);
  logAction_(user.username, 'حذف قاعدة سعر', 'pricing', payload.id, '');
  return api_getSettings({}, user);
}

/* ============================ الإغلاقات (صيانة/ظروف) ============================ */

function api_addClosure(payload, user) {
  var date = String(payload.date || '');
  if (!isDateStr_(date)) throw appError_('VALIDATION', 'تاريخ الإغلاق غير صحيح');
  var allDay = truthy_(payload.allDay);
  var from = allDay ? '00:00' : String(payload.from || '');
  var to = allDay ? '24:00' : String(payload.to || '');
  if (!allDay && (!isTimeStr_(from) || !isTimeStr_(to))) throw appError_('VALIDATION', 'وقت الإغلاق غير صحيح');
  var reason = String(payload.reason || '').trim();
  if (!reason) throw appError_('VALIDATION', 'سبب الإغلاق مطلوب');

  return withLock_(function () {
    // لو فيه حجوزات فعلية متعارضة مع الإغلاق، نرفض ونوضح
    var startAbs = dayNumber_(date) * 1440 + toMin_(from);
    var endMin = toMin_(to);
    var endAbs = dayNumber_(date) * 1440 + (endMin <= toMin_(from) && !allDay ? endMin + 1440 : endMin);
    var clashing = readRows_('bookings').filter(function (b) {
      if (ACTIVE_STATUSES.indexOf(String(b.status)) === -1) return false;
      if (String(b.status) === ST.CANCELLED) return false;
      var iv = bookingInterval_(b);
      return iv.start < endAbs && startAbs < iv.end;
    });
    if (clashing.length) {
      throw appError_('CONFLICT', 'فيه ' + clashing.length + ' حجز قائم في الفترة دي. ألغي أو انقل الحجوزات الأول.');
    }
    var obj = {
      id: id_('CL', 3), date: date, from: from, to: to,
      allDay: allDay ? 'TRUE' : 'FALSE', reason: reason, createdAt: nowStamp_(), by: user.username
    };
    appendRow_('closures', obj);
    logAction_(user.username, 'إغلاق فترة', 'closure', obj.id, date + ' ' + from + '-' + to + ' — ' + reason);
    return { id: obj.id };
  });
}

function api_deleteClosure(payload, user) {
  var row = findRow_('closures', 'id', payload.id);
  if (!row) throw appError_('NOT_FOUND', 'الإغلاق غير موجود');
  deleteRow_('closures', row._row);
  logAction_(user.username, 'إلغاء إغلاق', 'closure', payload.id, '');
  return { ok: true };
}

function api_listClosures(payload, user) {
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  var rows = readRows_('closures').filter(function (c) {
    var d = cellToDate_(c.date);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }).map(function (c) {
    return {
      id: c.id, date: cellToDate_(c.date), from: String(c.from || ''), to: String(c.to || ''),
      allDay: truthy_(c.allDay), reason: String(c.reason || ''), by: String(c.by || '')
    };
  }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  return { closures: rows };
}



/* ==================================================================
   Bookings.gs — الحجوزات ومنع التعارض والتسعير
   ================================================================== */
/**
 * Bookings.gs — قلب النظام: الفترات، ساعات العمل، الأسعار، منع التعارض، الحجوزات.
 *
 * كل الأوقات داخليًا تُحسب كـ«دقائق مطلقة» = رقم اليوم × 1440 + الدقيقة داخل اليوم،
 * حتى يعمل الحجز العابر لمنتصف الليل والتحقق من التعارض بشكل صحيح.
 */

/* ============================ فترات وتعارض ============================ */

/** الفترة المطلقة لحجز: {start, end} بالدقائق المطلقة */
function bookingInterval_(b) {
  var date = cellToDate_(b.date);
  var s = cellToMin_(b.from);
  var e = cellToMin_(b.to);
  var base = dayNumber_(date) * 1440;
  var end = base + e;
  if (e <= s) end += 1440; // حجز عابر لمنتصف الليل
  return { start: base + s, end: end };
}

/** ساعات العمل ليوم معيّن كفترات مطلقة (تدعم أكثر من فترة في اليوم والعبور لمنتصف الليل) */
function workingRanges_(dateStr) {
  var day = weekdayOf_(dateStr);
  var base = dayNumber_(dateStr) * 1440;
  var rows = readRows_('hours').filter(function (h) { return num_(h.day, -1) === day && truthy_(h.open); });
  var out = [];
  rows.forEach(function (h) {
    var s = cellToMin_(h.from);
    var e = cellToMin_(h.to);
    if (isNaN(s) || isNaN(e) || s === e) return;
    var end = base + e;
    if (e <= s) end += 1440;
    out.push({ start: base + s, end: end });
  });
  out.sort(function (a, b) { return a.start - b.start; });
  return out;
}

/** فترات الإغلاق المطلقة في تاريخ معيّن (وتشمل إغلاق اليوم السابق العابر) */
function closureIntervals_(dateStr) {
  var out = [];
  var days = [addDays_(dateStr, -1), dateStr];
  var rows = readRows_('closures');
  rows.forEach(function (c) {
    var d = cellToDate_(c.date);
    if (days.indexOf(d) === -1) return;
    var base = dayNumber_(d) * 1440;
    if (truthy_(c.allDay)) {
      out.push({ start: base, end: base + 1440, id: c.id, reason: c.reason });
    } else {
      var s = cellToMin_(c.from);
      var e = cellToMin_(c.to);
      if (isNaN(s) || isNaN(e)) return;
      var end = base + e;
      if (e <= s) end += 1440;
      out.push({ start: base + s, end: end, id: c.id, reason: c.reason });
    }
  });
  return out;
}

function overlaps_(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/** هل الفترة كلها داخل ساعات العمل؟ */
function insideWorkingHours_(dateStr, startAbs, endAbs) {
  var ranges = workingRanges_(dateStr);
  // قد تمتد الفترة لليوم التالي
  var next = addDays_(dateStr, 1);
  ranges = ranges.concat(workingRanges_(next));
  var prev = addDays_(dateStr, -1);
  ranges = ranges.concat(workingRanges_(prev));
  ranges.sort(function (a, b) { return a.start - b.start; });
  // نغطي الفترة بفترات متصلة (نسمح بالتلاصق)
  var cursor = startAbs;
  var guard = 0;
  while (cursor < endAbs && guard++ < 20) {
    var covering = null;
    for (var i = 0; i < ranges.length; i++) {
      if (ranges[i].start <= cursor && ranges[i].end > cursor) { covering = ranges[i]; break; }
    }
    if (!covering) return false;
    cursor = covering.end;
  }
  return cursor >= endAbs;
}

/**
 * التحقق من التعارض — داخل الخادم، وداخل قفل عند الحفظ.
 * يرمي خطأ لو فيه تعارض مع حجز قائم أو إغلاق.
 */
function assertNoConflict_(dateStr, startAbs, endAbs, excludeBookingId, excludeSeriesId) {
  var bookings = readRows_('bookings');
  for (var i = 0; i < bookings.length; i++) {
    var b = bookings[i];
    if (excludeBookingId && String(b.id) === String(excludeBookingId)) continue;
    if (ACTIVE_STATUSES.indexOf(String(b.status)) === -1) continue;
    var iv = bookingInterval_(b);
    if (overlaps_(startAbs, endAbs, iv.start, iv.end)) {
      throw appError_('CONFLICT', 'الفترة دي متعارضة مع حجز قائم: ' + b.no + ' (' + cellToDate_(b.date) + ' ' +
        fromMin_(cellToMin_(b.from)) + '-' + fromMin_(cellToMin_(b.to)) + ')');
    }
  }
  var closures = closureIntervals_(dateStr);
  closures = closures.concat(closureIntervals_(addDays_(dateStr, 1)));
  for (var c = 0; c < closures.length; c++) {
    if (overlaps_(startAbs, endAbs, closures[c].start, closures[c].end)) {
      throw appError_('CLOSED', 'الفترة دي مغلقة: ' + (closures[c].reason || 'إغلاق إداري'));
    }
  }
  // شبكة أمان: لو التاريخ أبعد من النافذة المولّدة، نفحص قاعدة السلسلة نفسها
  seriesPatternConflict_(dateStr, startAbs, endAbs, excludeSeriesId);
}

/**
 * فحص تعارض مع قاعدة سلسلة أسبوعية نشطة (لأي تاريخ).
 * الحجوزات المولّدة بتغطي النافذة، ودي بتغطي ما بعدها.
 */
function seriesPatternConflict_(dateStr, startAbs, endAbs, excludeSeriesId) {
  var rows = readRows_('series');
  for (var i = 0; i < rows.length; i++) {
    var sr = rows[i];
    if (excludeSeriesId && String(sr.id) === String(excludeSeriesId)) continue;
    var st = String(sr.status);
    if (st === SERIES_STATUS.CANCELLED || st === SERIES_STATUS.STOPPED) continue;
    var sd = cellToDate_(sr.startDate);
    if (!sd || dateStr < sd) continue;
    var ed = cellToDate_(sr.endDate || '');
    if (ed && dateStr > ed) continue;
    var stop = cellToDate_(sr.stoppedFrom || '');
    if (stop && dateStr >= stop) continue;
    if ((dayNumber_(dateStr) - dayNumber_(sd)) % 7 !== 0) continue;
    if (seriesSkipped_(sr).indexOf(dateStr) !== -1) continue;

    var sMin = cellToMin_(sr.from), eMin = cellToMin_(sr.to);
    if (isNaN(sMin) || isNaN(eMin)) continue;
    var base = dayNumber_(dateStr) * 1440;
    var a = base + sMin;
    var b = base + eMin;
    if (eMin <= sMin) b += 1440;
    if (overlaps_(startAbs, endAbs, a, b)) {
      throw appError_('CONFLICT', 'الفترة دي محجوزة أسبوعيًا بشكل ثابت (' + sr.customerName +
        (sr.team ? ' — ' + sr.team : '') + ' — ' + sr.weekday + ' ' + sr.from + '-' + sr.to + ')');
    }
  }
}

/* ============================ الأسعار ============================ */

/** وزن خصوصية القاعدة: تاريخ محدد > يوم أسبوع > الكل */
function scopeWeight_(scope) {
  if (scope === PRICE_SCOPE.DATE) return 2000;
  if (scope === PRICE_SCOPE.WEEKDAY) return 1000;
  return 0;
}

function activeRules_() {
  return readRows_('pricing').filter(function (r) { return truthy_(r.active); });
}

/** سعر الساعة عند دقيقة مطلقة معيّنة */
function rateAt_(absMin, rules, defaultRate) {
  var dayNum = Math.floor(absMin / 1440);
  var minuteOfDay = absMin - dayNum * 1440;
  var dateStr = null;
  var best = null;
  var bestScore = -1;
  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    var s = cellToMin_(r.from);
    var e = cellToMin_(r.to);
    if (isNaN(s) || isNaN(e)) continue;
    var matchesTime;
    if (e <= s) { // قاعدة عابرة لمنتصف الليل
      matchesTime = (minuteOfDay >= s || minuteOfDay < e);
    } else {
      matchesTime = (minuteOfDay >= s && minuteOfDay < e);
    }
    if (!matchesTime) continue;

    var okDate = false;
    if (r.scope === PRICE_SCOPE.ALL) okDate = true;
    else if (r.scope === PRICE_SCOPE.WEEKDAY) okDate = (num_(r.day, -1) === weekdayFromDayNum_(dayNum));
    else if (r.scope === PRICE_SCOPE.DATE) okDate = (cellToDate_(r.date) === dayNumToDate_(dayNum));
    if (!okDate) continue;

    var score = scopeWeight_(r.scope) + num_(r.priority, 0);
    if (score > bestScore) { bestScore = score; best = r; }
  }
  return best ? num_(best.rate, defaultRate) : defaultRate;
}

function weekdayFromDayNum_(dayNum) {
  // 1970-01-01 كان خميس (4)
  return ((dayNum % 7) + 7 + 4) % 7;
}

function dayNumToDate_(dayNum) {
  var d = new Date(dayNum * 86400000);
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

/**
 * حساب قيمة الفترة بتقسيمها على حدود قواعد الأسعار (دقة بالدقيقة).
 * يرجع {subtotal, breakdown:[{from,to,minutes,rate,amount}]}
 */
function computePrice_(dateStr, startAbs, endAbs, map) {
  map = map || settingsMap_();
  var defaultRate = settingNum_(map, 'default_rate', 200);
  var rules = activeRules_();
  var bounds = [startAbs, endAbs];
  rules.forEach(function (r) {
    var s = cellToMin_(r.from);
    var e = cellToMin_(r.to);
    if (isNaN(s) || isNaN(e)) return;
    var base = dayNumber_(dateStr) * 1440;
    [0, -1, 1].forEach(function (off) {
      var b0 = base + off * 1440;
      var bStart = b0 + s;
      var bEnd = b0 + e;
      if (e <= s) bEnd += 1440;
      if (bStart > startAbs && bStart < endAbs) bounds.push(bStart);
      if (bEnd > startAbs && bEnd < endAbs) bounds.push(bEnd);
    });
  });
  bounds = bounds.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });

  var subtotal = 0;
  var breakdown = [];
  for (var i = 0; i < bounds.length - 1; i++) {
    var s = bounds[i], e = bounds[i + 1];
    if (e <= s) continue;
    var rate = rateAt_(s, rules, defaultRate);
    var amount = round2_((e - s) / 60 * rate);
    subtotal = round2_(subtotal + amount);
    breakdown.push({ from: s, to: e, minutes: e - s, rate: rate, amount: amount });
  }
  return { subtotal: subtotal, breakdown: breakdown, defaultRate: defaultRate };
}

/** سعر فترة معيّنة (واجهة) */
function quote_(dateStr, startMin, endMin, discount) {
  var map = settingsMap_();
  var base = dayNumber_(dateStr) * 1440;
  var endAbs = base + endMin;
  if (endMin <= startMin) endAbs += 1440;
  var startAbs = base + startMin;
  var p = computePrice_(dateStr, startAbs, endAbs, map);
  var disc = Math.max(0, num_(discount, 0));
  if (disc > p.subtotal) throw appError_('VALIDATION', 'الخصم أكبر من قيمة الحجز');
  var total = round2_(p.subtotal - disc);
  return {
    durationMinutes: endAbs - startAbs,
    durationHours: round2_((endAbs - startAbs) / 60),
    subtotal: p.subtotal,
    discount: round2_(disc),
    total: total,
    breakdown: p.breakdown,
    rate: p.breakdown.length ? p.breakdown[0].rate : p.defaultRate,
    defaultDeposit: settingNum_(map, 'default_deposit', 0),
    currency: map.currency || 'جنيه'
  };
}

/* ============================ جدول اليوم ============================ */

/** حالة الدفع المشتقة من المبالغ */
function payStateOf_(total, paid) {
  total = round2_(total);
  paid = round2_(paid);
  if (paid <= 0.004) return PAY_STATE.UNPAID;
  if (paid >= total - 0.004) return PAY_STATE.PAID;
  return PAY_STATE.PARTIAL;
}

function bookingView_(b) {
  return {
    id: b.id, no: b.no, customerId: b.customerId, customerName: b.customerName,
    phone: String(b.phone || ''), team: String(b.team || ''),
    date: cellToDate_(b.date),
    from: fromMin_(cellToMin_(b.from)), to: fromMin_(cellToMin_(b.to)),
    fromRaw: String(b.from), toRaw: String(b.to),
    duration: num_(b.duration), rate: num_(b.rate), subtotal: num_(b.subtotal),
    discount: num_(b.discount), total: num_(b.total), deposit: num_(b.deposit),
    paid: num_(b.paid), remaining: num_(b.remaining),
    payMethod: String(b.payMethod || ''), status: String(b.status || ''),
    payState: String(b.payState || payStateOf_(b.total, b.paid)),
    notes: String(b.notes || ''), cancelReason: String(b.cancelReason || ''),
    createdAt: String(b.createdAt || ''), createdBy: String(b.createdBy || ''),
    updatedAt: String(b.updatedAt || ''),
    seriesId: String(b.seriesId || ''),
    seriesWeek: num_(b.seriesWeek, 0),
    seriesCount: num_(b.seriesCount, 0),
    apologyAt: String(b.apologyAt || ''),
    apologyBy: String(b.apologyBy || ''),
    apologyNote: String(b.apologyNote || '')
  };
}

/**
 * جدول المواعيد ليوم: فترات متاحة/محجوزة/مبدئية/مدفوعة/مغلقة + الحجوزات + الإغلاقات.
 */
function api_daySchedule(payload, user) {
  var dateStr = String(payload.date || today_());
  if (!isDateStr_(dateStr)) throw appError_('VALIDATION', 'تاريخ غير صحيح');
  return buildDaySchedule_(dateStr);
}

function buildDaySchedule_(dateStr) {
  ensureSeriesWindows_(dateStr);
  var map = settingsMap_();
  var slotLen = settingNum_(map, 'default_slot_minutes', 60);
  var step = settingNum_(map, 'slot_step_minutes', slotLen);
  if (step < 5) step = slotLen;
  var ranges = workingRanges_(dateStr);

  var bookings = readRows_('bookings').filter(function (b) {
    var d = cellToDate_(b.date);
    return d === dateStr || d === addDays_(dateStr, -1) || d === addDays_(dateStr, 1);
  });
  var activeBookings = bookings.filter(function (b) { return ACTIVE_STATUSES.indexOf(String(b.status)) !== -1; });

  var closures = closureIntervals_(dateStr);

  var slots = [];
  ranges.forEach(function (r) {
    for (var t = r.start; t + slotLen <= r.end; t += step) {
      var s = t, e = t + slotLen;
      var slot = {
        from: fromMin_(s), to: fromMin_(e),
        startAbs: s, endAbs: e,
        status: 'متاح', booking: null, closureReason: '', price: 0
      };
      var closed = null;
      for (var c = 0; c < closures.length; c++) {
        if (overlaps_(s, e, closures[c].start, closures[c].end)) { closed = closures[c]; break; }
      }
      var hit = null;
      for (var i = 0; i < activeBookings.length; i++) {
        var iv = bookingInterval_(activeBookings[i]);
        if (overlaps_(s, e, iv.start, iv.end)) { hit = activeBookings[i]; break; }
      }
      if (closed) {
        slot.status = 'مغلق';
        slot.closureReason = String(closed.reason || 'إغلاق إداري');
      } else if (hit) {
        var full = bookingInterval_(hit).start <= s && bookingInterval_(hit).end >= e;
        slot.booking = bookingView_(hit);
        if (!full) slot.status = 'محجوز جزئيًا';
        else if (String(hit.status) === ST.TENTATIVE) slot.status = 'مبدئي';
        else if (String(hit.status) === ST.NOSHOW) slot.status = 'لم يحضر';
        else slot.status = 'محجوز';
        slot.series = !!hit.seriesId;
        slot.payState = hit.payState || payStateOf_(hit.total, hit.paid);
      } else {
        // مفيش حجز شاغل الفترة — نشوف لو فيه اعتذار (الفترة معروضة للإيجار)
        var ap = null;
        for (var k = 0; k < bookings.length; k++) {
          if (String(bookings[k].status) !== ST.APOLOGY) continue;
          var iv2 = bookingInterval_(bookings[k]);
          if (overlaps_(s, e, iv2.start, iv2.end)) { ap = bookings[k]; break; }
        }
        if (ap) {
          slot.status = 'اعتذار';
          slot.apology = bookingView_(ap);
        }
        var q = computePrice_(dateStr, s, e, map);
        slot.price = q.subtotal;
      }
      slots.push(slot);
    }
  });

  // ملخص اليوم
  var hoursAvailable = 0;
  ranges.forEach(function (r) {
    var len = r.end - r.start;
    closures.forEach(function (c) {
      var os = Math.max(r.start, c.start), oe = Math.min(r.end, c.end);
      if (oe > os) len -= (oe - os);
    });
    hoursAvailable += Math.max(0, len) / 60;
  });
  var dayBookings = bookings.filter(function (b) { return cellToDate_(b.date) === dateStr; });
  var bookedMin = 0;
  var gross = 0, collected = 0, due = 0, cancelled = 0;
  dayBookings.forEach(function (b) {
    if (String(b.status) === ST.CANCELLED) { cancelled++; return; }
    bookedMin += num_(b.duration);
    gross = round2_(gross + num_(b.total));
    collected = round2_(collected + num_(b.paid));
    due = round2_(due + num_(b.remaining));
  });

  return {
    date: dateStr,
    dayName: DAY_NAMES[weekdayOf_(dateStr)],
    isOpen: ranges.length > 0,
    ranges: ranges.map(function (r) { return { from: fromMin_(r.start), to: fromMin_(r.end) }; }),
    slotMinutes: slotLen,
    slots: slots,
    bookings: dayBookings.map(bookingView_).sort(function (a, b) { return a.fromRaw < b.fromRaw ? -1 : 1; }),
    closures: closures.map(function (c) { return { id: c.id, from: fromMin_(c.start), to: fromMin_(c.end), reason: c.reason }; }),
    summary: {
      bookings: dayBookings.length - cancelled,
      cancelled: cancelled,
      hoursBooked: round2_(bookedMin / 60),
      hoursAvailable: round2_(hoursAvailable),
      occupancy: hoursAvailable > 0 ? Math.round(bookedMin / 60 / hoursAvailable * 100) : 0,
      gross: gross, collected: collected, due: due,
      currency: map.currency || 'جنيه'
    }
  };
}

/** فحص توفر فترة قبل الحفظ (للواجهة) + التسعير */
function api_checkSlot(payload, user) {
  var dateStr = String(payload.date || '');
  if (!isDateStr_(dateStr)) throw appError_('VALIDATION', 'تاريخ غير صحيح');
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  if (!isTimeStr_(from) || !isTimeStr_(to)) throw appError_('VALIDATION', 'وقت غير صحيح');
  var map = settingsMap_();
  var base = dayNumber_(dateStr) * 1440;
  var s = base + toMin_(from);
  var e = base + toMin_(to);
  if (toMin_(to) <= toMin_(from)) e += 1440;
  var result = { available: true, message: '', quote: null, insideHours: true };
  try {
    assertNoConflict_(dateStr, s, e, payload.excludeId || null);
  } catch (err) {
    result.available = false;
    result.message = err.message;
  }
  if (!settingBool_(map, 'allow_outside_hours', false)) {
    result.insideHours = insideWorkingHours_(dateStr, s, e);
    if (!result.insideHours) {
      result.available = false;
      result.message = 'الفترة دي خارج ساعات العمل المحددة';
    }
  }
  try {
    result.quote = quote_(dateStr, toMin_(from), toMin_(to), payload.discount);
  } catch (err2) {
    result.quote = null;
    result.message = err2.message;
  }
  return result;
}

/* ============================ العملاء ============================ */

function normalizePhone_(p) {
  return String(p || '').replace(/[^\d+]/g, '');
}

function upsertCustomer_(name, phone, team, user) {
  var norm = normalizePhone_(phone);
  var rows = readRows_('customers');
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (norm && normalizePhone_(rows[i].phone) === norm) { found = rows[i]; break; }
  }
  if (found) {
    var patch = { name: name || found.name, team: team || found.team };
    updateRow_('customers', found._row, patch);
    return found.id;
  }
  var cid = id_('CUS', 4);
  appendRow_('customers', {
    id: cid, name: name, phone: phone, team: team || '', notes: '',
    bookingsCount: 0, paidTotal: 0, dueTotal: 0, firstDate: '', lastDate: '', createdAt: nowStamp_()
  });
  return cid;
}

/** إعادة حساب مجاميع العميل من الحجوزات الفعلية */
function refreshCustomerStats_(customerId) {
  var rows = readRows_('customers');
  var cust = null;
  for (var i = 0; i < rows.length; i++) if (String(rows[i].id) === String(customerId)) { cust = rows[i]; break; }
  if (!cust) return;
  var bookings = readRows_('bookings').filter(function (b) {
    var st = String(b.status);
    return String(b.customerId) === String(customerId) && st !== ST.CANCELLED && st !== ST.APOLOGY;
  });
  var paid = 0, due = 0, first = '', last = '';
  bookings.forEach(function (b) {
    paid = round2_(paid + num_(b.paid));
    due = round2_(due + num_(b.remaining));
    var d = cellToDate_(b.date);
    if (!first || d < first) first = d;
    if (!last || d > last) last = d;
  });
  updateRow_('customers', cust._row, {
    bookingsCount: bookings.length, paidTotal: paid, dueTotal: due, firstDate: first, lastDate: last
  });
}

/* ============================ إنشاء وتعديل الحجوزات ============================ */

function validateBookingInput_(payload) {
  var dateStr = String(payload.date || '');
  if (!isDateStr_(dateStr)) throw appError_('VALIDATION', 'تاريخ الحجز غير صحيح');
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  if (!isTimeStr_(from) || !isTimeStr_(to)) throw appError_('VALIDATION', 'وقت البداية والنهاية مطلوبان بصيغة HH:mm');
  var name = String(payload.customerName || '').trim();
  if (!name) throw appError_('VALIDATION', 'اسم العميل أو قائد الفريق مطلوب');
  var phone = String(payload.phone || '').trim();
  if (normalizePhone_(phone).length < 8) throw appError_('VALIDATION', 'رقم الهاتف غير صحيح');
  var map = settingsMap_();
  var sMin = toMin_(from), eMin = toMin_(to);
  if (sMin === eMin) throw appError_('VALIDATION', 'وقت البداية والنهاية متساويان');
  if (eMin < sMin && !settingBool_(map, 'allow_overnight', false)) {
    throw appError_('VALIDATION', 'وقت النهاية قبل البداية. لو الحجز بيكمل بعد منتصف الليل، فعّل «السماح بالحجز العابر لمنتصف الليل» من الإعدادات');
  }
  var dur = (eMin > sMin) ? (eMin - sMin) : (eMin + 1440 - sMin);
  var minDur = settingNum_(map, 'min_duration_minutes', 60);
  var maxDur = settingNum_(map, 'max_duration_minutes', 240);
  if (dur < minDur) throw appError_('VALIDATION', 'أقل مدة حجز ' + minDur + ' دقيقة');
  if (dur > maxDur) throw appError_('VALIDATION', 'أقصى مدة حجز ' + maxDur + ' دقيقة');
  return { dateStr: dateStr, from: from, to: to, name: name, phone: phone, map: map, dur: dur };
}

function statusIsValid_(status) {
  return [ST.TENTATIVE, ST.CONFIRMED, ST.COMPLETED, ST.CANCELLED, ST.NOSHOW].indexOf(status) !== -1;
}

/**
 * إنشاء حجز جديد.
 * requestId من الواجهة يمنع تكرار الحجز لو اتضغط الزرار مرتين أو انقطع الاتصال.
 */
function api_createBooking(payload, user) {
  var v = validateBookingInput_(payload);
  var requestId = String(payload.requestId || '').trim();
  ensureSeriesWindows_(v.dateStr);
  return withLock_(function () {
    return createBookingUnlocked_(payload, v, user, requestId);
  });
}

/**
 * إنشاء حجز من غير أخذ قفل — تُستدعى جوّه قفل (حجز مفرد أو سلسلة أسبوعية).
 * v = نتيجة validateBookingInput_
 */
function createBookingUnlocked_(payload, v, user, requestId) {
    if (requestId) {
      var dup = readRows_('bookings').filter(function (b) { return String(b.requestId) === requestId; })[0];
      if (dup) return { booking: bookingView_(dup), duplicate: true };
    }

    var base = dayNumber_(v.dateStr) * 1440;
    var s = base + toMin_(v.from);
    var e = base + toMin_(v.to);
    if (toMin_(v.to) <= toMin_(v.from)) e += 1440;

    assertNoConflict_(v.dateStr, s, e, null, payload.seriesId || null);
    if (!settingBool_(v.map, 'allow_outside_hours', false) && !insideWorkingHours_(v.dateStr, s, e)) {
      throw appError_('CLOSED', 'الفترة دي خارج ساعات العمل. عدّل المواعيد أو فعّل السماح بالحجز خارج ساعات العمل من الإعدادات');
    }

    var q = quote_(v.dateStr, toMin_(v.from), toMin_(v.to), payload.discount);
    var deposit = num_(payload.deposit, 0);
    if (deposit < 0) throw appError_('VALIDATION', 'العربون لا يكون بالسالب');
    if (deposit > q.total) throw appError_('VALIDATION', 'العربون أكبر من إجمالي الحجز');

    var status = String(payload.status || ST.CONFIRMED);
    if (statusIsValid_(status) === false) throw appError_('VALIDATION', 'حالة حجز غير صحيحة');
    if (status === ST.CANCELLED) throw appError_('VALIDATION', 'لا يمكن إنشاء حجز ملغي من البداية');

    var methods = String(v.map.payment_methods || '').split(',').map(function (x) { return x.trim(); });
    var payMethod = String(payload.payMethod || methods[0] || 'نقدًا');

    var customerId = upsertCustomer_(v.name, v.phone, String(payload.team || '').trim(), user);
    var seq = nextSeq_('B');
    var bookingNo = 'B-' + v.dateStr.slice(0, 4) + '-' + ('000' + seq).slice(-4);
    var bid = id_('BK', 5);
    var paid = 0;
    var row = {
      id: bid, no: bookingNo, customerId: customerId, customerName: v.name, phone: v.phone,
      team: String(payload.team || '').trim(), date: v.dateStr, from: v.from, to: v.to,
      duration: q.durationMinutes, rate: q.rate, subtotal: q.subtotal, discount: q.discount,
      total: q.total, deposit: deposit, paid: 0, remaining: q.total,
      payMethod: payMethod, status: status, payState: PAY_STATE.UNPAID,
      notes: String(payload.notes || ''), cancelReason: '',
      createdAt: nowStamp_(), createdBy: user.username, updatedAt: nowStamp_(),
      requestId: requestId,
      seriesId: String(payload.seriesId || ''),
      seriesWeek: payload.seriesWeek || '',
      seriesCount: payload.seriesCount || ''
    };
    var rowIndex = appendRow_('bookings', row);

    // العربون يُسجَّل كعملية دفع حقيقية (لا يُحتسب مبلغًا محصلًا من غير سجل)
    if (deposit > 0) {
      appendRow_('payments', {
        id: id_('PAY', 5), bookingId: bid, kind: PK.DEPOSIT, amount: round2_(deposit),
        method: payMethod, paidAt: nowStamp_(), note: 'عربون عند الحجز',
        by: user.username, requestId: requestId ? requestId + '-dep' : ''
      });
      paid = round2_(deposit);
      updateRow_('bookings', rowIndex, { paid: paid, remaining: round2_(q.total - paid), payState: payStateOf_(q.total, paid) });
    }

    refreshCustomerStats_(customerId);
    logAction_(user.username, 'إنشاء حجز', 'booking', bid, bookingNo + ' — ' + v.name + ' — ' + v.dateStr + ' ' + v.from + '-' + v.to + ' — ' + q.total);
    var saved = readRows_('bookings').filter(function (b) { return String(b.id) === bid; })[0];
    return { booking: bookingView_(saved), duplicate: false };
}

function getBookingOrThrow_(id) {
  var b = readRows_('bookings').filter(function (x) { return String(x.id) === String(id); })[0];
  if (!b) throw appError_('NOT_FOUND', 'الحجز غير موجود');
  return b;
}

/** تعديل حجز: يعيد فحص التعارض عند تغيير الموعد ويعيد حساب السعر على الخادم */
function api_updateBooking(payload, user) {
  var id = String(payload.id || '');
  return withLock_(function () {
    var b = getBookingOrThrow_(id);
    if (String(b.status) === ST.CANCELLED) throw appError_('VALIDATION', 'الحجز ملغي. مش ممكن تعديله.');

    var merged = {
      date: payload.date !== undefined ? String(payload.date) : cellToDate_(b.date),
      from: payload.from !== undefined ? String(payload.from) : fromMin_(cellToMin_(b.from)),
      to: payload.to !== undefined ? String(payload.to) : fromMin_(cellToMin_(b.to)),
      customerName: payload.customerName !== undefined ? String(payload.customerName) : String(b.customerName),
      phone: payload.phone !== undefined ? String(payload.phone) : String(b.phone),
      team: payload.team !== undefined ? String(payload.team) : String(b.team || ''),
      discount: payload.discount !== undefined ? num_(payload.discount, 0) : num_(b.discount, 0)
    };
    var v = validateBookingInput_(merged);
    var base = dayNumber_(v.dateStr) * 1440;
    var s = base + toMin_(v.from);
    var e = base + toMin_(v.to);
    if (toMin_(v.to) <= toMin_(v.from)) e += 1440;

    var timeChanged = (v.dateStr !== cellToDate_(b.date)) ||
      (toMin_(v.from) !== cellToMin_(b.from)) || (toMin_(v.to) !== cellToMin_(b.to));

    if (timeChanged) {
      assertNoConflict_(v.dateStr, s, e, id);
      if (!settingBool_(v.map, 'allow_outside_hours', false) && !insideWorkingHours_(v.dateStr, s, e)) {
        throw appError_('CLOSED', 'الفترة الجديدة خارج ساعات العمل');
      }
    }

    var q = quote_(v.dateStr, toMin_(v.from), toMin_(v.to), merged.discount);
    var paid = num_(b.paid);
    if (paid > q.total + 0.004) {
      throw appError_('VALIDATION', 'المبلغ المحصّل (' + paid + ') أكبر من الإجمالي الجديد (' + q.total + '). سجّل استرداد أولًا.');
    }

    var patch = {
      date: v.dateStr, from: v.from, to: v.to, duration: q.durationMinutes, rate: q.rate,
      subtotal: q.subtotal, discount: q.discount, total: q.total,
      customerName: v.name, phone: v.phone, team: merged.team,
      paid: paid, remaining: round2_(q.total - paid), payState: payStateOf_(q.total, paid),
      notes: payload.notes !== undefined ? String(payload.notes) : String(b.notes || ''),
      payMethod: payload.payMethod !== undefined ? String(payload.payMethod) : String(b.payMethod || ''),
      status: payload.status !== undefined ? String(payload.status) : String(b.status),
      updatedAt: nowStamp_()
    };
    if (!statusIsValid_(patch.status)) throw appError_('VALIDATION', 'حالة حجز غير صحيحة');
    updateRow_('bookings', b._row, patch);
    refreshCustomerStats_(b.customerId);
    logAction_(user.username, 'تعديل حجز', 'booking', id,
      (timeChanged ? 'نقل إلى ' + v.dateStr + ' ' + v.from + '-' + v.to + ' — ' : '') + 'إجمالي ' + q.total);
    var saved = getBookingOrThrow_(id);
    return { booking: bookingView_(saved) };
  });
}

/** تغيير حالة الحجز (مؤكد/مكتمل/لم يحضر) — الإلغاء له دالة مستقلة بسبب التسجيل المالي */
function api_setBookingStatus(payload, user) {
  var id = String(payload.id || '');
  var status = String(payload.status || '');
  if (!statusIsValid_(status)) throw appError_('VALIDATION', 'حالة حجز غير صحيحة');
  if (status === ST.CANCELLED) throw appError_('VALIDATION', 'استخدم زر الإلغاء');
  return withLock_(function () {
    var b = getBookingOrThrow_(id);
    if (String(b.status) === ST.CANCELLED) throw appError_('VALIDATION', 'الحجز ملغي');
    updateRow_('bookings', b._row, { status: status, updatedAt: nowStamp_() });
    refreshCustomerStats_(b.customerId);
    logAction_(user.username, 'تغيير حالة حجز', 'booking', id, String(b.status) + ' ← ' + status);
    return { booking: bookingView_(getBookingOrThrow_(id)) };
  });
}

/** إلغاء حجز مع تسجيل السبب — لا يُحذف السجل المالي */
function api_cancelBooking(payload, user) {
  var id = String(payload.id || '');
  var reason = String(payload.reason || '').trim();
  if (!reason) throw appError_('VALIDATION', 'سبب الإلغاء مطلوب');
  return withLock_(function () {
    var b = getBookingOrThrow_(id);
    if (String(b.status) === ST.CANCELLED) throw appError_('VALIDATION', 'الحجز ملغي بالفعل');
    updateRow_('bookings', b._row, {
      status: ST.CANCELLED, cancelReason: reason, updatedAt: nowStamp_()
    });
    // حجز تابع لسلسلة: نسجّل تاريخه كمتخطى عشان التجديد التلقائي ما يرجّعوش
    if (b.seriesId) {
      var sr = seriesRowById_(b.seriesId);
      if (sr) {
        var sk = seriesSkipped_(sr);
        var dd = cellToDate_(b.date);
        if (sk.indexOf(dd) === -1) {
          sk.push(dd);
          updateRow_('series', sr._row, { skippedDates: sk.join(',') });
        }
      }
    }
    refreshCustomerStats_(b.customerId);
    logAction_(user.username, 'إلغاء حجز', 'booking', id, reason + ' — ' + b.no);
    return { booking: bookingView_(getBookingOrThrow_(id)) };
  });
}

/**
 * حذف حجز نهائيًا من الشيت — للمالك فقط.
 * بيمسح صف الحجز مع كل مدفوعاته، ويحدّث إحصائيات العميل، وبيسجّل العملية.
 * العملية مالهاش رجعة، وعشان كده لازم confirm = 'DELETE'.
 */
function api_deleteBooking(payload, user) {
  var id = String(payload.id || '');
  if (!id) throw appError_('VALIDATION', 'رقم الحجز مطلوب');
  if (String(payload.confirm || '') !== 'DELETE') throw appError_('VALIDATION', 'تأكيد الحذف النهائي مطلوب');
  return withLock_(function () {
    var b = getBookingOrThrow_(id);
    var pays = readRows_('payments').filter(function (p) { return String(p.bookingId) === String(b.id); })
      .sort(function (x, y) { return y._row - x._row; });
    for (var i = 0; i < pays.length; i++) deleteRow_('payments', pays[i]._row);
    if (b.seriesId) {
      var sr = seriesRowById_(b.seriesId);
      if (sr) {
        var sk = seriesSkipped_(sr);
        var dd = cellToDate_(b.date);
        if (sk.indexOf(dd) === -1) {
          sk.push(dd);
          updateRow_('series', sr._row, { skippedDates: sk.join(',') });
        }
      }
    }
    var custId = b.customerId, no = b.no, who = String(b.customerName || '');
    deleteRow_('bookings', b._row);
    if (custId) refreshCustomerStats_(custId);
    logAction_(user.username, 'حذف حجز نهائي', 'booking', id, no + ' — ' + who);
    return { ok: true, id: id, no: no, paymentsDeleted: pays.length };
  });
}

/** قراءة حجز واحد مع سجل مدفوعاته */
function api_getBooking(payload, user) {
  var b = getBookingOrThrow_(payload.id);
  var pays = readRows_('payments').filter(function (p) { return String(p.bookingId) === String(b.id); })
    .map(function (p) {
      return { id: p.id, kind: p.kind, amount: num_(p.amount), method: p.method, paidAt: p.paidAt, note: p.note, by: p.by };
    })
    .sort(function (a, b2) { return String(a.paidAt) < String(b2.paidAt) ? 1 : -1; });

  var series = null;
  if (b.seriesId) {
    var sRow = findRow_('series', 'id', b.seriesId);
    var all = readRows_('bookings').filter(function (x) { return String(x.seriesId) === String(b.seriesId); });
    var active = all.filter(function (x) { return String(x.status) !== ST.CANCELLED; });
    var st = 0, sp = 0;
    active.forEach(function (x) { st = round2_(st + num_(x.total)); sp = round2_(sp + num_(x.paid)); });
    series = {
      id: b.seriesId, week: num_(b.seriesWeek), count: num_(b.seriesCount),
      weekday: sRow ? String(sRow.weekday) : DAY_NAMES[weekdayOf_(cellToDate_(b.date))],
      from: fromMin_(cellToMin_(b.from)), to: fromMin_(cellToMin_(b.to)),
      status: sRow ? String(sRow.status) : '',
      total: st, paid: sp, remaining: round2_(st - sp),
      activeCount: active.length, cancelledCount: all.length - active.length
    };
  }
  return { booking: bookingView_(b), payments: pays, series: series };
}

/** قائمة الحجوزات مع البحث والتصفية */
function api_listBookings(payload, user) {
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  var status = String(payload.status || '');
  var q = String(payload.query || '').trim().toLowerCase();
  var limit = num_(payload.limit, 200);

  var rows = readRows_('bookings').filter(function (b) {
    var d = cellToDate_(b.date);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (status && String(b.status) !== status) return false;
    if (q) {
      var hay = [b.no, b.customerName, b.phone, b.team, b.id].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }).map(bookingView_).sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.fromRaw < b.fromRaw ? 1 : -1;
  });
  return { bookings: rows.slice(0, limit), total: rows.length };
}

function api_listCustomers(payload, user) {
  var q = String(payload.query || '').trim().toLowerCase();
  var rows = readRows_('customers').filter(function (c) {
    if (!q) return true;
    return (String(c.name) + ' ' + String(c.phone) + ' ' + String(c.team)).toLowerCase().indexOf(q) !== -1;
  }).map(function (c) {
    return {
      id: c.id, name: c.name, phone: String(c.phone || ''), team: String(c.team || ''),
      bookingsCount: num_(c.bookingsCount), paidTotal: num_(c.paidTotal), dueTotal: num_(c.dueTotal),
      firstDate: cellToDate_(c.firstDate), lastDate: cellToDate_(c.lastDate), notes: String(c.notes || '')
    };
  }).sort(function (a, b) { return b.bookingsCount - a.bookingsCount; });
  return { customers: rows };
}

/**
 * حذف عميل نهائيًا — للمالك فقط، وفقط لو مفيش أي حجز مسجل عليه.
 * عشان ما نضيعش سجل مالي، لازم تمسح حجوزاته الأول.
 */
function api_deleteCustomer(payload, user) {
  var id = String(payload.id || '');
  if (!id) throw appError_('VALIDATION', 'رقم العميل مطلوب');
  if (String(payload.confirm || '') !== 'DELETE') throw appError_('VALIDATION', 'تأكيد الحذف النهائي مطلوب');
  return withLock_(function () {
    var rows = readRows_('customers');
    var c = null;
    for (var i = 0; i < rows.length; i++) if (String(rows[i].id) === id) { c = rows[i]; break; }
    if (!c) throw appError_('NOT_FOUND', 'العميل غير موجود');
    var live = readRows_('bookings').filter(function (b) { return String(b.customerId) === id; });
    if (live.length) throw appError_('VALIDATION', 'فيه ' + live.length + ' حجز مسجل على العميل ده — امسح الحجوزات الأول');
    deleteRow_('customers', c._row);
    logAction_(user.username, 'حذف عميل نهائي', 'customer', id, String(c.name || '') + ' — ' + String(c.phone || ''));
    return { ok: true, id: id };
  });
}





/* ==================================================================
   Series.gs — السلاسل الأسبوعية الثابتة
   ================================================================== */
/* ============================ السلاسل الأسبوعية ============================ */

function seriesRowById_(id) {
  return readRows_('series').filter(function (x) { return String(x.id) === String(id); })[0] || null;
}

function seriesSkipped_(s) {
  return String(s.skippedDates || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}

/** تواريخ السلسلة: كل ٧ أيام من البداية لحد تاريخ النهاية أو عدد الأسابيع أو حد أقصى */
function seriesDates_(startDate, weeks, endDate, limit) {
  var out = [];
  var d = startDate;
  var guard = 0;
  while (guard++ < 400) {
    if (endDate && d > endDate) break;
    if (limit && d > limit) break;
    out.push(d);
    if (!endDate && weeks && out.length >= weeks) break;
    d = addDays_(d, 7);
  }
  return out;
}

/**
 * تحقق من مدخلات السلسلة.
 * openEnded = سلسلة مستمرة من غير تاريخ نهاية (زي الملعب اللي عنده ساعات ثابتة على طول).
 */
function validateSeriesInput_(payload) {
  var startDate = String(payload.startDate || payload.date || '');
  if (!isDateStr_(startDate)) throw appError_('VALIDATION', 'تاريخ أول حجز غير صحيح');
  var endDate = String(payload.endDate || '');
  var weeks = num_(payload.weeks, 0);
  var openEnded = truthy_(payload.openEnded) || (!endDate && !weeks);

  if (endDate && !isDateStr_(endDate)) throw appError_('VALIDATION', 'تاريخ نهاية السلسلة غير صحيح');

  if (openEnded) {
    var win = seriesDates_(startDate, SERIES_WINDOW_WEEKS, '', '');
    return { startDate: startDate, endDate: '', dates: win, openEnded: true, weeks: 0 };
  }
  if (endDate && endDate < startDate) throw appError_('VALIDATION', 'تاريخ نهاية السلسلة قبل تاريخ البداية');
  if (!endDate) {
    if (weeks < 2) throw appError_('VALIDATION', 'السلسلة المحدودة لازم أسبوعين على الأقل');
    if (weeks > SERIES_MAX_WEEKS) throw appError_('VALIDATION', 'أقصى عدد أسابيع ' + SERIES_MAX_WEEKS);
  }
  var dates = seriesDates_(startDate, weeks, endDate, '');
  if (dates.length < 2) throw appError_('VALIDATION', 'السلسلة لازم تكون أسبوعين على الأقل');
  if (dates.length > SERIES_MAX_WEEKS) throw appError_('VALIDATION', 'أقصى عدد أسابيع ' + SERIES_MAX_WEEKS);
  return { startDate: startDate, endDate: dates[dates.length - 1], dates: dates, openEnded: false, weeks: dates.length };
}

/** يقيّم كل أسبوع: متاح؟ سعره كام؟ وليه متعارض؟ — بدون أي حفظ */
function evaluateSeries_(dates, from, to, discount, map) {
  var rows = [];
  var sMin = toMin_(from), eMin = toMin_(to);
  dates.forEach(function (d) {
    var base = dayNumber_(d) * 1440;
    var s = base + sMin;
    var e = base + eMin;
    if (eMin <= sMin) e += 1440;
    var item = { date: d, weekday: DAY_NAMES[weekdayOf_(d)], available: true, reason: '', total: 0, rate: 0 };
    try {
      assertNoConflict_(d, s, e, null);
      if (!settingBool_(map, 'allow_outside_hours', false) && !insideWorkingHours_(d, s, e)) {
        item.available = false;
        item.reason = 'خارج ساعات العمل';
      }
    } catch (err) {
      item.available = false;
      item.reason = err.message;
    }
    try {
      var q = quote_(d, sMin, eMin, discount);
      item.total = q.total;
      item.rate = q.rate;
    } catch (e2) {}
    rows.push(item);
  });
  return rows;
}

/** معاينة السلسلة قبل الحفظ */
function api_checkSeries(payload, user) {
  var v = validateSeriesInput_(payload);
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  if (!isTimeStr_(from) || !isTimeStr_(to)) throw appError_('VALIDATION', 'وقت السلسلة غير صحيح');
  if (toMin_(from) === toMin_(to)) throw appError_('VALIDATION', 'وقت البداية والنهاية متساويان');
  var map = settingsMap_();
  var rows = evaluateSeries_(v.dates, from, to, payload.discount, map);
  var conflicts = rows.filter(function (r) { return !r.available; });
  var total = 0;
  rows.forEach(function (r) { if (r.available) total = round2_(total + r.total); });
  return {
    startDate: v.startDate, endDate: v.endDate, openEnded: v.openEnded,
    weekday: DAY_NAMES[weekdayOf_(v.startDate)],
    dates: rows, weeks: rows.length, conflicts: conflicts.length,
    availableWeeks: rows.length - conflicts.length, total: total,
    currency: map.currency || 'جنيه'
  };
}

function seriesView_(s) {
  return {
    id: s.id, customerName: s.customerName, phone: String(s.phone || ''), team: String(s.team || ''),
    weekday: String(s.weekday || ''), from: String(s.from || ''), to: String(s.to || ''),
    startDate: cellToDate_(s.startDate), endDate: cellToDate_(s.endDate),
    openEnded: truthy_(s.openEnded), weeks: num_(s.weeks), createdCount: num_(s.createdCount),
    windowEnd: cellToDate_(s.windowEnd), stoppedFrom: cellToDate_(s.stoppedFrom),
    total: num_(s.total), paid: num_(s.paid),
    status: String(s.status || ''), notes: String(s.notes || ''), createdAt: String(s.createdAt || '')
  };
}

/**
 * إنشاء سلسلة أسبوعية.
 * - سلسلة مستمرة: بنولّد نافذة ١٢ أسبوع قدام بس، والتجديد تلقائي بعد كده.
 * - لو فيه أسابيع متعارضة و skipConflicts مش مطلوب: مفيش أي حفظ، ويرجع قائمة التعارضات.
 * - كل أسبوع حجز مستقل برقمه ومدفوعاته، ومربوط بمعرّف السلسلة.
 * - العربون يُسجَّل على أول أسبوع فقط (عشان ما نسجّلش فلوس ما استلمهاش).
 */
function api_createSeries(payload, user) {
  var v = validateSeriesInput_(payload);
  var requestId = String(payload.requestId || '').trim();
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  var base = validateBookingInput_({
    date: v.startDate, from: from, to: to,
    customerName: payload.customerName, phone: payload.phone
  });
  var skip = truthy_(payload.skipConflicts);

  return withLock_(function () {
    if (requestId) {
      var dup = readRows_('series').filter(function (x) { return String(x.requestId) === requestId; })[0];
      if (dup) {
        var existing = readRows_('bookings').filter(function (b) { return String(b.seriesId) === String(dup.id); });
        return { series: seriesView_(dup), bookings: existing.map(bookingView_), duplicate: true };
      }
    }

    var rows = evaluateSeries_(v.dates, from, to, payload.discount, base.map);
    var problems = rows.filter(function (r) { return !r.available; });
    if (problems.length && !skip) {
      return {
        needsDecision: true, dates: rows, conflicts: problems, weeks: rows.length,
        openEnded: v.openEnded,
        message: 'فيه ' + problems.length + ' أسبوع متعارض من ' + rows.length
      };
    }
    var toCreate = rows.filter(function (r) { return r.available; });
    if (!toCreate.length) throw appError_('CONFLICT', 'كل أسابيع السلسلة متعارضة — مفيش أي حجز اتحفظ');

    var sid = id_('SR', 4);
    var count = toCreate.length;
    var totalSum = 0, paidSum = 0;
    var created = [];
    var skipped = [];
    rows.forEach(function (r) { if (!r.available) skipped.push(r.date); });

    toCreate.forEach(function (item, idx) {
      var weekNo = idx + 1;
      var wkRequestId = requestId ? requestId + '-w' + weekNo : '';
      var r = createBookingUnlocked_({
        date: item.date, from: from, to: to,
        customerName: base.name, phone: base.phone, team: payload.team,
        discount: payload.discount,
        deposit: idx === 0 ? payload.deposit : 0,
        payMethod: payload.payMethod, status: payload.status, notes: payload.notes,
        seriesId: sid, seriesWeek: weekNo, seriesCount: v.openEnded ? 0 : count
      }, validateBookingInput_({
        date: item.date, from: from, to: to,
        customerName: payload.customerName, phone: payload.phone
      }), user, wkRequestId);
      totalSum = round2_(totalSum + r.booking.total);
      paidSum = round2_(paidSum + r.booking.paid);
      created.push(r.booking);
    });

    var seriesRow = {
      id: sid, customerId: created[0].customerId, customerName: base.name, phone: base.phone,
      team: String(payload.team || ''), weekday: DAY_NAMES[weekdayOf_(v.startDate)],
      from: from, to: to, startDate: v.startDate,
      endDate: v.openEnded ? '' : toCreate[toCreate.length - 1].date,
      openEnded: v.openEnded ? 'TRUE' : 'FALSE',
      weeks: v.openEnded ? 0 : v.dates.length,
      createdCount: count,
      windowEnd: toCreate[toCreate.length - 1].date,
      lastExtended: today_(),
      stoppedFrom: '',
      skippedDates: skipped.join(','),
      total: totalSum, paid: paidSum,
      status: (!v.openEnded && count < v.dates.length) ? SERIES_STATUS.PARTIAL : SERIES_STATUS.ACTIVE,
      notes: String(payload.notes || ''), createdAt: nowStamp_(), createdBy: user.username,
      requestId: requestId
    };
    appendRow_('series', seriesRow);
    logAction_(user.username, 'إنشاء سلسلة أسبوعية', 'series', sid,
      base.name + ' — ' + v.startDate + ' — ' + count + ' أسبوع' + (v.openEnded ? ' (مستمرة)' : '') + ' — ' + totalSum);
    return { series: seriesView_(seriesRow), bookings: created };
  });
}

/**
 * تمديد نوافذ السلاسل النشطة لحد تاريخ معيّن (أو ١٢ أسبوع من النهارده).
 * تُنادى مع أي قراءة مهمة — مافيش حاجة تتولّد لمئة سنة.
 */
var SERIES_EXTENDING = false;

function ensureSeriesWindows_(targetDate) {
  if (SERIES_EXTENDING) return { extended: 0 };
  var today = today_();
  var target = (targetDate && isDateStr_(String(targetDate))) ? String(targetDate) : today;
  var desiredEnd = addDays_(today, SERIES_WINDOW_WEEKS * 7);
  if (target > desiredEnd) desiredEnd = addDays_(target, 14);
  var maxEnd = addDays_(today, SERIES_MAX_HORIZON_DAYS);
  if (desiredEnd > maxEnd) desiredEnd = maxEnd;

  var rows = readRows_('series').filter(function (s) {
    var st = String(s.status);
    if (st === SERIES_STATUS.CANCELLED || st === SERIES_STATUS.STOPPED) return false;
    var win = cellToDate_(s.windowEnd || '');
    return !win || win < desiredEnd;
  });
  if (!rows.length) return { extended: 0 };

  var count = 0;
  SERIES_EXTENDING = true;
  try {
    withLock_(function () {
      rows.forEach(function (s) {
        var fresh = seriesRowById_(s.id);
        if (!fresh) return;
        count += extendSeries_(fresh, desiredEnd);
      });
    });
  } finally {
    SERIES_EXTENDING = false;
  }
  return { extended: count };
}

/** يمدد سلسلة واحدة لحد desiredEnd ويرجع عدد الحجوزات اللي اتولدت */
function extendSeries_(s, desiredEnd) {
  var startDate = cellToDate_(s.startDate);
  if (!startDate) return 0;
  var from = String(s.from || '');
  var to = String(s.to || '');
  if (!isTimeStr_(from) || !isTimeStr_(to)) return 0;

  var limit = desiredEnd;
  var ed = cellToDate_(s.endDate || '');
  if (ed && ed < limit) limit = ed;
  var stop = cellToDate_(s.stoppedFrom || '');
  if (stop && addDays_(stop, -1) < limit) limit = addDays_(stop, -1);
  if (limit < startDate) return 0;

  var existing = {};
  readRows_('bookings').forEach(function (b) {
    if (String(b.seriesId) === String(s.id)) existing[cellToDate_(b.date)] = true;
  });
  var skipped = seriesSkipped_(s);
  var winEnd = cellToDate_(s.windowEnd || '');
  var todayStr = today_();

  var first = startDate;
  if (winEnd && winEnd >= startDate) {
    first = addDays_(winEnd, 7);
  } else if (todayStr > startDate) {
    var weeksPassed = Math.ceil((dayNumber_(todayStr) - dayNumber_(startDate)) / 7);
    first = addDays_(startDate, weeksPassed * 7);
  }
  if (first < startDate) first = startDate;

  var dates = seriesDates_(first, 0, limit, limit);
  var createdCount = 0;
  var newSkips = [];
  var weekNo = num_(s.createdCount, 0);

  dates.forEach(function (d) {
    if (d < startDate || d > limit) return;
    if (existing[d]) return;
    if (skipped.indexOf(d) !== -1) return;
    var base = dayNumber_(d) * 1440;
    var sMin = toMin_(from), eMin = toMin_(to);
    var a = base + sMin;
    var b = base + eMin;
    if (eMin <= sMin) b += 1440;
    try {
      assertNoConflict_(d, a, b, null, s.id);
    } catch (err) {
      newSkips.push(d);
      return;
    }
    weekNo++;
    createBookingUnlocked_({
      date: d, from: from, to: to,
      customerName: String(s.customerName), phone: String(s.phone), team: String(s.team || ''),
      deposit: 0, payMethod: '', status: ST.CONFIRMED, notes: String(s.notes || ''),
      seriesId: String(s.id), seriesWeek: weekNo, seriesCount: 0
    }, validateBookingInput_({
      date: d, from: from, to: to,
      customerName: String(s.customerName), phone: String(s.phone)
    }), { username: 'النظام (تجديد تلقائي)' }, '');
    createdCount++;
  });

  var prevWin = cellToDate_(s.windowEnd || '');
  var patch = {
    windowEnd: (!prevWin || limit > prevWin) ? limit : prevWin,
    lastExtended: nowStamp_(),
    createdCount: weekNo
  };
  if (newSkips.length) {
    var all = seriesSkipped_(s).concat(newSkips);
    patch.skippedDates = all.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).join(',');
  }
  updateRow_('series', s._row, patch);
  if (createdCount > 0) {
    logAction_('النظام', 'تجديد سلسلة أسبوعية', 'series', s.id, createdCount + ' حجز — لحد ' + limit);
  }
  return createdCount;
}

/** إيقاف السلسلة من تاريخ معيّن — الماضي يفضل زي ما هو، والمستقبل يتلغي */
function api_stopSeries(payload, user) {
  var seriesId = String(payload.seriesId || '');
  var fromDate = String(payload.fromDate || today_());
  var reason = String(payload.reason || '').trim();
  if (!seriesId) throw appError_('VALIDATION', 'معرّف السلسلة مطلوب');
  if (!isDateStr_(fromDate)) throw appError_('VALIDATION', 'تاريخ الإيقاف غير صحيح');
  if (!reason) throw appError_('VALIDATION', 'سبب الإيقاف مطلوب');

  return withLock_(function () {
    var s = seriesRowById_(seriesId);
    if (!s) throw appError_('NOT_FOUND', 'السلسلة غير موجودة');
    var rows = readRows_('bookings').filter(function (b) {
      return String(b.seriesId) === seriesId && cellToDate_(b.date) >= fromDate && String(b.status) !== ST.CANCELLED;
    });
    var customers = {};
    rows.forEach(function (b) {
      updateRow_('bookings', b._row, { status: ST.CANCELLED, cancelReason: reason, updatedAt: nowStamp_() });
      if (b.customerId) customers[b.customerId] = true;
    });
    Object.keys(customers).forEach(function (cid) { refreshCustomerStats_(cid); });

    var startDate = cellToDate_(s.startDate);
    var patch = {
      stoppedFrom: fromDate,
      status: (fromDate <= startDate) ? SERIES_STATUS.CANCELLED : SERIES_STATUS.STOPPED
    };
    var ed = cellToDate_(s.endDate || '');
    if (!ed || fromDate <= ed) patch.endDate = addDays_(fromDate, -1);
    updateRow_('series', s._row, patch);
    logAction_(user.username, 'إيقاف سلسلة أسبوعية', 'series', seriesId,
      'من ' + fromDate + ' — ' + reason + ' — ' + rows.length + ' حجز ملغي');
    return { cancelled: rows.length, fromDate: fromDate };
  });
}

/** إلغاء السلسلة كلها (بما فيها الحجوزات القائمة) */
function api_cancelSeries(payload, user) {
  var seriesId = String(payload.seriesId || '');
  var reason = String(payload.reason || '').trim();
  if (!seriesId) throw appError_('VALIDATION', 'معرّف السلسلة مطلوب');
  if (!reason) throw appError_('VALIDATION', 'سبب إلغاء السلسلة مطلوب');
  return withLock_(function () {
    var rows = readRows_('bookings').filter(function (b) {
      return String(b.seriesId) === seriesId && String(b.status) !== ST.CANCELLED;
    });
    if (!rows.length) throw appError_('NOT_FOUND', 'مفيش حجوزات قائمة في السلسلة دي');
    var customers = {};
    rows.forEach(function (b) {
      updateRow_('bookings', b._row, { status: ST.CANCELLED, cancelReason: reason, updatedAt: nowStamp_() });
      if (b.customerId) customers[b.customerId] = true;
    });
    Object.keys(customers).forEach(function (cid) { refreshCustomerStats_(cid); });
    var sRow = seriesRowById_(seriesId);
    if (sRow) updateRow_('series', sRow._row, { status: SERIES_STATUS.CANCELLED, stoppedFrom: today_() });
    logAction_(user.username, 'إلغاء سلسلة أسبوعية', 'series', seriesId, reason + ' — ' + rows.length + ' حجز');
    return { cancelled: rows.length };
  });
}

/** تفاصيل سلسلة: بياناتها + كل حجوزاتها */
function api_getSeries(payload, user) {
  var sRow = seriesRowById_(payload.seriesId);
  if (!sRow) throw appError_('NOT_FOUND', 'السلسلة غير موجودة');
  var rows = readRows_('bookings').filter(function (b) { return String(b.seriesId) === String(payload.seriesId); })
    .map(bookingView_)
    .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  return { series: seriesView_(sRow), bookings: rows };
}



/* ==================================================================
   Apology.gs — الاعتذار عن أسبوع
   ================================================================== */
/* ============================ الاعتذار عن أسبوع ============================ */

/**
 * «اعتذار» عن أسبوع من سلسلة: الفترة دي بس تتفتح لأي حد تاني، والسلسلة تكمّل عادي.
 * مختلف عن «لم يحضر» (الساعة تفضل لصاحبها) وعن «إلغاء» (الحجز يخلص خالص).
 */
function api_apologizeWeek(payload, user) {
  var id = String(payload.bookingId || payload.id || '');
  var note = String(payload.note || '').trim();
  if (!id) throw appError_('VALIDATION', 'معرّف الحجز مطلوب');
  return withLock_(function () {
    var b = getBookingOrThrow_(id);
    if (!b.seriesId) throw appError_('VALIDATION', 'الاعتذار متاح لحجوزات السلاسل الأسبوعية بس');
    var st = String(b.status);
    if (st === ST.APOLOGY) throw appError_('VALIDATION', 'الأسبوع ده معتذر عنه بالفعل');
    if (st === ST.CANCELLED) throw appError_('VALIDATION', 'الحجز ملغي');
    if (cellToDate_(b.date) < today_()) throw appError_('VALIDATION', 'ما ينفعش تعتذر عن أسبوع فات');

    updateRow_('bookings', b._row, {
      status: ST.APOLOGY,
      apologyAt: nowStamp_(),
      apologyBy: user.username,
      apologyNote: note,
      updatedAt: nowStamp_()
    });
    // التاريخ يتسجل كمتخطى في السلسلة عشان الفترة تبقى مفتوحة وقاعدة السلسلة ما تمنعهاش
    var sr = seriesRowById_(b.seriesId);
    if (sr) {
      var sk = seriesSkipped_(sr);
      var d = cellToDate_(b.date);
      if (sk.indexOf(d) === -1) {
        sk.push(d);
        updateRow_('series', sr._row, { skippedDates: sk.join(',') });
      }
    }
    refreshCustomerStats_(b.customerId);
    logAction_(user.username, 'اعتذار عن أسبوع', 'booking', id,
      b.no + ' — ' + cellToDate_(b.date) + ' — ' + (note || 'من غير ملاحظة'));
    return { booking: bookingView_(getBookingOrThrow_(id)) };
  });
}

/** إلغاء الاعتذار: الفترة ترجع لصاحب السلسلة (لو ما اتأجرتش لحد تاني) */
function api_undoApology(payload, user) {
  var id = String(payload.bookingId || payload.id || '');
  if (!id) throw appError_('VALIDATION', 'معرّف الحجز مطلوب');
  return withLock_(function () {
    var b = getBookingOrThrow_(id);
    if (String(b.status) !== ST.APOLOGY) throw appError_('VALIDATION', 'الحجز مش معتذر عنه');

    var iv = bookingInterval_(b);
    var rented = readRows_('bookings').filter(function (x) {
      if (String(x.id) === String(b.id)) return false;
      if (ACTIVE_STATUSES.indexOf(String(x.status)) === -1) return false;
      var ivx = bookingInterval_(x);
      return overlaps_(iv.start, iv.end, ivx.start, ivx.end);
    });
    if (rented.length) {
      throw appError_('VALIDATION', 'الفترة اتأجرت لحد تاني (' + rented[0].no + '). لازم تلغي حجزهم الأول لو عايز ترجّعها.');
    }

    updateRow_('bookings', b._row, {
      status: ST.CONFIRMED, apologyAt: '', apologyBy: '', apologyNote: '', updatedAt: nowStamp_()
    });
    var sr = seriesRowById_(b.seriesId);
    if (sr) {
      var sk = seriesSkipped_(sr).filter(function (d) { return d !== cellToDate_(b.date); });
      updateRow_('series', sr._row, { skippedDates: sk.join(',') });
    }
    refreshCustomerStats_(b.customerId);
    logAction_(user.username, 'إلغاء اعتذار', 'booking', id, b.no + ' — ' + cellToDate_(b.date));
    return { booking: bookingView_(getBookingOrThrow_(id)) };
  });
}

/** سجل اعتذارات سلسلة: مين اعتذر عن أنهي أسبوع، وهل الفترة اتأجرت */
function api_seriesApologies(payload, user) {
  var seriesId = String(payload.seriesId || '');
  var rows = readRows_('bookings').filter(function (b) {
    return String(b.seriesId) === seriesId && String(b.status) === ST.APOLOGY;
  });
  var out = rows.map(function (b) {
    var iv = bookingInterval_(b);
    var rented = readRows_('bookings').filter(function (x) {
      if (String(x.id) === String(b.id)) return false;
      if (ACTIVE_STATUSES.indexOf(String(x.status)) === -1) return false;
      var ivx = bookingInterval_(x);
      return overlaps_(iv.start, iv.end, ivx.start, ivx.end);
    }).map(function (x) { return { id: x.id, no: x.no, customerName: x.customerName }; });
    return {
      bookingId: b.id, no: b.no, date: cellToDate_(b.date),
      at: String(b.apologyAt || ''), by: String(b.apologyBy || ''), note: String(b.apologyNote || ''),
      rented: rented.length > 0, rentedBy: rented
    };
  }).sort(function (a, b2) { return a.date < b2.date ? -1 : 1; });
  return { apologies: out };
}



/* ==================================================================
   Finance.gs — المدفوعات والمصروفات
   ================================================================== */
/**
 * Finance.gs — المدفوعات والمصروفات.
 *
 * قواعد مالية ملزمة:
 * - المحصّل = مجموع عمليات الدفع المسجلة فعلًا (والاسترداد سالب). لا يُستنتج من حالة الحجز.
 * - تغيير حالة الحجز إلى «مؤكد» لا يعني أنه مدفوع.
 * - كل عملية دفع لها معرّف طلب (requestId) لمنع التكرار عند الضغط المتكرر أو إعادة المحاولة.
 * - إجمالي الحجز يُحسب على الخادم دائمًا، ولا يُقبل من المتصفح.
 */

function paymentsOfBooking_(bookingId) {
  return readRows_('payments').filter(function (p) { return String(p.bookingId) === String(bookingId); });
}

/** يعيد حساب المحصّل والمتبقي وحالة الدفع لحجز من سجل المدفوعات الفعلي */
function recalcBooking_(bookingId) {
  var b = getBookingOrThrow_(bookingId);
  var pays = paymentsOfBooking_(bookingId);
  var paid = 0;
  pays.forEach(function (p) { paid = round2_(paid + num_(p.amount)); });
  var total = num_(b.total);
  var patch = { paid: paid, remaining: round2_(total - paid), payState: payStateOf_(total, paid) };
  updateRow_('bookings', b._row, patch);
  return patch;
}

/** تسجيل عملية دفع أو استرداد */
function api_addPayment(payload, user) {
  var bookingId = String(payload.bookingId || '');
  var amount = round2_(num_(payload.amount, 0));
  var kind = String(payload.kind || PK.COLLECT);
  var requestId = String(payload.requestId || '').trim();
  var method = String(payload.method || '').trim();
  var note = String(payload.note || '').trim();

  if (!(amount > 0)) throw appError_('VALIDATION', 'المبلغ لازم يكون أكبر من صفر');
  if ([PK.DEPOSIT, PK.COLLECT, PK.REFUND].indexOf(kind) === -1) throw appError_('VALIDATION', 'نوع الدفعة غير صحيح');
  if (!method) throw appError_('VALIDATION', 'طريقة الدفع مطلوبة');

  return withLock_(function () {
    var b = getBookingOrThrow_(bookingId);

    if (requestId) {
      var dup = readRows_('payments').filter(function (p) { return String(p.requestId) === requestId; })[0];
      if (dup) {
        recalcBooking_(bookingId);
        return { duplicate: true, payment: { id: dup.id, amount: num_(dup.amount), kind: dup.kind }, booking: bookingView_(getBookingOrThrow_(bookingId)) };
      }
    }

    var total = num_(b.total);
    var currentPaid = 0;
    paymentsOfBooking_(bookingId).forEach(function (p) { currentPaid = round2_(currentPaid + num_(p.amount)); });

    var stored = amount;
    if (kind === PK.REFUND) {
      if (amount > currentPaid + 0.004) {
        throw appError_('VALIDATION', 'الاسترداد أكبر من المبلغ المحصّل فعلًا (' + currentPaid + ')');
      }
      stored = -amount;
    } else {
      var remaining = round2_(total - currentPaid);
      if (amount > remaining + 0.004) {
        throw appError_('VALIDATION', 'المبلغ أكبر من المتبقي على الحجز (' + remaining + ')');
      }
      if (String(b.status) === ST.CANCELLED && kind !== PK.REFUND) {
        throw appError_('VALIDATION', 'الحجز ملغي — التحصيل عليه ممنوع. سجّل استرداد بدلًا من ذلك.');
      }
    }

    var pid = id_('PAY', 5);
    appendRow_('payments', {
      id: pid, bookingId: bookingId, kind: kind, amount: stored, method: method,
      paidAt: nowStamp_(), note: note, by: user.username, requestId: requestId
    });
    var patch = recalcBooking_(bookingId);
    refreshCustomerStats_(b.customerId);
    logAction_(user.username, kind === PK.REFUND ? 'تسجيل استرداد' : 'تسجيل دفعة', 'payment', pid,
      b.no + ' — ' + stored + ' — ' + method + (note ? ' — ' + note : ''));
    return {
      payment: { id: pid, amount: stored, kind: kind },
      booking: bookingView_(getBookingOrThrow_(bookingId)),
      paid: patch.paid, remaining: patch.remaining, payState: patch.payState
    };
  });
}

/* ============================ المصروفات ============================ */

function api_addExpense(payload, user) {
  var dateStr = String(payload.date || today_());
  if (!isDateStr_(dateStr)) throw appError_('VALIDATION', 'تاريخ المصروف غير صحيح');
  var amount = round2_(num_(payload.amount, 0));
  if (!(amount > 0)) throw appError_('VALIDATION', 'مبلغ المصروف لازم يكون أكبر من صفر');
  var type = String(payload.type || '').trim();
  if (!type) throw appError_('VALIDATION', 'نوع المصروف مطلوب');
  var requestId = String(payload.requestId || '').trim();

  return withLock_(function () {
    if (requestId) {
      var dup = readRows_('expenses').filter(function (e) { return String(e.requestId) === requestId; })[0];
      if (dup) return { duplicate: true, id: dup.id };
    }
    var id = id_('EXP', 5);
    appendRow_('expenses', {
      id: id, date: dateStr, type: type, amount: amount,
      desc: String(payload.desc || ''), method: String(payload.method || 'نقدًا'),
      notes: String(payload.notes || ''), createdAt: nowStamp_(), by: user.username, requestId: requestId
    });
    logAction_(user.username, 'تسجيل مصروف', 'expense', id, type + ' — ' + amount + ' — ' + dateStr);
    return { id: id };
  });
}

function api_listExpenses(payload, user) {
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  var rows = readRows_('expenses').filter(function (e) {
    var d = cellToDate_(e.date);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }).map(function (e) {
    return {
      id: e.id, date: cellToDate_(e.date), type: String(e.type || ''), amount: num_(e.amount),
      desc: String(e.desc || ''), method: String(e.method || ''), notes: String(e.notes || ''),
      by: String(e.by || ''), createdAt: String(e.createdAt || '')
    };
  }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  var total = 0;
  rows.forEach(function (r) { total = round2_(total + r.amount); });
  return { expenses: rows, total: total };
}

function api_deleteExpense(payload, user) {
  var row = findRow_('expenses', 'id', payload.id);
  if (!row) throw appError_('NOT_FOUND', 'المصروف غير موجود');
  deleteRow_('expenses', row._row);
  logAction_(user.username, 'حذف مصروف', 'expense', payload.id, num_(row.amount) + ' — ' + row.type);
  return { ok: true };
}



/* ==================================================================
   Reports.gs — لوحة التحكم والتقارير
   ================================================================== */
/**
 * Reports.gs — لوحة التحكم والتقارير المالية والتشغيلية.
 *
 * مبدأ مالي: قيمة الحجوزات ≠ المبالغ المحصلة. كل رقم هنا مبني على العمليات المسجلة فعلًا،
 * والمبلغ نفسه لا يُحتسب مرتين (الاسترداد يُسجَّل سالبًا، والحجز الملغي لا يُحتسب إيرادًا).
 */

/** ساعات العمل المتاحة فعليًا في يوم (بعد استبعاد الإغلاقات) */
function availableHoursOn_(dateStr) {
  var ranges = workingRanges_(dateStr);
  var closures = closureIntervals_(dateStr);
  var minutes = 0;
  ranges.forEach(function (r) {
    var len = r.end - r.start;
    closures.forEach(function (c) {
      var os = Math.max(r.start, c.start);
      var oe = Math.min(r.end, c.end);
      if (oe > os) len -= (oe - os);
    });
    minutes += Math.max(0, len);
  });
  return minutes / 60;
}

function datesBetween_(from, to) {
  var out = [];
  var d = from;
  var guard = 0;
  while (d <= to && guard++ < 800) {
    out.push(d);
    d = addDays_(d, 1);
  }
  return out;
}

/** ملخص يوم واحد (يُستخدم في لوحة التحكم والتقارير والملخص) */
function summarizeDay_(dateStr) {
  var map = settingsMap_();
  var bookings = readRows_('bookings').filter(function (b) { return cellToDate_(b.date) === dateStr; });
  var payments = readRows_('payments').filter(function (p) { return String(p.paidAt).slice(0, 10) === dateStr; });
  var expenses = readRows_('expenses').filter(function (e) { return cellToDate_(e.date) === dateStr; });

  var gross = 0, tentative = 0, collected = 0, due = 0, cancelled = 0, cancelledValue = 0, minutes = 0, count = 0;
  var apology = 0;
  bookings.forEach(function (b) {
    if (String(b.status) === ST.CANCELLED) {
      cancelled++;
      cancelledValue = round2_(cancelledValue + num_(b.total));
      return;
    }
    if (String(b.status) === ST.APOLOGY) { apology++; return; }
    count++;
    minutes += num_(b.duration);
    if (String(b.status) === ST.TENTATIVE) tentative = round2_(tentative + num_(b.total));
    else gross = round2_(gross + num_(b.total));
    due = round2_(due + num_(b.remaining));
  });
  var cashIn = 0, refundsToday = 0;
  payments.forEach(function (p) {
    var amt = num_(p.amount);
    cashIn = round2_(cashIn + amt);
    if (amt < 0) refundsToday = round2_(refundsToday - amt);
  });
  // المحصّل على حجوزات اليوم (بغض النظر عن تاريخ التحصيل)
  var collectedOnBookings = 0;
  bookings.forEach(function (b) {
    // يشمل الحجوزات الملغاة: الفلوس دخلت فعلًا، والاسترداد يُسجَّل سالبًا في مكانه
    collectedOnBookings = round2_(collectedOnBookings + num_(b.paid));
  });
  var expenseTotal = 0;
  expenses.forEach(function (e) { expenseTotal = round2_(expenseTotal + num_(e.amount)); });
  var available = round2_(availableHoursOn_(dateStr));

  return {
    date: dateStr,
    bookings: count,
    cancelled: cancelled,
    apology: apology,
    cancelledValue: cancelledValue,
    hoursBooked: round2_(minutes / 60),
    hoursAvailable: available,
    occupancy: available > 0 ? Math.round((minutes / 60) / available * 100) : 0,
    gross: gross,
    tentative: tentative,
    collected: collectedOnBookings,
    cashIn: cashIn,
    refunds: refundsToday,
    due: due,
    expenses: expenseTotal,
    net: round2_(cashIn - expenseTotal),
    currency: map.currency || 'جنيه'
  };
}

/** لوحة التحكم: أرقام النهارده + أقرب الحجوزات + ملخص الشهر */
function api_dashboard(payload, user) {
  var dateStr = String(payload.date || today_());
  if (!isDateStr_(dateStr)) throw appError_('VALIDATION', 'تاريخ غير صحيح');
  var today = summarizeDay_(dateStr);
  var map = settingsMap_();

  // أقرب الحجوزات القادمة (من تاريخ اليوم ولمدة 14 يوم)
  var upcoming = readRows_('bookings').filter(function (b) {
    var d = cellToDate_(b.date);
    return d >= dateStr && d <= addDays_(dateStr, 14) && ACTIVE_STATUSES.indexOf(String(b.status)) !== -1;
  }).map(bookingView_).sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.fromRaw < b.fromRaw ? -1 : 1;
  }).slice(0, 6);

  // ملخص الشهر
  var monthStart = dateStr.slice(0, 8) + '01';
  var monthEnd = dateStr.slice(0, 8) + '31';
  var month = summarizeRange_(monthStart, monthEnd);

  return {
    today: today,
    upcoming: upcoming,
    month: month,
    configured: truthy_(map.configured),
    stadiumName: map.stadium_name || APP_NAME,
    currency: map.currency || 'جنيه',
    isOpenToday: workingRanges_(dateStr).length > 0,
    serverDate: today_(),
    version: APP_VERSION
  };
}

/** تجميع فترة كاملة */
function summarizeRange_(from, to) {
  var map = settingsMap_();
  var days = datesBetween_(from, to);
  var bookings = readRows_('bookings').filter(function (b) {
    var d = cellToDate_(b.date);
    return d >= from && d <= to;
  });
  var payments = readRows_('payments').filter(function (p) {
    var d = String(p.paidAt).slice(0, 10);
    return d >= from && d <= to;
  });
  var expenses = readRows_('expenses').filter(function (e) {
    var d = cellToDate_(e.date);
    return d >= from && d <= to;
  });

  var gross = 0, tentative = 0, due = 0, cancelled = 0, cancelledValue = 0, minutes = 0, count = 0, apology = 0;
  var byWeekday = {};
  var byHour = {};
  var byCustomer = {};
  var byDay = {};
  days.forEach(function (d) { byDay[d] = { date: d, bookings: 0, hours: 0, gross: 0, collected: 0, cashIn: 0, expenses: 0, net: 0 }; });

  bookings.forEach(function (b) {
    var d = cellToDate_(b.date);
    if (String(b.status) === ST.CANCELLED) {
      cancelled++;
      cancelledValue = round2_(cancelledValue + num_(b.total));
      return;
    }
    if (String(b.status) === ST.APOLOGY) { apology++; return; }
    count++;
    minutes += num_(b.duration);
    if (String(b.status) === ST.TENTATIVE) tentative = round2_(tentative + num_(b.total));
    else gross = round2_(gross + num_(b.total));
    due = round2_(due + num_(b.remaining));

    var wd = DAY_NAMES[weekdayOf_(d)];
    byWeekday[wd] = byWeekday[wd] || { day: wd, bookings: 0, hours: 0 };
    byWeekday[wd].bookings++;
    byWeekday[wd].hours = round2_(byWeekday[wd].hours + num_(b.duration) / 60);

    var hour = Math.floor(cellToMin_(b.from) / 60);
    var band = pad2_(hour) + ':00';
    byHour[band] = byHour[band] || { band: band, bookings: 0 };
    byHour[band].bookings++;

    var key = normalizePhone_(b.phone) || String(b.customerName);
    byCustomer[key] = byCustomer[key] || { name: b.customerName, phone: b.phone, bookings: 0, total: 0 };
    byCustomer[key].bookings++;
    byCustomer[key].total = round2_(byCustomer[key].total + num_(b.total));

    if (byDay[d]) {
      byDay[d].bookings++;
      byDay[d].hours = round2_(byDay[d].hours + num_(b.duration) / 60);
      if (String(b.status) !== ST.TENTATIVE) byDay[d].gross = round2_(byDay[d].gross + num_(b.total));
    }
  });

  var cashIn = 0, refunds = 0;
  payments.forEach(function (p) {
    var amt = num_(p.amount);
    cashIn = round2_(cashIn + amt);
    if (amt < 0) refunds = round2_(refunds - amt);
    var d = String(p.paidAt).slice(0, 10);
    if (byDay[d]) byDay[d].cashIn = round2_(byDay[d].cashIn + amt);
  });

  // المحصّل على حجوزات الفترة نفسها (بغض النظر عن تاريخ التحصيل)
  var collected = 0;
  bookings.forEach(function (b) {
    // المحصّل يشمل الحجوزات الملغاة (الفلوس دخلت)، والاسترداد سالب في سجل المدفوعات
    collected = round2_(collected + num_(b.paid));
    var d2 = cellToDate_(b.date);
    if (byDay[d2]) byDay[d2].collected = round2_(byDay[d2].collected + num_(b.paid));
  });

  var expenseTotal = 0;
  var byType = {};
  expenses.forEach(function (e) {
    var amt = num_(e.amount);
    expenseTotal = round2_(expenseTotal + amt);
    byType[e.type] = round2_((byType[e.type] || 0) + amt);
    var d = cellToDate_(e.date);
    if (byDay[d]) byDay[d].expenses = round2_(byDay[d].expenses + amt);
  });

  var hoursAvailable = 0;
  days.forEach(function (d) { hoursAvailable += availableHoursOn_(d); });
  hoursAvailable = round2_(hoursAvailable);

  Object.keys(byDay).forEach(function (d) {
    byDay[d].net = round2_((byDay[d].cashIn || 0) - byDay[d].expenses);
  });

  var typeList = Object.keys(byType).map(function (t) { return { type: t, amount: byType[t] }; })
    .sort(function (a, b) { return b.amount - a.amount; });

  return {
    from: from, to: to, days: days.length,
    bookings: count,
    cancelled: cancelled,
    apology: apology,
    cancelledValue: cancelledValue,
    hoursBooked: round2_(minutes / 60),
    hoursAvailable: hoursAvailable,
    occupancy: hoursAvailable > 0 ? Math.round((minutes / 60) / hoursAvailable * 100) : 0,
    gross: gross,
    tentative: tentative,
    collected: collected,
    cashIn: cashIn,
    refunds: refunds,
    due: due,
    expenses: expenseTotal,
    expenseByType: typeList,
    net: round2_(cashIn - expenseTotal),
    byWeekday: Object.keys(byWeekday).map(function (k) { return byWeekday[k]; }),
    byHour: Object.keys(byHour).map(function (k) { return byHour[k]; }).sort(function (a, b) { return a.band < b.band ? -1 : 1; }),
    topCustomers: Object.keys(byCustomer).map(function (k) { return byCustomer[k]; })
      .sort(function (a, b) { return b.total - a.total; }).slice(0, 10),
    daily: Object.keys(byDay).sort().map(function (k) { return byDay[k]; }),
    currency: map.currency || 'جنيه'
  };
}

function api_report(payload, user) {
  var from = String(payload.from || '');
  var to = String(payload.to || '');
  if (!isDateStr_(from) || !isDateStr_(to)) throw appError_('VALIDATION', 'حدد الفترة (من/إلى)');
  if (from > to) throw appError_('VALIDATION', 'تاريخ البداية بعد تاريخ النهاية');
  var rep = summarizeRange_(from, to);
  if (payload.refreshSummary) refreshSummarySheet_(from, to);
  return rep;
}

/** تقرير جاهز للفترات الشائعة */
function api_quickReport(payload, user) {
  var kind = String(payload.kind || 'day');
  var anchor = String(payload.date || today_());
  if (!isDateStr_(anchor)) throw appError_('VALIDATION', 'تاريخ غير صحيح');
  var from = anchor, to = anchor;
  if (kind === 'week') { from = addDays_(anchor, -6); to = anchor; }
  else if (kind === 'month') { from = anchor.slice(0, 8) + '01'; to = anchor.slice(0, 8) + '31'; }
  else if (kind === 'custom') { from = String(payload.from || anchor); to = String(payload.to || anchor); }
  if (!isDateStr_(from) || !isDateStr_(to)) throw appError_('VALIDATION', 'فترة غير صحيحة');
  return summarizeRange_(from, to);
}

/** يكتب/يحدّث ورقة «ملخص التقارير» — نسخة مقروءة في الشيت */
function refreshSummarySheet_(from, to) {
  var days = datesBetween_(from, to);
  var existing = readRows_('summary');
  var byDate = {};
  existing.forEach(function (r) { byDate[cellToDate_(r.date)] = r; });
  days.forEach(function (d) {
    var s = summarizeDay_(d);
    var obj = {
      date: d, bookings: s.bookings, hoursBooked: s.hoursBooked, hoursAvailable: s.hoursAvailable,
      gross: s.gross, collected: s.collected, due: s.due, cancelled: s.cancelled,
      expenses: s.expenses, net: s.net, updatedAt: nowStamp_()
    };
    if (byDate[d]) updateRow_('summary', byDate[d]._row, obj);
    else appendRow_('summary', obj);
  });
  return { updated: days.length };
}

function api_refreshSummary(payload, user) {
  var from = String(payload.from || today_());
  var to = String(payload.to || from);
  if (!isDateStr_(from) || !isDateStr_(to)) throw appError_('VALIDATION', 'فترة غير صحيحة');
  var r = refreshSummarySheet_(from, to);
  logAction_(user.username, 'تحديث ملخص التقارير', 'summary', '', from + ' → ' + to);
  return r;
}

/** سجل العمليات (للمالك فقط) */
function api_listLog(payload, user) {
  var limit = num_(payload.limit, 100);
  var rows = readRows_('log').map(function (l) {
    return { id: l.id, at: String(l.at || ''), user: String(l.user || ''), action: String(l.action || ''),
             entity: String(l.entity || ''), entityId: String(l.entityId || ''), details: String(l.details || '') };
  }).sort(function (a, b) { return a.at < b.at ? 1 : -1; }).slice(0, limit);
  return { log: rows };
}



/* ==================================================================
   Code.gs — نقطة الدخول وموجّه الطلبات
   ================================================================== */
/**
 * Code.gs — نقطة الدخول: خدمة صفحة التطبيق + موجّه الطلبات (API) + القائمة داخل الشيت.
 */

/**
 * نقطة الدخول:
 * - ?api=1 : جسر JSONP للواجهة المستضافة على GitHub Pages (نفس منطق api() بالظبط).
 * - غير كده: تحويل لصفحة التطبيق، أو عرض الواجهة لو الملف موجود جوه المشروع.
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.api === '1') return handleJsonp_(p);

  if (PAGES_URL) {
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>' + APP_NAME + '</title></head>' +
      '<body style="font-family:Tahoma;text-align:center;padding:40px">' +
      '<p>جارٍ التحويل إلى التطبيق…</p>' +
      '<script>location.replace(' + JSON.stringify(PAGES_URL) + ');</script>' +
      '<p><a href="' + PAGES_URL + '">افتح التطبيق</a></p></body></html>'
    ).setTitle(APP_NAME);
  }

  var t = HtmlService.createTemplateFromFile('Index');
  t.appName = APP_NAME;
  t.appSub = APP_SUB;
  t.version = APP_VERSION;
  return t.evaluate()
    .setTitle(APP_NAME + ' — ' + APP_SUB)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=5')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * POST: المسار الأساسي للواجهة المستضافة على GitHub Pages.
 * الواجهة تبعت body من نوع text/plain فيه JSON: {action, token, payload}
 * (text/plain مقصود عشان الطلب يبقى "simple request" وما يحصلش preflight/CORS).
 * كمان بندعم form-encoded والـJSONP كخطة بديلة.
 */
function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.api === '1') return handleJsonp_(p);

  var action = p.action || '';
  var token = p.token || '';
  var payload = {};
  if (p.payload) {
    try { payload = JSON.parse(p.payload); } catch (err) { payload = {}; }
  }

  var raw = (e && e.postData && e.postData.contents) || '';
  if (raw) {
    var body = null;
    try { body = JSON.parse(raw); } catch (err) { body = null; }
    if (body && typeof body === 'object') {
      if (body.action) action = String(body.action);
      if (body.token) token = String(body.token);
      if (body.payload && typeof body.payload === 'object') payload = body.payload;
    }
  }

  if (!action) return doGet(e);
  return jsonOut_(runApi_(action, token, payload));
}

/** ينفذ الطلب ويرجع الرد، وبيحوّل أي خطأ لرد JSON مفهوم */
function runApi_(action, token, payload) {
  try {
    return api(action, token, payload);
  } catch (err) {
    return fail_('ERROR', (err && err.message) || 'تعذر تنفيذ الطلب');
  }
}

/** رد JSON عادي */
function jsonOut_(result) {
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * جسر JSONP: يُرجع النتيجة داخل callback(...) بترميز JavaScript.
 * يُستخدم لأن متصفح الصفحة المستضافة على نطاق تاني ما يقدرش يقرأ رد Apps Script مباشرة.
 */
function handleJsonp_(p) {
  var action = p.action || '';
  var token = p.token || '';
  var callback = p.callback || '';
  var payload = {};
  if (p.payload) {
    try { payload = JSON.parse(p.payload); } catch (err) { payload = {}; }
  }
  var body = JSON.stringify(runApi_(action, token, payload));
  if (callback && /^[A-Za-z0-9_.]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + body + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

/** يضمّن ملف HTML داخل آخر (Styles.html / JavaScript.html) */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * موجّه الطلبات: كل عملية تمر من هنا، ويتم التحقق من الصلاحية على الخادم قبل التنفيذ.
 * الواجهة تنادي: google.script.run.api(action, token, payload)
 */
var API_ROUTES = {
  // عام
  login: { fn: api_login, auth: false },
  setup: { fn: api_setup, auth: false },
  publicSchedule: { fn: api_publicSchedule, auth: false },
  publicDays: { fn: api_publicDays, auth: false },

  // جلسة
  me: { fn: api_me },
  logout: { fn: api_logout },
  changePassword: { fn: api_changePassword },

  // إعدادات
  getSettings: { fn: api_getSettings },
  saveSettings: { fn: api_saveSettings, roles: [ROLES.OWNER] },
  saveHours: { fn: api_saveHours, roles: [ROLES.OWNER] },
  savePricing: { fn: api_savePricing, roles: [ROLES.OWNER] },
  deletePricing: { fn: api_deletePricing, roles: [ROLES.OWNER] },
  addClosure: { fn: api_addClosure },
  deleteClosure: { fn: api_deleteClosure },
  listClosures: { fn: api_listClosures },

  // حجوزات
  dashboard: { fn: api_dashboard },
  daySchedule: { fn: api_daySchedule },
  checkSlot: { fn: api_checkSlot },
  createBooking: { fn: api_createBooking },
  updateBooking: { fn: api_updateBooking },
  setBookingStatus: { fn: api_setBookingStatus },
  cancelBooking: { fn: api_cancelBooking },
  deleteBooking: { fn: api_deleteBooking, roles: [ROLES.OWNER] },
  getBooking: { fn: api_getBooking },
  listBookings: { fn: api_listBookings },
  checkSeries: { fn: api_checkSeries },
  createSeries: { fn: api_createSeries },
  cancelSeries: { fn: api_cancelSeries },
  stopSeries: { fn: api_stopSeries },
  apologizeWeek: { fn: api_apologizeWeek },
  undoApology: { fn: api_undoApology },
  seriesApologies: { fn: api_seriesApologies },
  getSeries: { fn: api_getSeries },
  listCustomers: { fn: api_listCustomers },
  deleteCustomer: { fn: api_deleteCustomer, roles: [ROLES.OWNER] },

  // مالية
  addPayment: { fn: api_addPayment },
  addExpense: { fn: api_addExpense },
  listExpenses: { fn: api_listExpenses },
  deleteExpense: { fn: api_deleteExpense, roles: [ROLES.OWNER] },

  // تقارير
  report: { fn: api_report },
  quickReport: { fn: api_quickReport },
  refreshSummary: { fn: api_refreshSummary },
  listLog: { fn: api_listLog, roles: [ROLES.OWNER] },

  // مستخدمون
  listUsers: { fn: api_listUsers, roles: [ROLES.OWNER] },
  saveUser: { fn: api_saveUser, roles: [ROLES.OWNER] },
  setUserActive: { fn: api_setUserActive, roles: [ROLES.OWNER] }
};

function api(action, token, payload) {
  var started = new Date().getTime();
  try {
    if (!action) return fail_('BAD_REQUEST', 'طلب غير صحيح');
    var route = API_ROUTES[action];
    if (!route) return fail_('UNKNOWN_ACTION', 'عملية غير معروفة');

    // التهيئة الأولى (setup) لازم تشتغل قبل ما يكون فيه مستخدمين
    if (action !== 'setup') {
      var ready = ensureSetup_();
      if (!ready.ok) return fail_('NOT_SETUP', ready.message);
    }

    payload = payload || {};
    var user = null;
    if (route.auth !== false) {
      user = requireAuth_(token, route.roles || null);
    }
    var data = route.fn(payload, user, token);
    return { ok: true, data: data === undefined ? {} : data, ms: new Date().getTime() - started };
  } catch (err) {
    var code = err && err.appCode ? err.appCode : 'ERROR';
    var message = (err && err.message) ? err.message : 'حدث خطأ غير متوقع';
    if (code === 'ERROR') {
      // خطأ غير متوقع: يُسجَّل للمالك، والواجهة ترى رسالة عامة بدون تفاصيل تقنية
      try { logAction_('system', 'خطأ', 'api', action, String(err && err.stack || err).slice(0, 400)); } catch (e) {}
      message = 'حدث خطأ غير متوقع. جرّب تاني، ولو تكرر راجع سجل العمليات.';
    }
    return fail_(code, message);
  }
}

function fail_(code, message) {
  return { ok: false, error: { code: code, message: message } };
}

/** يتأكد أن التهيئة اتعملت، ويوضح للمستخدم ماذا يفعل لو لم تُنفَّذ */
function ensureSetup_() {
  try {
    var ss = ss_();
    if (!ss) return { ok: false, message: 'لازم تفتح التطبيق من داخل جدول البيانات (Extensions ← Apps Script).' };
    if (!ss) return { ok: false, message: 'مفيش جدول بيانات متاح. لو المشروع مش مربوط بجدول، شغّل setSpreadsheetId مرة واحدة بمعرّف الجدول.' };
    var sh = ss.getSheetByName(SCHEMA.settings.sheet);
    if (!sh) return { ok: false, message: 'قاعدة البيانات لسه ما اتجهزتش. افتح محرر Apps Script وشغّل الدالة setupSystem مرة واحدة.' };
    if (readRows_('users').length === 0) {
      return { ok: false, message: 'مافيش مستخدمين. شغّل setupSystem من محرر Apps Script لإنشاء حساب صاحب الملعب.' };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, message: 'تعذر الوصول لجدول البيانات.' };
  }
}

/* ============================ القائمة داخل الشيت ============================ */

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('⚽ ملعب المليجي')
      .addItem('١) تهيئة النظام (مرة واحدة)', 'menuSetup')
      .addItem('٢) تشغيل الاختبارات', 'menuRunTests')
      .addItem('٣) مزامنة عدادات الأرقام', 'resyncCounters')
      .addItem('٤) تحديث ملخص آخر 30 يوم', 'menuRefreshSummary')
      .addToUi();
  } catch (e) {}
}

function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt('تهيئة النظام', 'اكتب كلمة مرور لصاحب الملعب (6 حروف أو أرقام على الأقل):', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var pw = resp.getResponseText();
  if (!pw || pw.length < 6) {
    ui.alert('كلمة المرور قصيرة. لازم 6 حروف أو أرقام على الأقل.');
    return;
  }
  var res = setupSystem(pw);
  ui.alert('تم تجهيز قاعدة البيانات.\nاسم المستخدم: owner\nكلمة المرور: اللي كتبتها الآن.');
}

function menuRefreshSummary() {
  var to = today_();
  var from = addDays_(to, -29);
  var r = refreshSummarySheet_(from, to);
  SpreadsheetApp.getUi().alert('تم تحديث ملخص ' + r.updated + ' يوم.');
}

function menuRunTests() {
  var r = runAllTests();
  SpreadsheetApp.getUi().alert('الاختبارات: نجح ' + r.passed + ' من ' + r.total + '.\nالتفاصيل في ورقة «نتائج_الاختبارات».');
}



/* ==================================================================
   Tests.gs — الاختبارات
   ================================================================== */
/**
 * Tests.gs — اختبارات فعلية تُنفَّذ على قاعدة بيانات اختبار منفصلة تمامًا عن بيانات الملعب.
 *
 * التشغيل من محرر Apps Script: runAllTests()
 * أو من قائمة الشيت: ⚽ ملعب المليجي ← تشغيل الاختبارات
 *
 * النتائج تُكتب في ورقة «نتائج_الاختبارات» داخل شيت الاختبار، ولا تُلمس بيانات الملعب.
 */

var TEST_OWNER = { id: 'USR-TEST', username: 'owner', name: 'صاحب الملعب', role: 'owner' };
var TEST_MANAGER = { id: 'USR-MGR', username: 'manager', name: 'مسؤول الحجوزات', role: 'manager' };

function assert_(cond, msg) {
  if (!cond) throw new Error('فشل: ' + msg);
}

function assertEq_(actual, expected, msg) {
  if (String(actual) !== String(expected)) {
    throw new Error('فشل: ' + msg + ' — المتوقع «' + expected + '» والفعلي «' + actual + '»');
  }
}

function assertClose_(actual, expected, msg, tol) {
  tol = tol || 0.011;
  if (Math.abs(Number(actual) - Number(expected)) > tol) {
    throw new Error('فشل: ' + msg + ' — المتوقع ' + expected + ' والفعلي ' + actual);
  }
}

function expectError_(fn, code, msg) {
  try {
    fn();
  } catch (e) {
    if (e.appCode !== code) throw new Error('فشل: ' + msg + ' — المتوقع خطأ ' + code + ' والفعلي ' + (e.appCode || e.message));
    return e;
  }
  throw new Error('فشل: ' + msg + ' — كان لازم يرفض العملية بخطأ ' + code);
}

/** تجهيز قاعدة بيانات اختبار نظيفة */
function setupTestDb_() {
  var ss = ss_();
  for (var key in SCHEMA) {
    if (!SCHEMA.hasOwnProperty(key)) continue;
    var sh = ss.getSheetByName(SCHEMA[key].sheet);
    if (sh) ss.deleteSheet(sh);
  }
  for (var k2 in SCHEMA) {
    if (!SCHEMA.hasOwnProperty(k2)) continue;
    initSheet_(k2, ss.insertSheet(SCHEMA[k2].sheet));
  }
  DEFAULT_SETTINGS.forEach(function (s) {
    appendRow_('settings', { key: s[0], value: s[1], desc: s[2] });
  });
  DEFAULT_HOURS.forEach(function (h) {
    appendRow_('hours', { day: h[0], open: h[1], from: h[2], to: h[3], note: h[4] });
  });
  createUser_('owner', 'test1234', 'صاحب الملعب', ROLES.OWNER);
  createUser_('manager', 'test1234', 'مسؤول الحجوزات', ROLES.MANAGER);
  PropertiesService.getScriptProperties().deleteProperty('seq_B');
  PropertiesService.getScriptProperties().deleteProperty('seq_PAY');
  PropertiesService.getScriptProperties().deleteProperty('seq_BK');
}

function setSetting_(key, value) {
  var row = readRows_('settings').filter(function (r) { return String(r.key) === key; })[0];
  if (row) updateRow_('settings', row._row, { value: String(value) });
  else appendRow_('settings', { key: key, value: String(value), desc: '' });
}

/**
 * قائمة الاختبارات — كل اختبار مستقل بتاريخه الخاص حتى لا تتداخل البيانات.
 */
function testCases_() {
  var ctx = {};

  return [
    {
      name: '١) إنشاء حجز صحيح وحفظه',
      fn: function () {
        var r = api_createBooking({
          date: '2026-12-20', from: '16:00', to: '17:00',
          customerName: 'فريق النصر', phone: '01000000001', team: 'النصر',
          requestId: 'req-t1'
        }, TEST_OWNER);
        ctx.b1 = r.booking;
        assert_(r.booking.id, 'الحجز لم يُنشأ');
        assertEq_(r.booking.duration, 60, 'المدة');
        assertClose_(r.booking.total, 200, 'الإجمالي بسعر تجريبي 200/ساعة');
        assertClose_(r.booking.remaining, 200, 'المتبقي');
        assertEq_(r.booking.status, ST.CONFIRMED, 'الحالة');
        assert_(/^B-2026-\d{4}$/.test(r.booking.no), 'رقم الحجز غير صحيح: ' + r.booking.no);
        assertEq_(readRows_('bookings').length, 1, 'عدد صفوف الحجوزات');
      }
    },
    {
      name: '٢) محاولة حجز نفس الفترة مرتين',
      fn: function () {
        var err = expectError_(function () {
          api_createBooking({
            date: '2026-12-20', from: '16:00', to: '17:00',
            customerName: 'فريق تاني', phone: '01000000002'
          }, TEST_OWNER);
        }, 'CONFLICT', 'حجز نفس الفترة');
        assert_(err.message.indexOf('B-2026') !== -1, 'رسالة التعارض لا تذكر رقم الحجز القائم');
        assertEq_(readRows_('bookings').length, 1, 'لم يُضف حجز مكرر');
      }
    },
    {
      name: '٣) محاولة حجز متداخل جزئيًا',
      fn: function () {
        expectError_(function () {
          api_createBooking({
            date: '2026-12-20', from: '16:30', to: '17:30',
            customerName: 'فريق ثالث', phone: '01000000003'
          }, TEST_OWNER);
        }, 'CONFLICT', 'تداخل جزئي');
      }
    },
    {
      name: '٤) حجز ساعتين متتاليتين وحساب السعر',
      fn: function () {
        var r = api_createBooking({
          date: '2026-12-20', from: '18:00', to: '20:00',
          customerName: 'فريق الرابع', phone: '01000000004', requestId: 'req-t4'
        }, TEST_OWNER);
        ctx.b4 = r.booking;
        assertEq_(r.booking.duration, 120, 'مدة ساعتين');
        assertClose_(r.booking.subtotal, 400, 'قيمة ساعتين');
      }
    },
    {
      name: '٥) تغيير موعد حجز إلى فترة مشغولة',
      fn: function () {
        expectError_(function () {
          api_updateBooking({ id: ctx.b4.id, from: '16:30', to: '18:30' }, TEST_OWNER);
        }, 'CONFLICT', 'نقل حجز فوق حجز قائم');
        // ونقل صحيح لفترة فاضية لازم ينجح
        var ok = api_updateBooking({ id: ctx.b4.id, from: '20:00', to: '22:00' }, TEST_OWNER);
        assertEq_(ok.booking.from, '20:00', 'النقل الصحيح');
      }
    },
    {
      name: '٦) إغلاق فترة للصيانة ومنع الحجز فيها',
      fn: function () {
        var c = api_addClosure({ date: '2026-12-20', from: '22:00', to: '23:00', reason: 'صيانة النجيلة' }, TEST_OWNER);
        expectError_(function () {
          api_createBooking({
            date: '2026-12-20', from: '22:00', to: '23:00',
            customerName: 'فريق خامس', phone: '01000000005'
          }, TEST_OWNER);
        }, 'CLOSED', 'حجز فترة مغلقة');
        // إغلاق فترة فيها حجز قائم مرفوض
        expectError_(function () {
          api_addClosure({ date: '2026-12-20', from: '16:00', to: '18:00', reason: 'صيانة' }, TEST_OWNER);
        }, 'CONFLICT', 'إغلاق فترة فيها حجوزات');
        api_deleteClosure({ id: c.id }, TEST_OWNER);
      }
    },
    {
      name: '٧) عربون ثم تحصيل المتبقي',
      fn: function () {
        var r = api_createBooking({
          date: '2026-12-21', from: '16:00', to: '18:00',
          customerName: 'فريق سادس', phone: '01000000006', deposit: 150, payMethod: 'نقدًا'
        }, TEST_OWNER);
        assertClose_(r.booking.paid, 150, 'العربون محصّل');
        assertClose_(r.booking.remaining, 250, 'المتبقي بعد العربون');
        assertEq_(r.booking.payState, PAY_STATE.PARTIAL, 'حالة الدفع جزئي');
        var p = api_addPayment({
          bookingId: r.booking.id, amount: 250, method: 'فودافون كاش', kind: PK.COLLECT, requestId: 'req-p7'
        }, TEST_OWNER);
        assertClose_(p.paid, 400, 'إجمالي المحصّل بعد السداد');
        assertClose_(p.remaining, 0, 'المتبقي صفر');
        assertEq_(p.payState, PAY_STATE.PAID, 'حالة الدفع كامل');
        assertEq_(readRows_('payments').filter(function (x) { return x.bookingId === r.booking.id; }).length, 2, 'عدد عمليات الدفع');
      }
    },
    {
      name: '٨) أكثر من عملية دفع على نفس الحجز + منع التحصيل الزائد',
      fn: function () {
        var r = api_createBooking({
          date: '2026-12-22', from: '16:00', to: '18:00',
          customerName: 'فريق سابع', phone: '01000000007'
        }, TEST_OWNER);
        api_addPayment({ bookingId: r.booking.id, amount: 100, method: 'نقدًا', kind: PK.COLLECT, requestId: 'req-p8a' }, TEST_OWNER);
        var p2 = api_addPayment({ bookingId: r.booking.id, amount: 150, method: 'تحويل إلكتروني', kind: PK.COLLECT, requestId: 'req-p8b' }, TEST_OWNER);
        assertClose_(p2.paid, 250, 'مجموع الدفعتين');
        assertClose_(p2.remaining, 150, 'المتبقي بعد دفعتين');
        expectError_(function () {
          api_addPayment({ bookingId: r.booking.id, amount: 500, method: 'نقدًا', kind: PK.COLLECT }, TEST_OWNER);
        }, 'VALIDATION', 'تحصيل أكبر من المتبقي');
        var refund = api_addPayment({ bookingId: r.booking.id, amount: 50, method: 'نقدًا', kind: PK.REFUND, requestId: 'req-p8c' }, TEST_OWNER);
        assertClose_(refund.paid, 200, 'المحصّل بعد الاسترداد');
        expectError_(function () {
          api_addPayment({ bookingId: r.booking.id, amount: 900, method: 'نقدًا', kind: PK.REFUND }, TEST_OWNER);
        }, 'VALIDATION', 'استرداد أكبر من المحصّل');
      }
    },
    {
      name: '٩) إلغاء حجز والتحقق من التقارير المالية',
      fn: function () {
        var r = api_createBooking({
          date: '2026-12-23', from: '16:00', to: '17:00',
          customerName: 'فريق تاسع', phone: '01000000008', deposit: 50
        }, TEST_OWNER);
        api_addPayment({ bookingId: r.booking.id, amount: 150, method: 'نقدًا', kind: PK.COLLECT, requestId: 'req-p9' }, TEST_OWNER);
        api_cancelBooking({ id: r.booking.id, reason: 'ظروف الفريق' }, TEST_OWNER);
        var rep = api_report({ from: '2026-12-23', to: '2026-12-23' }, TEST_OWNER);
        assertEq_(rep.cancelled, 1, 'عدد الملغي');
        assertClose_(rep.gross, 0, 'قيمة الحجوزات المؤكدة بعد الإلغاء');
        assertClose_(rep.collected, 200, 'المحصّل على حجوزات الفترة قبل الإلغاء');
        assertClose_(rep.cashIn, 0, 'النقد الداخل في يوم 23 نفسه (الدفع اتسجل بتاريخ تاني)');
        assertClose_(rep.due, 0, 'لا متبقي على حجز ملغي');
        // الحجز الملغي لا يقبل تحصيلًا جديدًا
        expectError_(function () {
          api_addPayment({ bookingId: r.booking.id, amount: 10, method: 'نقدًا', kind: PK.COLLECT }, TEST_OWNER);
        }, 'VALIDATION', 'تحصيل على حجز ملغي');
        // ولا يشغل الفترة: حجز جديد في نفس الوقت لازم ينجح
        var again = api_createBooking({
          date: '2026-12-23', from: '16:00', to: '17:00',
          customerName: 'فريق عاشر', phone: '01000000009'
        }, TEST_OWNER);
        assert_(again.booking.id, 'الفترة لم تتحرر بعد الإلغاء');
        // استرداد العربون بعد الإلغاء مسموح
        var rf = api_addPayment({ bookingId: r.booking.id, amount: 200, method: 'نقدًا', kind: PK.REFUND, requestId: 'req-p9r' }, TEST_OWNER);
        assertClose_(rf.paid, 0, 'بعد رد المبلغ كاملًا');
        var rep2 = api_report({ from: '2026-12-23', to: '2026-12-23' }, TEST_OWNER);
        assertClose_(rep2.collected, 0, 'المحصّل على الحجز بعد رد المبلغ');
      }
    },
    {
      name: '١٠) إضافة مصروف والتحقق من صافي التدفق النقدي',
      fn: function () {
        api_addExpense({ date: '2026-12-23', type: 'كهرباء', amount: 120, desc: 'فاتورة النور', requestId: 'req-e10' }, TEST_OWNER);
        var rep = api_report({ from: '2026-12-23', to: '2026-12-23' }, TEST_OWNER);
        assertClose_(rep.expenses, 120, 'المصروفات');
        assertClose_(rep.net, rep.cashIn - 120, 'صافي التدفق = النقد الداخل - المصروفات');
        // إعادة نفس الطلب لا تُسجّل مصروفًا مكررًا
        api_addExpense({ date: '2026-12-23', type: 'كهرباء', amount: 120, desc: 'فاتورة النور', requestId: 'req-e10' }, TEST_OWNER);
        var rep2 = api_report({ from: '2026-12-23', to: '2026-12-23' }, TEST_OWNER);
        assertClose_(rep2.expenses, 120, 'لا تكرار للمصروف');
      }
    },
    {
      name: '١١) الحجز العابر لمنتصف الليل والتعارض في اليوم التالي',
      fn: function () {
        setSetting_('allow_overnight', 'true');
        setSetting_('allow_outside_hours', 'true');
        var r = api_createBooking({
          date: '2026-12-24', from: '23:00', to: '01:00',
          customerName: 'فريق ليلي', phone: '01000000010'
        }, TEST_OWNER);
        assertEq_(r.booking.duration, 120, 'مدة الحجز العابر');
        expectError_(function () {
          api_createBooking({
            date: '2026-12-25', from: '00:30', to: '01:30',
            customerName: 'فريق صباحي', phone: '01000000011'
          }, TEST_OWNER);
        }, 'CONFLICT', 'تعارض مع الحجز العابر في اليوم التالي');
        var ok = api_createBooking({
          date: '2026-12-25', from: '01:30', to: '02:30',
          customerName: 'فريق صباحي', phone: '01000000011'
        }, TEST_OWNER);
        assert_(ok.booking.id, 'الفترة بعد انتهاء الحجز العابر لازم تكون متاحة');
        setSetting_('allow_overnight', 'false');
        setSetting_('allow_outside_hours', 'false');
      }
    },
    {
      name: '١٢) منع الحجز خارج ساعات العمل',
      fn: function () {
        expectError_(function () {
          api_createBooking({
            date: '2026-12-26', from: '09:00', to: '10:00',
            customerName: 'فريق بدري', phone: '01000000012'
          }, TEST_OWNER);
        }, 'CLOSED', 'حجز قبل ساعات العمل');
      }
    },
    {
      name: '١٣) الصلاحيات: منع الوصول غير المصرح به',
      fn: function () {
        var noToken = api('getSettings', null, {});
        assertEq_(noToken.ok, false, 'طلب بدون رمز');
        assertEq_(noToken.error.code, 'UNAUTHENTICATED', 'كود الخطأ بدون رمز');

        var badLogin = api('login', null, { username: 'owner', password: 'غلط' });
        assertEq_(badLogin.ok, false, 'دخول بكلمة مرور خاطئة');

        var login = api('login', null, { username: 'owner', password: 'test1234' });
        assert_(login.ok, 'دخول صحيح: ' + JSON.stringify(login.error || {}));
        var token = login.data.token;
        var settings = api('getSettings', token, {});
        assert_(settings.ok, 'قراءة الإعدادات برمز صحيح');

        var mgrLogin = api('login', null, { username: 'manager', password: 'test1234' });
        var mgrToken = mgrLogin.data.token;
        var forbidden = api('saveSettings', mgrToken, { settings: { default_rate: '999' } });
        assertEq_(forbidden.ok, false, 'مسؤول الحجوزات لا يعدّل الإعدادات');
        assertEq_(forbidden.error.code, 'FORBIDDEN', 'كود منع الصلاحية');

        var mgrAllowed = api('createBooking', mgrToken, {
          date: '2026-12-27', from: '16:00', to: '17:00', customerName: 'حجز المسؤول', phone: '01000000013'
        });
        assert_(mgrAllowed.ok, 'مسؤول الحجوزات يقدر ينشئ حجز');

        var out = api('logout', token, {});
        assert_(out.ok, 'تسجيل الخروج');
        var afterLogout = api('getSettings', token, {});
        assertEq_(afterLogout.error.code, 'UNAUTHENTICATED', 'الرمز بعد الخروج لا يعمل');
      }
    },
    {
      name: '١٤) الضغط المتكرر / إعادة المحاولة لا تُنشئ سجلات مكررة',
      fn: function () {
        var before = readRows_('bookings').length;
        var payload = {
          date: '2026-12-28', from: '16:00', to: '17:00',
          customerName: 'فريق مكرر', phone: '01000000014', requestId: 'req-t14'
        };
        var a = api_createBooking(payload, TEST_OWNER);
        var b = api_createBooking(payload, TEST_OWNER);
        assertEq_(a.booking.id, b.booking.id, 'نفس الحجز عند إعادة نفس الطلب');
        assertEq_(readRows_('bookings').length, before + 1, 'صف واحد فقط أُضيف');

        var payBefore = readRows_('payments').length;
        var p1 = api_addPayment({ bookingId: a.booking.id, amount: 50, method: 'نقدًا', kind: PK.COLLECT, requestId: 'req-t14p' }, TEST_OWNER);
        var p2 = api_addPayment({ bookingId: a.booking.id, amount: 50, method: 'نقدًا', kind: PK.COLLECT, requestId: 'req-t14p' }, TEST_OWNER);
        assertEq_(readRows_('payments').length, payBefore + 1, 'دفعة واحدة فقط');
        assertClose_(p2.booking.paid, 50, 'المحصّل لم يتضاعف');
        assert_(p2.duplicate === true, 'الطلب الثاني اتعرّف كتكرار');
      }
    },
    {
      name: '١٥) دقة الحسابات: خصم، عربون أكبر من الإجمالي، بيانات ناقصة',
      fn: function () {
        var q = quote_('2026-12-29', toMin_('16:00'), toMin_('18:00'), 50);
        assertClose_(q.subtotal, 400, 'قيمة ساعتين');
        assertClose_(q.total, 350, 'بعد خصم 50');
        expectError_(function () {
          quote_('2026-12-29', toMin_('16:00'), toMin_('17:00'), 999);
        }, 'VALIDATION', 'خصم أكبر من القيمة');
        expectError_(function () {
          api_createBooking({ date: '2026-12-29', from: '16:00', to: '17:00', customerName: '', phone: '0100' }, TEST_OWNER);
        }, 'VALIDATION', 'بيانات ناقصة');
        expectError_(function () {
          api_createBooking({ date: '2026-12-29', from: '16:00', to: '17:00', customerName: 'x', phone: '01000000015', deposit: 9999 }, TEST_OWNER);
        }, 'VALIDATION', 'عربون أكبر من الإجمالي');
        var r = api_createBooking({
          date: '2026-12-29', from: '16:00', to: '17:00', customerName: 'عميل مكرر', phone: '01000000016'
        }, TEST_OWNER);
        var r2 = api_createBooking({
          date: '2026-12-29', from: '18:00', to: '19:00', customerName: 'عميل مكرر', phone: '01000000016'
        }, TEST_OWNER);
        assertEq_(r.booking.customerId, r2.booking.customerId, 'العميل لا يتكرر بنفس الرقم');
        var cust = readRows_('customers').filter(function (c) { return c.id === r.booking.customerId; })[0];
        assertEq_(cust.bookingsCount, 2, 'عدد حجوزات العميل');
      }
    },
    {
      name: '١٦) جدول اليوم: تمييز المتاح والمحجوز والمغلق',
      fn: function () {
        var s = api_daySchedule({ date: '2026-12-20' }, TEST_OWNER);
        assert_(s.slots.length > 0, 'جدول اليوم فاضي');
        var booked = s.slots.filter(function (x) { return x.status === 'محجوز'; }).length;
        assert_(booked > 0, 'لا توجد فترات محجوزة في الجدول');
        var avail = s.slots.filter(function (x) { return x.status === 'متاح'; }).length;
        assert_(avail > 0, 'لا توجد فترات متاحة في الجدول');
        assertClose_(s.summary.hoursAvailable, 8, 'ساعات العمل المتاحة (15:00–23:00)');
      }
    },
    {
      name: '١٨) فترتين منفصلتين في نفس اليوم (فتحة عصر وفتحة مساء)',
      fn: function () {
        var date = '2026-12-30';
        var wd = weekdayOf_(date);
        var rows = readRows_('hours').filter(function (h) { return num_(h.day, -1) === wd; });
        for (var i = rows.length - 1; i >= 0; i--) deleteRow_('hours', rows[i]._row);
        appendRow_('hours', { day: wd, open: 'TRUE', from: '16:00', to: '18:00', note: '' });
        appendRow_('hours', { day: wd, open: 'TRUE', from: '21:00', to: '23:00', note: '' });
        var a = api_createBooking({ date: date, from: '16:00', to: '17:00', customerName: 'فترة أولى', phone: '01000000020' }, TEST_OWNER);
        assert_(a.booking.id, 'حجز في الفترة الأولى');
        var b = api_createBooking({ date: date, from: '21:00', to: '22:00', customerName: 'فترة تانية', phone: '01000000021' }, TEST_OWNER);
        assert_(b.booking.id, 'حجز في الفترة التانية');
        expectError_(function () {
          api_createBooking({ date: date, from: '18:30', to: '19:30', customerName: 'بين الفترتين', phone: '01000000022' }, TEST_OWNER);
        }, 'CLOSED', 'حجز في الوقت المقفول بين الفترتين');
        var sch = api_daySchedule({ date: date }, TEST_OWNER);
        assertEq_(sch.slots.length, 4, 'عدد الفترات المعروضة (٢ + ٢)');
        assertClose_(sch.summary.hoursAvailable, 4, 'ساعات العمل المتاحة');
      }
    },
    {
      name: '١٧) ملخص لوحة التحكم والتقارير',
      fn: function () {
        var d = api_dashboard({ date: '2026-12-20' }, TEST_OWNER);
        assert_(d.today.bookings >= 2, 'عدد حجوزات اليوم في اللوحة');
        assertClose_(d.today.gross, 600, 'قيمة حجوزات 20 ديسمبر (200 + 400)');
        var rep = api_report({ from: '2026-12-20', to: '2026-12-22' }, TEST_OWNER);
        assert_(rep.days === 3, 'عدد أيام التقرير');
        assert_(rep.hoursAvailable > 0, 'ساعات متاحة في التقرير');
        assert_(rep.occupancy >= 0 && rep.occupancy <= 100, 'نسبة الإشغال منطقية');
        assert_(rep.daily.length === 3, 'سلسلة الأيام');
      }
    },
    {
      name: '١٩) سلسلة أسبوعية محدودة: ٤ أسابيع كل واحد حجز مستقل',
      fn: function () {
        var r = api_createSeries({
          startDate: '2027-01-05', from: '16:00', to: '17:00', weeks: 4,
          customerName: 'فريق السلسلة', phone: '01000000030', team: 'السلسلة',
          deposit: 100, requestId: 'req-s19'
        }, TEST_OWNER);
        ctx.series = r.series;
        assertEq_(r.bookings.length, 4, 'عدد حجوزات السلسلة');
        var dates = r.bookings.map(function (b) { return b.date; }).sort();
        assertEq_(dates.join(','), '2027-01-05,2027-01-12,2027-01-19,2027-01-26', 'تواريخ الأسابيع');
        var ids = {};
        r.bookings.forEach(function (b) {
          assert_(b.seriesId, 'الحجز مش مربوط بسلسلة');
          assertEq_(b.seriesId, r.series.id, 'نفس معرّف السلسلة');
          ids[b.no] = true;
        });
        assertEq_(Object.keys(ids).length, 4, 'أرقام حجز فريدة لكل أسبوع');
        assertClose_(r.bookings[0].paid, 100, 'العربون على أول أسبوع');
        assertClose_(r.bookings[1].paid, 0, 'مفيش عربون على الأسبوع التاني');
        assertClose_(r.series.total, 800, 'إجمالي السلسلة');
        assertEq_(r.series.openEnded, false, 'سلسلة محدودة');
        assertEq_(r.series.createdCount, 4, 'عدد المنشأ');
      }
    },
    {
      name: '٢٠) تعارض في أسبوع واحد: قرار قبل الحفظ، وبعدين إنشاء الأسابيع الفاضية',
      fn: function () {
        api_createBooking({
          date: '2027-02-09', from: '16:00', to: '17:00',
          customerName: 'عميل تاني', phone: '01000000031'
        }, TEST_OWNER);
        var check = api_checkSeries({ startDate: '2027-02-02', from: '16:00', to: '17:00', weeks: 4 }, TEST_OWNER);
        assertEq_(check.conflicts, 1, 'أسبوع واحد متعارض');
        assertEq_(check.availableWeeks, 3, '٣ أسابيع متاحة');

        var before = readRows_('bookings').length;
        var dec = api_createSeries({
          startDate: '2027-02-02', from: '16:00', to: '17:00', weeks: 4,
          customerName: 'فريق التعارض', phone: '01000000032'
        }, TEST_OWNER);
        assertEq_(dec.needsDecision, true, 'النظام لازم يسأل قبل الحفظ');
        assertEq_(dec.conflicts.length, 1, 'قائمة التعارضات');
        assertEq_(readRows_('bookings').length, before, 'مافيش أي حجز اتحفظ قبل القرار');

        var r = api_createSeries({
          startDate: '2027-02-02', from: '16:00', to: '17:00', weeks: 4,
          customerName: 'فريق التعارض', phone: '01000000032', skipConflicts: true, requestId: 'req-s20'
        }, TEST_OWNER);
        assertEq_(r.bookings.length, 3, 'اتنشأ الأسابيع الفاضية بس');
        assertEq_(r.series.status, SERIES_STATUS.PARTIAL, 'حالة السلسلة: منشأة جزئيًا');
        ctx.series20 = r.series;
      }
    },
    {
      name: '٢١) إلغاء أسبوع واحد من السلسلة بدون المساس بالباقي',
      fn: function () {
        var list = api_getSeries({ seriesId: ctx.series.id }, TEST_OWNER);
        var week3 = list.bookings.filter(function (b) { return b.date === '2027-01-19'; })[0];
        api_cancelBooking({ id: week3.id, reason: 'سفر الفريق' }, TEST_OWNER);
        var after = api_getSeries({ seriesId: ctx.series.id }, TEST_OWNER);
        var cancelled = after.bookings.filter(function (b) { return b.status === ST.CANCELLED; });
        var active = after.bookings.filter(function (b) { return b.status !== ST.CANCELLED; });
        assertEq_(cancelled.length, 1, 'أسبوع واحد ملغي');
        assertEq_(active.length, 3, 'باقي الأسابيع زي ما هي');
        var ok = api_createBooking({
          date: '2027-01-19', from: '16:00', to: '17:00',
          customerName: 'حجز بديل', phone: '01000000033'
        }, TEST_OWNER);
        assert_(ok.booking.id, 'الفترة اتحررت بعد إلغاء الأسبوع');
      }
    },
    {
      name: '٢٢) إلغاء السلسلة كلها',
      fn: function () {
        var res = api_cancelSeries({ seriesId: ctx.series.id, reason: 'العميل ساب الملعب' }, TEST_OWNER);
        assert_(res.cancelled >= 3, 'عدد الحجوزات الملغاة');
        var after = api_getSeries({ seriesId: ctx.series.id }, TEST_OWNER);
        var active = after.bookings.filter(function (b) { return b.status !== ST.CANCELLED; });
        assertEq_(active.length, 0, 'مفيش حجوزات قائمة في السلسلة');
        assertEq_(after.series.status, SERIES_STATUS.CANCELLED, 'حالة السلسلة ملغاة');
        var ok = api_createBooking({
          date: '2027-01-26', from: '16:00', to: '17:00',
          customerName: 'حجز بعد الإلغاء', phone: '01000000034'
        }, TEST_OWNER);
        assert_(ok.booking.id, 'الفترة اتحررت بعد إلغاء السلسلة');
      }
    },
    {
      name: '٢٣) الضغط المتكرر لا ينشئ سلسلتين',
      fn: function () {
        var payload = {
          startDate: '2027-01-06', from: '21:00', to: '22:00', weeks: 3,
          customerName: 'فريق التكرار', phone: '01000000035', requestId: 'req-s23'
        };
        var a = api_createSeries(payload, TEST_OWNER);
        var b = api_createSeries(payload, TEST_OWNER);
        assertEq_(a.series.id, b.series.id, 'نفس السلسلة');
        assertEq_(readRows_('series').filter(function (x) { return x.requestId === 'req-s23'; }).length, 1, 'سلسلة واحدة بس');
        assertEq_(readRows_('bookings').filter(function (x) { return x.seriesId === a.series.id; }).length, 3, '٣ حجوزات بس');
      }
    },
    {
      name: '٢٤) سلسلة مستمرة من غير تاريخ نهاية + التجديد التلقائي',
      fn: function () {
        var r = api_createSeries({
          startDate: '2027-03-02', from: '20:00', to: '21:00', openEnded: true,
          customerName: 'فريق الثابت', phone: '01000000036', team: 'الثابت', requestId: 'req-s24'
        }, TEST_OWNER);
        ctx.series24 = r.series;
        assertEq_(r.series.openEnded, true, 'سلسلة مستمرة');
        assertEq_(r.series.endDate, '', 'مفيش تاريخ نهاية');
        assertEq_(r.bookings.length, SERIES_WINDOW_WEEKS, 'بتتولد نافذة بس مش ١٠٠ سنة');

        var before = readRows_('bookings').filter(function (x) { return x.seriesId === r.series.id; }).length;
        ensureSeriesWindows_('2027-06-15');
        var after = readRows_('bookings').filter(function (x) { return x.seriesId === r.series.id; }).length;
        assert_(after > before, 'التجديد التلقائي ولّد أسابيع زيادة (' + before + ' ← ' + after + ')');

        var newDate = addDays_('2027-06-15', ((weekdayOf_('2027-03-02') - weekdayOf_('2027-06-15')) + 7) % 7);
        var check = api_checkSlot({ date: newDate, from: '20:00', to: '21:00' }, TEST_OWNER);
        assertEq_(check.available, false, 'الفترة محجوزة بالثابت الأسبوعي');
        expectError_(function () {
          api_createBooking({ date: newDate, from: '20:30', to: '21:30', customerName: 'حد تاني', phone: '01000000037' }, TEST_OWNER);
        }, 'CONFLICT', 'منع التعارض مع السلسلة المستمرة');
      }
    },
    {
      name: '٢٥) إيقاف السلسلة من تاريخ: الماضي يفضل والمستقبل يتلغي',
      fn: function () {
        var res = api_stopSeries({ seriesId: ctx.series24.id, fromDate: '2027-04-01', reason: 'الفريق ساب الساعة' }, TEST_OWNER);
        assert_(res.cancelled > 0, 'عدد الملغي من تاريخ الإيقاف');
        var all = api_getSeries({ seriesId: ctx.series24.id }, TEST_OWNER).bookings;
        var past = all.filter(function (b) { return b.date < '2027-04-01'; });
        var future = all.filter(function (b) { return b.date >= '2027-04-01'; });
        assert_(past.length > 0, 'فيه أسابيع سابقة محفوظة');
        past.forEach(function (b) { assert_(b.status !== ST.CANCELLED, 'الماضي ما اتلغاش: ' + b.date); });
        future.forEach(function (b) { assertEq_(b.status, ST.CANCELLED, 'المستقبل ملغي: ' + b.date); });
        assertEq_(api_getSeries({ seriesId: ctx.series24.id }, TEST_OWNER).series.status, SERIES_STATUS.STOPPED, 'حالة السلسلة موقوفة');

        var free = api_createBooking({
          date: '2027-04-06', from: '20:00', to: '21:00',
          customerName: 'حجز بعد الإيقاف', phone: '01000000038'
        }, TEST_OWNER);
        assert_(free.booking.id, 'الفترة اتحررت بعد الإيقاف');
      }
    },
    {
      name: '٢٧) اعتذار عن أسبوع واحد يفتح الفترة دي بس',
      fn: function () {
        var r = api_createSeries({
          startDate: '2027-05-04', from: '18:00', to: '19:00', weeks: 4,
          customerName: 'فريق الاعتذار', phone: '01000000041', team: 'الاعتذار', requestId: 'req-s27'
        }, TEST_OWNER);
        ctx.series27 = r.series;
        var week2 = api_getSeries({ seriesId: r.series.id }, TEST_OWNER).bookings
          .filter(function (b) { return b.date === '2027-05-11'; })[0];

        api_apologizeWeek({ bookingId: week2.id, note: 'سفر' }, TEST_OWNER);
        var after = api_getSeries({ seriesId: r.series.id }, TEST_OWNER).bookings;
        var ap = after.filter(function (b) { return b.date === '2027-05-11'; })[0];
        assertEq_(ap.status, ST.APOLOGY, 'حالة الأسبوع: اعتذار');
        assert_(ap.apologyAt, 'وقت الاعتذار متسجل');
        assertEq_(ap.apologyBy, TEST_OWNER.username, 'مين اعتذر');
        after.forEach(function (b) {
          if (b.date !== '2027-05-11') assert_(b.status !== ST.APOLOGY, 'باقي الأسابيع زي ما هي: ' + b.date);
        });

        var chk = api_checkSlot({ date: '2027-05-11', from: '18:00', to: '19:00' }, TEST_OWNER);
        assertEq_(chk.available, true, 'الفترة اتحررت بعد الاعتذار');
        var sch = api_daySchedule({ date: '2027-05-11' }, TEST_OWNER);
        var slot = sch.slots.filter(function (x) { return x.from === '18:00'; })[0];
        assertEq_(slot.status, 'اعتذار', 'شكل الفترة في جدول المواعيد');

        var rep = api_report({ from: '2027-05-11', to: '2027-05-11' }, TEST_OWNER);
        assertEq_(rep.apology, 1, 'التقرير بيفصل الاعتذار');
        assertClose_(rep.gross, 0, 'الاعتذار مش إيراد');
      }
    },
    {
      name: '٢٨) تأجير الفترة المعتذر عنها لحد تاني والسلسلة تكمّل',
      fn: function () {
        var rented = api_createBooking({
          date: '2027-05-11', from: '18:00', to: '19:00',
          customerName: 'عميل بديل', phone: '01000000042'
        }, TEST_OWNER);
        assert_(rented.booking.id, 'الفترة اتأجرت لعميل تاني');

        // السلسلة مكمّلة: الأسبوع اللي بعده لسه باسم الفريق وممنوع على غيرهم
        var list = api_getSeries({ seriesId: ctx.series27.id }, TEST_OWNER).bookings;
        var week3 = list.filter(function (b) { return b.date === '2027-05-18'; })[0];
        assertEq_(week3.status, ST.CONFIRMED, 'الأسبوع اللي بعده زي ما هو');
        expectError_(function () {
          api_createBooking({ date: '2027-05-18', from: '18:00', to: '19:00', customerName: 'حد تاني', phone: '01000000043' }, TEST_OWNER);
        }, 'CONFLICT', 'أسبوع السلسلة محمي');

        var aps = api_seriesApologies({ seriesId: ctx.series27.id }, TEST_OWNER).apologies;
        assertEq_(aps.length, 1, 'اعتذار واحد مسجل');
        assertEq_(aps[0].rented, true, 'الفترة اتأجرت');
        assertEq_(aps[0].rentedBy[0].customerName, 'عميل بديل', 'مين أخد الفترة');
      }
    },
    {
      name: '٢٩) إلغاء الاعتذار: مرفوض لو الفترة اتأجرت، ومقبول بعد إلغاء حجز البديل',
      fn: function () {
        var list = api_getSeries({ seriesId: ctx.series27.id }, TEST_OWNER).bookings;
        var ap = list.filter(function (b) { return b.date === '2027-05-11'; })[0];
        expectError_(function () {
          api_undoApology({ bookingId: ap.id }, TEST_OWNER);
        }, 'VALIDATION', 'ما ينفعش ترجّع الفترة وهي متأجرة');

        var repl = api_listBookings({ from: '2027-05-11', to: '2027-05-11', query: 'عميل بديل' }, TEST_OWNER).bookings[0];
        api_cancelBooking({ id: repl.id, reason: 'اعتذروا هم كمان' }, TEST_OWNER);

        var undo = api_undoApology({ bookingId: ap.id }, TEST_OWNER);
        assertEq_(undo.booking.status, ST.CONFIRMED, 'الفترة رجعت لصاحب السلسلة');
        assertEq_(undo.booking.apologyAt, '', 'بيانات الاعتذار اتشالت');
        expectError_(function () {
          api_createBooking({ date: '2027-05-11', from: '18:00', to: '19:00', customerName: 'حد تالت', phone: '01000000044' }, TEST_OWNER);
        }, 'CONFLICT', 'بعد إلغاء الاعتذار الفترة اتقفلت تاني');
      }
    },
    {
      name: '٣٠) أسبوع مش معتذر عنه ما يتفتحش، والاعتذار لغير السلسلة مرفوض',
      fn: function () {
        expectError_(function () {
          api_createBooking({ date: '2027-05-25', from: '18:00', to: '19:00', customerName: 'حد رابع', phone: '01000000045' }, TEST_OWNER);
        }, 'CONFLICT', 'أسبوع عادي في السلسلة محمي');
        var single = api_createBooking({
          date: '2027-06-01', from: '18:00', to: '19:00',
          customerName: 'حجز مفرد', phone: '01000000046'
        }, TEST_OWNER);
        expectError_(function () {
          api_apologizeWeek({ bookingId: single.booking.id }, TEST_OWNER);
        }, 'VALIDATION', 'الاعتذار لغير السلسلة');
      }
    },
    {
      name: '٢٦) «لم يحضر» ما بتحررش الساعة',
      fn: function () {
        var b = api_createBooking({
          date: '2027-02-09', from: '18:00', to: '19:00',
          customerName: 'فريق الغياب', phone: '01000000039'
        }, TEST_OWNER);
        api_setBookingStatus({ id: b.booking.id, status: ST.NOSHOW }, TEST_OWNER);
        expectError_(function () {
          api_createBooking({ date: '2027-02-09', from: '18:00', to: '19:00', customerName: 'حد تاني', phone: '01000000040' }, TEST_OWNER);
        }, 'CONFLICT', 'الفترة تفضل محجوزة بعد عدم الحضور');
        var sch = api_daySchedule({ date: '2027-02-09' }, TEST_OWNER);
        var slot = sch.slots.filter(function (x) { return x.from === '18:00'; })[0];
        assertEq_(slot.status, 'لم يحضر', 'حالة الفترة في الجدول');
      }
    }
  ];
}

/**
 * تشغيل كل الاختبارات على شيت اختبار منفصل.
 * لا يلمس شيت الملعب الحقيقي.
 */
function runAllTests() {
  var prevOverride = DB_SS_OVERRIDE;
  var testSs = SpreadsheetApp.create('ملعب المليجي — بيانات الاختبار ' + nowStamp_());
  DB_SS_OVERRIDE = testSs;
  var results = [];
  var passed = 0;
  try {
    setupTestDb_();
    var cases = testCases_();
    for (var i = 0; i < cases.length; i++) {
      var t = cases[i];
      try {
        t.fn();
        results.push({ n: i + 1, scenario: t.name, result: 'ناجح', details: '', at: nowStamp_() });
        passed++;
      } catch (e) {
        results.push({ n: i + 1, scenario: t.name, result: 'فاشل', details: String(e && e.message || e), at: nowStamp_() });
      }
    }
    // كتابة النتائج داخل شيت الاختبار
    var sh = testSs.getSheetByName(SCHEMA.tests.sheet) || testSs.insertSheet(SCHEMA.tests.sheet);
    if (sh.getLastRow() < 1) initSheet_('tests', sh);
    results.forEach(function (r) { appendRow_('tests', r); });
    Logger.log('نتيجة الاختبارات: ' + passed + '/' + results.length);
    results.forEach(function (r) { Logger.log(r.result + ' — ' + r.scenario + (r.details ? ' — ' + r.details : '')); });
  } finally {
    DB_SS_OVERRIDE = prevOverride;
  }
  return { total: results.length, passed: passed, results: results, testSheetUrl: testSs.getUrl ? testSs.getUrl() : '' };
}

/* ==================================================================
   الصفحة العامة للمواعيد — بدون تسجيل دخول
   ------------------------------------------------------------------
   بترجّع الساعات الفاضية والمحجوزة والمغلقة فقط.
   ممنوع تمامًا ترجّع أي اسم عميل أو رقم أو سعر أو مبلغ أو بيانات داخلية.
   ================================================================== */

var PUBLIC_MAX_DAYS = 31;

/** حالة الساعة بشكل عام آمن للعرض العام */
function publicSlotState_(slot) {
  if (slot.status === 'مغلق') return 'closed';
  if (slot.booking) return 'booked';
  return 'free';
}

/** رقم تواصل للواتساب بالصيغة الدولية (20xxxxxxxxxx) */
function publicPhone_(v) {
  var s = String(v || '').replace(/[^\d+]/g, '');
  if (/^01\d{9}$/.test(s)) return '20' + s.slice(1);
  if (/^\+/.test(s)) return s.slice(1);
  return s;
}

/** مواعيد يوم واحد: الساعات بحالتها فقط */
function api_publicSchedule(payload) {
  payload = payload || {};
  var dateStr = String(payload.date || today_());
  if (!isDateStr_(dateStr)) throw appError_('VALIDATION', 'تاريخ غير صحيح');
  if (dateStr < today_()) throw appError_('VALIDATION', 'التاريخ قديم');
  var map = settingsMap_();
  var day = buildDaySchedule_(dateStr);
  var slots = [];
  for (var i = 0; i < day.slots.length; i++) {
    slots.push({ from: day.slots[i].from, to: day.slots[i].to, state: publicSlotState_(day.slots[i]) });
  }
  return {
    date: day.date,
    dayName: day.dayName,
    stadium: map.stadium_name || APP_NAME,
    phone: publicPhone_(map.phone || ''),
    slotMinutes: day.slotMinutes,
    isOpen: day.isOpen,
    ranges: day.ranges,
    slots: slots,
    today: today_()
  };
}

/**
 * ملخص عدة أيام (لشريط الأيام): عدد الساعات الفاضية والمحجوزة لكل يوم.
 * حساب خفيف بدون تسعير وبدون أي بيانات عملاء — عشان يفضل سريع على صفحة عامة.
 */
function api_publicDays(payload) {
  payload = payload || {};
  var from = String(payload.from || today_());
  if (!isDateStr_(from)) throw appError_('VALIDATION', 'تاريخ غير صحيح');
  if (from < today_()) from = today_();
  var n = Math.round(num_(payload.days || 14));
  if (!(n >= 1)) n = 14;
  if (n > PUBLIC_MAX_DAYS) n = PUBLIC_MAX_DAYS;

  var map = settingsMap_();
  var slotLen = settingNum_(map, 'default_slot_minutes', 60);
  var step = settingNum_(map, 'slot_step_minutes', slotLen);
  if (step < 5) step = slotLen;

  var last = addDays_(from, n - 1);
  try { ensureSeriesWindows_(last); } catch (e) {}

  var active = readRows_('bookings').filter(function (b) {
    return ACTIVE_STATUSES.indexOf(String(b.status)) !== -1;
  });
  var ivs = [];
  for (var b = 0; b < active.length; b++) {
    try { ivs.push(bookingInterval_(active[b])); } catch (e) {}
  }

  var out = [];
  for (var i = 0; i < n; i++) {
    var d = addDays_(from, i);
    var ranges = workingRanges_(d);
    var closures = closureIntervals_(d);
    var free = 0, booked = 0, closed = 0;
    for (var r = 0; r < ranges.length; r++) {
      for (var t = ranges[r].start; t + slotLen <= ranges[r].end; t += step) {
        var s = t, e = t + slotLen;
        var isClosed = false, isBooked = false;
        for (var c = 0; c < closures.length; c++) {
          if (overlaps_(s, e, closures[c].start, closures[c].end)) { isClosed = true; break; }
        }
        if (!isClosed) {
          for (var k = 0; k < ivs.length; k++) {
            if (overlaps_(s, e, ivs[k].start, ivs[k].end)) { isBooked = true; break; }
          }
        }
        if (isClosed) closed++;
        else if (isBooked) booked++;
        else free++;
      }
    }
    out.push({ date: d, dayName: DAY_NAMES[weekdayOf_(d)], isOpen: ranges.length > 0, free: free, booked: booked, closed: closed, total: free + booked + closed });
  }
  return { from: from, days: out, today: today_() };
}
