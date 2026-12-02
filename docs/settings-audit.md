# قياس أثر الإعدادات العامة على صفحات المتجر — المرحلة 0

> **قراءة فقط.** لم يُعدَّل `twilight.json` ولا أي ملف CSS/JS في هذه المرحلة.
> كل رقم هنا مقيس على الشجرة الحالية في `D:/salla theme 9/seelyxa-react`.
> تاريخ القياس: 2026-12-02 · الحالة: 61 إعدادًا عامًا · `twilight.json` = 243 مدخلًا.
> هذا الملف **يُبطل** `docs/GLOBAL-SETTINGS-AUDIT.md` (قياس 2026-11-21) الذي يقول إن
> التوكنات غير متبنّاة — العدد الحالي `--type-scale` وحده 425 استعمالًا في 40 ملفًا.

---

## 0. الحكم في سطر واحد

**خمسة وعشرون إعدادًا من 61 عامّة فعلًا. اثنان وثلاثون عامّة جزئيًا. اثنان اسمهما
أكبر من أثرهما. واثنان نصف ميتين.**

الأثر لا يتوزّع على الصفحات بالتساوي: الصفحات التي يملك الثيم ترميزها (الرئيسية،
المنتج، القائمة، السلة، الصفحة الثابتة) تتلقى الألوان والنصوص والاستدارة والظلال
كلها. أما صفحات المحرّك (المدونة، الحساب، العلامات، الآراء، الولاء) فترث **الهيدر
والفوتر والخلفية** فقط، وجسمها يبقى على قيم سلة لأن مكوّناتها تُشحن بـ CSS خاص بها.

---

## 1. ثلاثة عوائق قبل المرحلة 1

### 1.1 لا أداة لقطات شاشة — شرط 0(ج) وشرط المرحلة 3 بلا تنفيذ ممكن

```
test -d node_modules/playwright   →  غير موجود
package.json scripts              →  dev, build, typecheck, check:manifest,
                                     test, check:selia, audit:design
```

لا Playwright ولا أي بديل في المستودع. المطلوب في 0(ج) — لقطات أساس لكل نوع صفحة،
نهارًا وليلًا، جوالًا وحاسوبًا، على القيم الافتراضية وعلى قيمة غير افتراضية لتسعة
إعدادات — **لا يمكن تنفيذه الآن**. وكذلك مقارنة اللقطات في المرحلة 3.

**البديل المستخدم هنا:** تحليل مستهلكين ساكن — كل علامة في §4 مسنودة إلى ملف وسطر
أو إلى عدد استعمالات مقيس، لا إلى صورة. هذا يثبت **وجود مسار** الأثر، ولا يثبت
**مقداره البصري**. الفرق مهم: إعداد قد يصل إلى 200 عنصر ويغيّر بكسلًا واحدًا.

### 1.2 «18 لا 20» — الرقمان صحيحان، وهما شيئان مختلفان

| العدّ | الرقم | ما يعنيه |
| --- | --- | --- |
| حقول مشروطة على `global_bg_type` | **20** | كل ما يظهر ويختفي مع نوع الخلفية |
| حقول تابعة **باقية في «خلفية الصفحة»** | **18** | بعد خروج `global_bg_color` و`global_bg_color_dark` إلى «الهوية والألوان» |
| إجمالي عائلة «خلفية الصفحة» | **19** | البوابة ١ + التابعة ١٨ |

التفصيل: `solid` ٢ (خرجا) · `gradient` ٣ · `image` ٥ · `pattern` ٤ · `scroll` ٢ ·
`video` ٤ = ٢٠. فطلب «أصلح `bg_type` مع 18 حقلًا مشروطًا» **مطابق للخريطة المنفَّذة**،
ولا يحتاج تعديلًا. لا يوجد تعارض.

### 1.3 الشرط العابر للمجموعات **حيّ الآن** ولا يمكن التحقق منه محليًا

`global_bg_color` و`global_bg_color_dark` صارا في «الهوية والألوان»، وشرطهما ما زال:

```json
[{ "id": "global_bg_type", "operation": "=", "value": "solid" }]
```

أي أن الشرط يعبر من مجموعة إلى أخرى **بالفعل**، وليس فرضية للمرحلة 1. لا شيء في
هذا المستودع يقيّم `conditions` — التقييم يحدث في محرّر سلة المستضاف. لذلك:

- `check:manifest --strict` يتحقق من البنية لا من السلوك.
- لا أستطيع إثبات أن المحرّر يُظهر الحقلين عند اختيار «لون ثابت» إلا بتجربة مستضافة.
- إن ثبت أن الشرط العابر لا يعمل، فالإصلاح هو إعادة الحقلين إلى «خلفية الصفحة»
  (وهو ما كانا عليه قبل التنفيذ) — لا تغيير في المحرّك.

---

## 2. أنواع الصفحات — ثماني عائلات

جرد المسارات في `app/routes/` (24 ملفًا) يقع في ثماني عائلات. العمود الأخير هو ما
يقرّر الأثر: هل الترميز ملك الثيم أم ملك المحرّك؟

| # | العائلة | المسارات | الترميز |
| --- | --- | --- | --- |
| A | الرئيسية | `index` | ثيم (بلوكات سيليا + بلوكات المتجر) |
| B | المنتج | `$slug.p$id` | ثيم `ProductPage` + `BlockHookSlot` |
| C | القائمة | `product:list-page` — تصنيف · بحث · عروض · وسم | ثيم `ProductListPage` + `BlockHookSlot` |
| D | السلة والشراء | `cart` · `thankyou.$orderId` | ثيم `CartPage` + محرّك `ThankYou` |
| E | الصفحة الثابتة | `$slug.page-$id` | ثيم `PageSingle` + `BlockHookSlot` |
| F | المدونة | `blog` · `blog_.$slug.a-$id` · `blog_.$slug.c-$id` · `blog_.$slug.tag-$id` · `blog_.author.$id` | محرّك بالكامل |
| G | الحساب | `account.profile` · `orders` · `orders.$id` · `settings` · `wallet` · `wishlist` · `notifications` · `logout` | محرّك + `user-pages.scss` |
| H | العلامات والآراء والولاء | `brands` · `$slug.brand-$id` · `testimonials` · `loyalty` · `loyalty_points` | محرّك بالكامل |

**الهيدر والفوتر والخلفية موجودة في الثماني** — كل ما يصل إليهما يُحتسب في كل عمود.

---

## 3. جدول الوسائط — ما يخرج من الإعداد وإلى أين يصل

هذا الجدول هو أساس المصفوفة. العدد = استعمالات `var(...)` في `app/` بعد استثناء
تعريفات `tokens.scss` و`global-settings.scss` و`storeSettings.ts`.

| الوسيط | المُخرِج | المستهلكون | الوصول |
| --- | --- | --- | --- |
| `--gs-canvas` / `--gs-shell-night` | `storeSettings.ts:897` | `global-settings.scss:89` → `--bg-store` → `common.scss:32` + `app.css:68` (body) | كل الصفحات |
| `--gs-bg-media-*` + `data-bg-media` | `storeSettings.ts:951` | `background.scss` (٦) + `.app-inner` | كل الصفحات |
| `--gs-accent` | `storeSettings.ts:833` | `global.scss:38` → `--color-accent` → ١٩ ملفًا | الثيم + `user-pages` |
| `--gs-surface-1/2/3` · `--gs-ink-1/2/3` · `--gs-line-1/2` | `storeSettings.ts:935–974` | جسر `global-settings.scss:86–146` → `--surface-*`/`--ink-*`/`--line-*` → ١٦/١٧/١٠ · ٢٥/١٣/١٧ · ١٨/١١ | ترميز الثيم |
| `--radius-scale` | `storeSettings.ts:843` | `tokens.scss` (١٠) + `buttons.scss` + `product-page.scss` + `tailwind.config.cjs:160` | كل الصفحات |
| `--gs-radius` | نفس السطر | `selia-base.scss:32` فقط | بلوكات سيليا |
| `--gs-container` | `storeSettings.ts:851` | `selia-base.scss:31` فقط | بلوكات سيليا |
| `--container-max` + `data-gs-container` | نفس السطر | `global-settings.scss:307` (`.container`) + `app.scss` + `tokens.scss` | ما يستخدم `.container` |
| `--gs-gutter` | `storeSettings.ts:856` | `selia-base.scss:30` **فقط** | بلوكات سيليا |
| `--gs-section-gap` | `storeSettings.ts:859` | `global-settings.scss:50` (`.s-block + .s-block`) **فقط** | صفحات فيها بلوكات |
| `--type-scale` | `storeSettings.ts:975` | ٤٢٥ استعمالًا في ٤٠ ملفًا + `tailwind` `text-*` | واسع |
| `--line-scale` | `storeSettings.ts:978` | ٢٢٠ استعمالًا في ٣٨ ملفًا | واسع |
| `--font-body` | `storeSettings.ts:981` | `app.css:19` (body) **فقط** | كل الصفحات |
| `--font-heading` | `storeSettings.ts:984` | `reset.scss` + ٤ مكوّنات | واسع |
| `--fw-heading` + `data-gs-heading-weight` | `storeSettings.ts:987` | `reset.scss` + `selia-base.scss` + `global-settings.scss:295` | واسع |
| `--density` | `storeSettings.ts:993` | `--space-*` (١١) + `selia-base.scss:36–37` + فوتر + كارت + صفحة منتج | متوسط |
| `--radius-button` · `--btn-h` · `--btn-fs` · `--btn-fw` | `storeSettings.ts:996–1015` | `buttons.scss:36–39` + `selia-base.scss` | كل الأزرار |
| `--radius-media` + `data-gs-media` | `storeSettings.ts:999` | `global-settings.scss:211–223` (`img`, `video`, `[class*='__media']`…) + `morph-header` | كل صورة |
| `--shadow-*` + `data-gs-shadow` | `storeSettings.ts:1004` | `tailwind boxShadow` + `global-settings.scss:283` | الكروت |
| `--icon-size` + `data-gs-icon` | `storeSettings.ts:1020` | `global-settings.scss:253–258` **فقط** | أيقونات الـDOM الخفيف |
| `--motion-scale` | `storeSettings.ts:1027` | `morph-header` (٣٦) + `footer` (٨) + `product-page` (١) | هيدر/فوتر/منتج |
| `--ease-out` · `--ease-utility-in-out` | `storeSettings.ts:1031` | `morph-header`(١) · `product-actions`(٣) · `product-page`(١) · `buttons`(٢) | ضيّق |
| `--ease-in-out` · `--ease-utility-out` | نفس السطر | **صفر مستهلك** | لا شيء |
| `--overlay-alpha` | `storeSettings.ts:1038` | `tokens.scss:248` (`--scrim`) → `bottom-sheet.scss:19` · `product-actions.scss:280` + `home-blocks.scss:59,66,214` | حجابات كل الصفحات + الرئيسية |
| `data-reduce-motion` | `storeSettings.ts:1167` | `global-settings.scss:317` (`*`) + `background.scss` + `scrollReveal.ts:190` | كل الصفحات |
| `data-gs-card-border` | `storeSettings.ts:1165` | `global-settings.scss:264` | الكروت |

**توكنات ميتة مقيسة** (تُعرَّف ولا يقرأها أحد): `--gutter`، `--section-gap`،
`--space-*` خارج صفحة المنتج، `--motion-fast`، `--motion-slow`، `--motion-xslow`،
`--radius-2xl` (لا استعمال لـ`rounded-2xl` في TSX)، `--radius-input`،
`--bg-card-soft` (`tokens.scss:144`)، `--shadow-md` في CSS (يبقى حيًّا عبر
`shadow-md` في Tailwind).

---

## 4. المصفوفة — 61 إعدادًا × 8 عائلات

**●** أثر كامل · **◐** أثر جزئي · **—** لا أثر

| الإعداد | A | B | C | D | E | F | G | H |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **«خلفية الصفحة» (19)** | | | | | | | | |
| `global_bg_type` — البوابة | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_gradient_angle` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_gradient_from` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_gradient_to` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_image` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_image_size` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_image_position` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_image_repeat` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_image_overlay` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_video` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_video_poster` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_video_devices` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_video_overlay` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_scroll_video` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_scroll_poster` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_pattern` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_pattern_color` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_pattern_scale` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_pattern_opacity` | ● | ● | ● | ● | ● | ● | ● | ● |
| **«الهوية والألوان» (18)** | | | | | | | | |
| `global_accent_mode` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_accent_color` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_preset` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_text_tone` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_bg_color` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_bg_color_dark` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_surface_1_mode` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_1_color` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_1_color_dark` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_2_mode` | ● | ● | ◐ | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_2_color` | ● | ● | ◐ | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_2_color_dark` | ● | ● | ◐ | ● | ● | ◐ | ◐ | ◐ |
| `global_surface_3_mode` | ● | ● | ● | ● | ◐ | ◐ | ◐ | ◐ |
| `global_surface_3_color` | ● | ● | ● | ● | ◐ | ◐ | ◐ | ◐ |
| `global_surface_3_color_dark` | ● | ● | ● | ● | ◐ | ◐ | ◐ | ◐ |
| `global_muted_text_mode` | ● | ● | ◐ | ● | ● | ◐ | ◐ | ◐ |
| `global_muted_text_color` | ● | ● | ◐ | ● | ● | ◐ | ◐ | ◐ |
| `global_muted_text_color_dark` | ● | ● | ◐ | ● | ● | ◐ | ◐ | ◐ |
| **«إعدادات الواجهة» (20)** | | | | | | | | |
| `global_type_scale` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_line_height` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_base_font` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_heading_font` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_heading_weight` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_container` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_gutter` | ● | ◐ | ◐ | — | ◐ | — | — | — |
| `global_section_gap` | ● | ◐ | ◐ | — | ◐ | — | — | — |
| `global_density` | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ |
| `global_radius` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_media_radius` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_shadow` | ● | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ |
| `global_card_border` | ● | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ |
| `global_border_strength` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_overlay` | ● | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ |
| `global_button_shape` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_button_height` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_button_size` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_button_weight` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| `global_icon_size` | ● | ● | ● | ● | ● | ◐ | ◐ | ◐ |
| **«الحركة» (4)** | | | | | | | | |
| `global_motion_speed` | ◐ | ● | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ |
| `global_motion_easing` | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ |
| `global_reduce_motion` | ● | ● | ● | ● | ● | ● | ● | ● |
| `global_enable_scroll_reveal` | ● | ● | ● | ● | ● | ● | ● | ● |

### لماذا ◐ في الأعمدة F/G/H

مكوّنات المحرّك تُشحن بـ CSS خاص بها (مذكور صراحةً في `tailwind.config.cjs:85`:
«Twilight web components ship their own CSS since 2.14.538»). فما يصل إليها:

- **يصل:** الخصائص الموروثة على `:root` — الألوان، الخط، الاستدارة، الظل — لأن
  الخصائص المخصّصة تعبر حدود الـshadow DOM.
- **يصل:** الهيدر والفوتر والخلفية، لأنها من ترميز الثيم على كل صفحة.
- **لا يصل:** المحدِّدات المبنية على السمة `html[data-gs-*]` — `icon_size`،
  `card_border`، `shadow`، `media_radius` — لأن `:where(...)` لا يعبر الـshadow DOM.
- **لا يصل:** `--color-accent` حيث يقرأ المكوّن `--color-primary` مباشرةً، و`--color-text`
  في وضع النهار (انظر 6.6).

---

## 5. جدول التصنيف

### 5.1 عام فعلًا — 25 إعدادًا

كل ما يصل إلى العائلات الثماني بلا استثناء.

| المجموعة | العدد | الإعدادات |
| --- | --- | --- |
| نوع الخلفية وتوابعها | 19 | `bg_type` + ١٨ تابعة (تدرّج · صورة · فيديو · تمرير · نقش) |
| خلفية الصفحة الأساسية | 2 | `bg_color` · `bg_color_dark` |
| الخط الأساسي | 1 | `base_font` |
| استدارة الوسائط | 1 | `media_radius` |
| تقليل الحركة | 1 | `reduce_motion` |
| الظهور التدريجي | 1 | `enable_scroll_reveal` |

**لماذا الخلفية عامّة فعلًا:** `StoreBackground` يُركَّب في `ThemeLayout.tsx:279`
داخل التخطيط الجذري، و`body` يُرسم من `--bg-store` في `common.scss` و`app.css`. لا
توجد صفحة تستثني أحدهما.

**لماذا `enable_scroll_reveal` عامّ فعلًا (وهذا يصحّح شكًّا سابقًا):**
`scrollReveal.ts:198` يقرأ `Array.from(root.children)` — أي **الأبناء المباشرين لـ`<main>`**،
و`ThemeLayout.tsx` يضع `<main>` حول كل الصفحات. الاستثناءات ليست مسارات بل أصناف
(`OWN_MOTION` في السطر ٤١: `stamp-story` · `second-skin` · `product-scrub` ·
`portal-hero` · `arc-coverflow` · `product-chapters` · `stats-orbit` ·
`selia-statistics` · `enhanced-slider` · `photos-slider` · `advanced-slider` ·
`figurines` · `main-links` · `custom-testimonials`). لذلك **لا توجد صفحة مستثناة**.

### 5.2 عام جزئيًا — 32 إعدادًا

| المجموعة | العدد | طبيعة النقص |
| --- | --- | --- |
| ألوان الهوية | 2 | المحرّك يقرأ `--color-primary` لا `--color-accent` |
| نظام ألوان الواجهة | 2 | `--color-text` و`--main-text-color` حرفيان نهارًا |
| الأسطح والنصوص المستقلة | 12 | لا تصل نصّ المحرّك نهارًا |
| الخطوط والنصوص | 4 | أحجام المحرّك من CSS الخاص به |
| المقاسات والمساحات | 3 | `container` · `density` · `radius` |
| الظلال والحدود | 3 | المحدِّدات لا تعبر الـshadow DOM |
| الطبقات والتعتيم | 1 | يغطّي حجابات الأدراج والنوافذ في كل صفحة، ولا يمسّ سطح الصفحة نفسه |
| الأزرار | 4 | `.btn` للثيم، `salla-button` للمحرّك |
| الأيقونات | 1 | نفس سبب الظلال |

### 5.3 ضيق النطاق — إعدادان (الاسم أكبر من الأثر)

| الإعداد | الاسم يوحي | الأثر الحقيقي | الدليل |
| --- | --- | --- | --- |
| `global_gutter` | هوامش الصفحة كلها | هوامش بلوكات سيليا فقط | `selia-base.scss:30` — المستهلك الوحيد |
| `global_section_gap` | المسافة بين أقسام الموقع | بين `.s-block` متجاورين فقط؛ لا أثر في السلة/المدونة/الحساب | `global-settings.scss:50` |

### 5.4 ميت أو نصف ميت — 2

| الإعداد | الحالة | الدليل |
| --- | --- | --- |
| `global_motion_easing` | **نصف ميت** | يكتب ٤ متغيّرات؛ `--ease-in-out` و`--ease-utility-out` بلا مستهلك. يصل `--ease-out` إلى ٥ أسطر و`--ease-utility-in-out` إلى سطرين في `buttons.scss` |
| `global_motion_speed` | **نصف ميت** | `--motion-fast`/`--motion-slow`/`--motion-xslow` بلا مستهلك؛ `duration-*` في TSX = **صفر** استعمال. يصل عبر `var(--motion-scale)` المباشر في ٣ ملفات فقط |

**المجموع: 25 + 32 + 2 + 2 = 61.**

---

## 6. إحدى عشرة نتيجة تحتاج قرارًا قبل المرحلة 1

### 6.1 `global_overlay` — تصحيح: ليس رئيسية فقط

القياس الأول لهذا الملف قال «٣ استعمالات في `home-blocks.scss` فقط»، وكان **خطأً**:
بحثت عن `--overlay-alpha` مباشرةً ولم أتبع سلسلة التوكنات. الحقيقة:

```scss
tokens.scss:247  --overlay-alpha: 0.5;
tokens.scss:248  --scrim: rgb(0 0 0 / var(--overlay-alpha));
```

و`--scrim` يُستهلك في:
- `bottom-sheet.scss:19` — حجاب الدرج السفلي. و`BottomSheet` يُركَّب في
  `ImportantLinksSheet` · `MobileAccountSheet` · `UserMenuSheet` (هيدر، كل صفحة)
  و`ProductListPage:547` (درج التصفية).
- `product-actions.scss:280` — حجاب `ProductDialog`، ويُركَّب في `QuickViewDialog` ·
  `CompareTray` · `SimilarProductsDialog` (من كروت المنتج).

فالإعداد يصل **كل الصفحات** عبر حجابات الهيدر، وليس الرئيسية وحدها. الفارق أنه لا
يمسّ سطح الصفحة، بل حالة تفاعلية (درج/نافذة مفتوحة). لذلك انتقل من «ضيق النطاق» إلى
«عام جزئيًا» في §5.2.

**قرار المستخدم (2026-12-02):** الاسم الحالي «الطبقات والتعتيم» **يبقى كما هو**؛ الذي
يُعدَّل هو الوصف فقط، ليقول إنه لحجابات الأدراج والنوافذ وطبقات بلوكات الرئيسية، ولا
يمسّ سطح الصفحة.

### 6.2 `global_gutter` سيليا فقط
مستهلك واحد: `--selia-pad` في `selia-base.scss:30`. على صفحة السلة أو المدونة لا
يفعل شيئًا. الاسم الحالي «هوامش الصفحة» غير دقيق.

### 6.3 `global_section_gap` صفحات البلوكات فقط
القاعدة `.s-block + .s-block`. البلوكات تُركَّب عبر `BlockHookSlot` في: `PageSingle`،
`ProductListPage`، `ProductPage`، والرئيسية. لا وجود لها في السلة والمدونة والحساب.

### 6.4 `global_motion_speed` نصف ميت
`--motion-fast/slow/xslow` تُعرَّف في `tokens.scss:251–254` ولا يقرأها أحد. الاستعمال
الحقيقي `var(--motion-scale)` مباشرةً في `morph-header` (٣٦) و`footer` (٨)
و`product-page` (١). صفر استعمال لـ`duration-*` في TSX. أي أن «سرعة الحركة» تعني
عمليًا: الهيدر والفوتر وصفحة المنتج.

### 6.5 `global_motion_easing` نصف ميت
`--ease-in-out` (`tokens.scss:257`) و`--ease-utility-out` (`:266`) بلا مستهلك.
المنحنى يصل فقط إلى الهيدر وصفحة المنتج وأزرار `.btn`.

### 6.6 لون النص لا يصل نصّ المحرّك في وضع النهار
```scss
:root       { --color-text: #7c8082; --main-text-color: #231f1e; }   // global.scss:45,43
html.dark   { --color-text: var(--ink-2); --main-text-color: var(--ink-1); } // :118,117
```
`global_text_tone` و`global_muted_text_mode` يكتبان `--ink-1/2/3`، والجسر يربطها
بـ`--surface-*`/`--ink-*`. لكن نصّ المحرّك يقرأ `--color-text`/`--main-text-color`،
وهما حرفيان نهارًا. **النتيجة: في الوضع الليلي يتبع نصّ المحرّك الإعداد، وفي النهاري لا.**
هذا تفاوت حقيقي بين الوضعين، وليس نقصًا في الإعداد.

**وأثر جانبي يجب أن يعرفه الوصف:** `--shadow-xs…lg` تُبنى بـ
`color-mix(in srgb, var(--ink-1) …)` (`tokens.scss:211–214`)، أي أن درجة لون النص
تُلوّن الظلال الافتراضية أيضًا. الوصف الحالي يقول «لا تغيّر الخلفيات ولا الأسطح ولا
الحدود» وهو صحيح حرفيًا، لكنه يوحي بأن النص وحده يتأثر.

### 6.7 `--gutter` و`--section-gap` توكنان ميتان
`tokens.scss:239,241` يعرّفهما بمضاعف `--density`، ولا يقرأهما أي ملف. لذلك
`global_density` **لا** يحرّك هامش الصفحة ولا المسافة بين الأقسام عبرهما؛ يحرّك
`--space-*` (وصفحة المنتج فقط تقرأها) و`--selia-gap` والفوتر والكارت.

### 6.8 `global_bg_video_overlay` يتجاهله نوع «فيديو مع التمرير»
`storeBackground.ts:217`:
```ts
const overlay: BgOverlay = bg.type === 'video' ? bg.video.overlay : 'medium';
```
نوع `scroll` مثبَّت على `medium` بلا حقل. فمن اختار «فيديو مع التمرير» لا يملك تعتيمًا.

### 6.9 `global_icon_size` يعتمد على `!important` ولا يعبر الـshadow DOM
`global-settings.scss:253–258`: `html[data-gs-icon] :where(i, span, svg)[class*='icon']`.
يعمل على أيقونات الـDOM الخفيف فقط. الأيقونات داخل مكوّنات سلة تبقى بحجمها.

### 6.10 عناوين المجموعات تحمل لاحقة تقنية ظاهرة
القيم الحالية في `twilight.json`:
```
«نوع الخلفية · CSS» · «ألوان الهوية · CSS» · «الخطوط والنصوص · CSS»
«الحركة والظهور التدريجي · JS» · «الشكل والبنية · HTML»
```
هذه ليست لغة تاجر. إما تُنقل إلى وصف المجموعة، أو تُحذف من العنوان. **لم أُعدّلها**
لأنها خارج نطاق المرحلة 0.

### 6.11 لا شيء يثبت المقدار البصري
كل ما سبق يثبت **وجود المسار**. المقدار يحتاج لقطات — وهي غير متاحة (1.1).

---

## 7. ما لا يجوز أن تفترضه المرحلة 1

1. **لا تفترض أن «عام» يعني «يعمل في كل صفحة».** ٣٢ إعدادًا يعمل جزئيًا، والتفصيل
   في §4.
2. **لا تفترض أن الشرط العابر للمجموعات يعمل.** هو حيّ الآن، وغير مُتحقَّق منه (1.3).
3. **لا تفترض أن `motion_speed` يحرّك الموقع.** يحرّك الهيدر والفوتر وصفحة المنتج.
4. **لا تفترض أن `overlay` يعتّم أسطح الصفحات.** يعتّم حجابات الأدراج والنوافذ في كل
   الصفحات، وطبقات بلوكات الرئيسية — ولا يمسّ سطح الصفحة نفسه (6.1).
5. **لا تفترض أن نصّ المحرّك يتبع لون النص.** يتبعه ليلًا فقط.
6. **لا تكتب في `docs/GLOBAL-SETTINGS-AUDIT.md`.** قياسه (2026-11-21) متقادم:
   يقول إن `--type-scale` بلا مستهلكين، والقياس الحالي ٤٢٥ استعمالًا.

---

## 8. نقطة التوقف والقرارات

انتهت المرحلة 0. **لم أبدأ المرحلة 1**، ولم أعدّل `twilight.json` ولا أي CSS أو JS.
الملف الوحيد المكتوب هو هذا الملف.

**قرارات المستخدم (2026-12-02):**

- **اللقطات:** التنازل عنها للمرحلتين 1 و2 (نصوص فقط). المرحلة 3 مؤجلة بالكامل
  حتى يُختار مصدر لقطات. أي ادعاء بصري في تقرير المرحلة 4 يجب أن يعلن أنه مبني على
  تحليل ساكن.
- **الشرط العابر (1.3):** يختبره المستخدم بنفسه في محرّر سلة. **المرحلة 1 لا تبدأ
  قبل إبلاغه بالنتيجة.** إن فشل: يُعاد `global_bg_color` و`global_bg_color_dark`
  إلى «خلفية الصفحة».
- **عناوين المجموعات (6.10):** حذف اللاحقة (`· CSS` / `· JS` / `· HTML`) من
  **الاثني عشر عنوانًا داخل الإعدادات العامة فقط**. الـ٢٧ الباقية في مجموعات
  المكوّنات (هيدر · ميجا منيو · كارت · شارة · صفحة منتج · سلة · رئيسية · فوتر)
  **لا تُلمس**، ومسجَّلة كمؤجَّلة في `docs/settings-changelog.md`.
- **`global_overlay`:** الاسم يبقى؛ الوصف وحده يُعدَّل (6.1).
- **الضيقة والنصف الميتة (5.3 و5.4):** تُعالَج نصوصًا في المرحلة 1، لا في المرحلة 2.
- **إضافات نصية مطلوبة في المرحلة 1:** `global_text_tone` يذكر أن نصّ المحرّك يتبعه
  ليلًا فقط (6.6) **وأنه يلوّن الظلال الافتراضية** · `global_bg_video_overlay` يذكر
  أنه لنوع «فيديو» فقط ولا يؤثر في «فيديو مع التمرير» (6.8) · `global_motion_speed`
  يذكر الهيدر والفوتر وصفحة المنتج (6.4).

**لا مسائل مفتوحة.** المرحلة 1 موقوفة على نتيجة اختبار الشرط العابر فقط (1.3).
