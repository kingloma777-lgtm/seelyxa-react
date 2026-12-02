#!/usr/bin/env node
/**
 * Regenerates docs/GLOBAL-SETTINGS-CONTROLS.md from twilight.json.
 *
 * The control column is derived the same way `controlOf()` in
 * app/components/dev/settingsStudioFields.ts derives it, and
 * tests/settings/settings-controls-doc.test.ts fails if the two ever disagree —
 * so the inventory cannot quietly describe a panel that no longer exists.
 *
 *   node scripts/audit-setting-controls.cjs
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'twilight.json'), 'utf8'));
const rows = (manifest.settings || []).filter((row) => row.type !== 'static' && row.id);

const isVideo = (row) => row.type === 'string' && row.format === 'url' && /video/i.test(`${row.id} ${row.label || ''}`);

function control(row) {
  if (row.type === 'boolean') return 'switch';
  if (row.type === 'items') return 'select';
  if (row.type === 'number') {
    return typeof row.minimum === 'number' && typeof row.maximum === 'number' ? 'range' : 'number';
  }
  if (row.type === 'collection') return 'collection';
  if (row.type === 'string' && row.format === 'color') return 'color';
  if (row.type === 'string' && row.format === 'image') return 'image';
  if (isVideo(row)) return 'video';
  return 'text';
}

const LABEL = {
  select: 'قائمة منسدلة',
  color: 'منتقي لون',
  switch: 'مفتاح تبديل',
  range: 'منزلق + حقل رقمي',
  number: 'حقل رقمي',
  image: 'رافع صورة',
  video: 'حقل رابط + معاينة',
  collection: 'محرر قائمة',
  text: 'حقل نصّي',
};

/** What the studio actually rendered before this round. */
const BEFORE = {
  select: 'حقل نصّي حر + سطر «القيم المعروفة»',
  color: 'منتقي لون',
  switch: 'مفتاح + مربع نص true/false',
  range: 'حقل رقمي',
  number: 'حقل رقمي',
  image: 'رافع صورة',
  video: 'حقل رابط + معاينة',
  collection: 'محرر قائمة',
  text: 'حقل نصّي',
};

const CHANGED = { select: true, switch: true, range: true };

const unitOf = (id) => {
  if (/angle$/.test(id)) return '°';
  if (/opacity$/.test(id)) return '%';
  if (/lines$/.test(id)) return 'سطر';
  if (/(radius|width|height|gap|size|scale|blur|padding|offset|ring|pad_[xy])$/.test(id)) return 'px';
  return undefined;
};

const defaultOf = (row) => {
  if (row.type === 'boolean') return row.value === true;
  if (row.type === 'items') {
    const selected = Array.isArray(row.selected) ? row.selected[0] : row.selected;
    if (selected && typeof selected === 'object') return selected.value;
    return row.value;
  }
  if (row.type === 'collection') return Array.isArray(row.value) ? `${row.value.length} عنصر` : '—';
  if (row.type === 'number') return row.value;
  return row.value === '' || row.value === undefined ? '(فارغ)' : row.value;
};

const cell = (value) => {
  const text = String(value ?? '—').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return text.length > 150 ? `${text.slice(0, 147)}…` : text;
};

const optionsOf = (row) => {
  if (row.type !== 'items') return '—';
  const list = (row.options || []).map((option) => `${option.value} ← ${option.label}`);
  return list.join('<br>') || '—';
};

const globals = rows.filter((row) => String(row.id).startsWith('global_'));
const rest = rows.filter((row) => !String(row.id).startsWith('global_'));

const counts = {};
for (const row of rows) counts[control(row)] = (counts[control(row)] || 0) + 1;

const changed = rows.filter((row) => CHANGED[control(row)]);

const out = [];
out.push('# أنواع حقول الإعدادات — جرد ومطابقة');
out.push('');
out.push('> يُولَّد هذا الملف آليًا من `twilight.json` بـ`node scripts/audit-setting-controls.cjs`.');
out.push('> أي يد تغيّر `type`/`format`/`minimum`/`maximum` في الملف تُغيّر هذا الجرد معها،');
out.push('> واختبار `tests/settings/settings-controls-doc.test.ts` يسقط إذا تباعد الاثنان.');
out.push('');
out.push('## الخلاصة');
out.push('');
out.push(`| البند | العدد |`);
out.push(`|---|---|`);
out.push(`| إعدادات حقيقية في الثيم | ${rows.length} |`);
out.push(`| منها إعدادات عامة (\`global_*\`) | ${globals.length} |`);
out.push(`| حقول تغيّر ودجتها في هذه الجولة | ${changed.length} |`);
out.push('');
out.push('| نوع الحقل | العدد | ما يستقبله |');
out.push('|---|---|---|');
const KIND_NOTE = {
  select: 'قيمة من مجموعة مغلقة يعرّفها الملف',
  color: 'لون CSS',
  switch: 'صحيح/خطأ',
  range: 'عدد داخل حدّين معلنين',
  number: 'عدد حر',
  image: 'رابط صورة',
  video: 'رابط فيديو',
  collection: 'مصفوفة عناصر',
  text: 'نص حر',
};
for (const kind of Object.keys(KIND_NOTE)) {
  if (!counts[kind]) continue;
  out.push(`| ${LABEL[kind]} | ${counts[kind]} | ${KIND_NOTE[kind]} |`);
}
out.push('');
out.push('## قاعدة التصنيف');
out.push('');
out.push('```');
out.push('boolean                       → مفتاح تبديل');
out.push('items                         → قائمة منسدلة (الخيارات من الملف حصرًا)');
out.push('number + minimum + maximum    → منزلق + حقل رقمي + وحدة');
out.push('number بلا حدّين               → حقل رقمي');
out.push('string:color                  → منتقي لون');
out.push('string:image                  → رافع صورة');
out.push('string:url + اسم فيه video     → حقل رابط + معاينة');
out.push('collection                    → محرر قائمة');
out.push('string:text                   → حقل نصّي');
out.push('```');
out.push('');
out.push('## ١. الإعدادات العامة الـ٦١');
out.push('');
out.push('| # | المعرّف | الاسم | ما يفعله | نوع القيمة | الحقل قبل | الحقل بعد | الخيارات المسموحة | الافتراضي | الحالة |');
out.push('|---|---|---|---|---|---|---|---|---|---|');

globals.forEach((row, index) => {
  const kind = control(row);
  const unit = kind === 'range' || kind === 'number' ? unitOf(row.id) : undefined;
  const valueType =
    row.type === 'items'
      ? 'اختيار واحد'
      : row.type === 'boolean'
        ? 'منطقي'
        : row.type === 'number'
          ? `عدد${unit ? ` (${unit})` : ''}${typeof row.minimum === 'number' ? ` ${row.minimum}–${row.maximum}` : ''}`
          : row.format === 'color'
            ? 'لون'
            : row.format === 'image'
              ? 'صورة'
              : row.format === 'url'
                ? 'رابط'
                : 'نص';
  out.push(
    `| ${index + 1} | \`${row.id}\` | ${cell(row.label)} | ${cell(row.description || '—')} | ${cell(valueType)} | ${BEFORE[kind]} | **${LABEL[kind]}** | ${cell(optionsOf(row))} | \`${cell(defaultOf(row))}\` | ${CHANGED[kind] ? '**مُصحَّح**' : 'صحيح مسبقًا'} |`
  );
});

out.push('');
out.push('## ٢. بقية إعدادات الثيم');
out.push('');
out.push('| # | المعرّف | الاسم | نوع القيمة | الحقل بعد | الحالة |');
out.push('|---|---|---|---|---|---|');
rest.forEach((row, index) => {
  const kind = control(row);
  out.push(
    `| ${index + 1} | \`${row.id}\` | ${cell(row.label)} | \`${row.type}:${row.format || '—'}\` | ${LABEL[kind]} | ${CHANGED[kind] ? '**مُصحَّح**' : 'صحيح مسبقًا'} |`
  );
});
out.push('');
out.push('## ٣. ما لم يتغيّر');
out.push('');
out.push('- لم يُحذف إعداد واحد، ولم يتغيّر `id` واحد.');
out.push('- لم يتغيّر `type` ولا `format` ولا `value` ولا `selected` ولا `options` ولا `conditions` في `twilight.json`.');
out.push('- لم تُضف أنواع غير مدعومة: Twilight يقبل ستة أنواع فقط، والمنزلق موجود في لوحة التطوير المحلية وحدها، أما محرر سلة فيعرض الحقل الرقمي نفسه.');
out.push('- لم يُمسّ منطق `CSS Variables` ولا `SSR` ولا نظام الوراثة.');
out.push('');

const target = path.join(ROOT, 'docs', 'GLOBAL-SETTINGS-CONTROLS.md');
fs.writeFileSync(target, out.join('\n'), 'utf8');
console.log(`wrote ${path.relative(ROOT, target)} — ${globals.length} globals, ${rest.length} others, ${changed.length} changed`);
