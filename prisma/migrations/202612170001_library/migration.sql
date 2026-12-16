-- Additive engineering library schema and curated reference seed data.
CREATE TABLE "library_specialties" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(40) NOT NULL, "name" VARCHAR(100) NOT NULL, CONSTRAINT "library_specialties_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_specialties_code_key" ON "library_specialties"("code");
CREATE TABLE "library_types" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(40) NOT NULL, "name" VARCHAR(100) NOT NULL, CONSTRAINT "library_types_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_types_code_key" ON "library_types"("code");
CREATE TABLE "library_materials" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(40) NOT NULL, "name" VARCHAR(100) NOT NULL, CONSTRAINT "library_materials_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_materials_code_key" ON "library_materials"("code");
CREATE TABLE "library_standards" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(80) NOT NULL, "title" VARCHAR(180) NOT NULL, "source_url" VARCHAR(500), CONSTRAINT "library_standards_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_standards_code_key" ON "library_standards"("code");
CREATE TABLE "library_sources" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(50) NOT NULL, "name" VARCHAR(160) NOT NULL, "url" VARCHAR(500) NOT NULL, "source_type" VARCHAR(40) NOT NULL, CONSTRAINT "library_sources_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_sources_code_key" ON "library_sources"("code");
CREATE TABLE "library_licenses" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(50) NOT NULL, "name" VARCHAR(160) NOT NULL, "terms_url" VARCHAR(500), CONSTRAINT "library_licenses_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_licenses_code_key" ON "library_licenses"("code");
CREATE TABLE "library_accuracies" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(50) NOT NULL, "label" VARCHAR(120) NOT NULL, "note" VARCHAR(300) NOT NULL, CONSTRAINT "library_accuracies_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_accuracies_code_key" ON "library_accuracies"("code");
CREATE TABLE "library_units" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(20) NOT NULL, "symbol" VARCHAR(12) NOT NULL, "label" VARCHAR(80) NOT NULL, CONSTRAINT "library_units_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_units_code_key" ON "library_units"("code");
CREATE TABLE "library_items" (
"id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" VARCHAR(80) NOT NULL, "name" VARCHAR(180) NOT NULL, "description" VARCHAR(1000) NOT NULL,
"specialty_id" UUID NOT NULL, "type_id" UUID NOT NULL, "material_id" UUID, "standard_id" UUID, "source_id" UUID NOT NULL, "license_id" UUID NOT NULL, "accuracy_id" UUID NOT NULL, "unit_id" UUID NOT NULL,
"studio_shape" VARCHAR(20), "active" BOOLEAN NOT NULL DEFAULT true, "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ(3) NOT NULL,
CONSTRAINT "library_items_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "library_items_code_key" ON "library_items"("code");
CREATE INDEX "library_items_specialty_id_type_id_idx" ON "library_items"("specialty_id","type_id");
CREATE INDEX "library_items_material_id_standard_id_idx" ON "library_items"("material_id","standard_id");
CREATE INDEX "library_items_source_id_idx" ON "library_items"("source_id");
CREATE INDEX "library_items_active_name_idx" ON "library_items"("active","name");
CREATE TABLE "library_measurements" ("id" UUID NOT NULL DEFAULT gen_random_uuid(), "item_id" UUID NOT NULL, "name" VARCHAR(80) NOT NULL, "value" DECIMAL(14,4) NOT NULL, "unit_id" UUID NOT NULL, "sort_order" INTEGER NOT NULL DEFAULT 0, CONSTRAINT "library_measurements_pkey" PRIMARY KEY ("id"));
CREATE INDEX "library_measurements_item_id_sort_order_idx" ON "library_measurements"("item_id","sort_order");
CREATE INDEX "library_measurements_name_value_idx" ON "library_measurements"("name","value");
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "library_specialties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "library_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "library_materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_standard_id_fkey" FOREIGN KEY ("standard_id") REFERENCES "library_standards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "library_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "library_licenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_accuracy_id_fkey" FOREIGN KEY ("accuracy_id") REFERENCES "library_accuracies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "library_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "library_measurements" ADD CONSTRAINT "library_measurements_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "library_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "library_measurements" ADD CONSTRAINT "library_measurements_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "library_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "library_specialties" ("code","name") VALUES
('mechanical','ميكانيكا ومثبتات'),('furniture','الأثاث والتجهيزات'),('construction','مقاطع ومواد إنشائية'),('electronics','الإلكترونيات');
INSERT INTO "library_types" ("code","name") VALUES
('bolt','برغي'),('nut','صامولة'),('washer','وردة'),('hinge','مفصلة'),('drawer-slide','مجرى درج'),('aluminium-profile','مقطع ألمنيوم'),('steel-profile','مقطع حديد'),('resistor','مقاومة'),('capacitor','مكثف'),('diode','دايود'),('led','LED'),('mosfet','MOSFET'),('voltage-regulator','منظم جهد'),('timer-ic','دارة متكاملة مؤقتة'),('microcontroller-board','لوحة متحكم');
INSERT INTO "library_materials" ("code","name") VALUES
('steel-generic','فولاذ كربوني؛ فئة المقاومة غير محددة'),('stainless-a2','فولاذ مقاوم للصدأ A2'),('aluminium-6063','ألمنيوم 6063 (مرجع قطاع المورد)'),('steel-unspecified','فولاذ؛ الدرجة غير محددة في سجل المورد'),('copper','نحاس'),('silicon','سيليكون'),('fr4','FR-4'),('polymer','بوليمر هندسي');
INSERT INTO "library_standards" ("code","title","source_url") VALUES
('ISO 4017','Hexagon head screws — Product grades A and B','https://www.iso.org/standard/72585.html'),
('ISO 4032','Hexagon regular nuts — Style 1 — Product grades A and B','https://www.iso.org/standard/75016.html'),
('ISO 7089','Plain washers — Normal series — Product grade A','https://www.iso.org/standard/13666.html');
INSERT INTO "library_sources" ("code","name","url","source_type") VALUES
('ISO-CATALOG','كتالوج المنظمة الدولية للتقييس ISO','https://www.iso.org/standards.html','standards-catalogue'),
('WURTH','Würth — كتالوج المثبتات','https://www.wurth.com/','manufacturer-catalogue'),
('BLUM','BLUM — مفصلات ومجاري أدراج','https://www.blum.com/','manufacturer-catalogue'),
('MISUMI','MISUMI — قطاعات ومكونات صناعية','https://www.misumi-ec.com/','manufacturer-catalogue'),
('TI','Texas Instruments — صفحات البيانات','https://www.ti.com/','manufacturer-datasheet'),
('VISHAY','Vishay — صفحات البيانات','https://www.vishay.com/','manufacturer-datasheet'),
('OPENBUILDs','OpenBuilds — مقاطع ألمنيوم V-Slot','https://openbuildspartstore.com/','manufacturer-catalogue'),
('METALS4U','Metals4U — قطاعات فولاذية','https://www.metals4u.co.uk/','supplier-catalogue'),
('ARDUINO','Arduino — مواصفات اللوحات','https://docs.arduino.cc/hardware/uno-rev3/','manufacturer-documentation'),
('INFINEON','Infineon — كتالوج MOSFET','https://www.infineon.com/','manufacturer-datasheet');
INSERT INTO "library_licenses" ("code","name","terms_url") VALUES
('reference-only','بيانات مرجعية فقط؛ لا يتضمن هذا السجل ترخيص إعادة توزيع نموذج CAD','https://www.iso.org/copyright.html'),
('manufacturer-terms','تخضع بيانات/رسومات الشركة لشروط الشركة؛ راجع المصدر قبل إعادة الاستخدام','https://www.blum.com/');
INSERT INTO "library_accuracies" ("code","label","note") VALUES
('standard-reference','أبعاد اسمية مرجعية من مواصفة منشورة','لا تمثل شهادة مطابقة أو ضمان سماحات تصنيع. راجع النص الكامل للمواصفة وإصدارها.'),
('catalog-reference','بيانات فهرس الشركة أو المورد','قيمة فهرسية/اسمية؛ تحقق من رقم الصنف والإصدار قبل التصنيع.'),
('nominal-reference','مقاس اسمي توضيحي من فهرس قطاع/مكون','ليس قياساً فعلياً لعينة ولا شهادة مادة أو سماحات.');
INSERT INTO "library_units" ("code","symbol","label") VALUES ('mm','mm','مليمتر'),('piece','قطعة','قطعة'),('ohm','Ω','أوم'),('farad','F','فاراد'),('microfarad','µF','ميكروفاراد'),('volt','V','فولت'),('ampere','A','أمبير'),('watt','W','واط'),('degree','°','درجة');

-- The item dimensions below are nominal catalog/reference values. The standard field is populated only for the cited ISO size series.
WITH seed(code,name,description,specialty,type,material,standard,source,license,accuracy,unit,shape) AS (VALUES
('ISO4017-M3X10','برغي سداسي M3 × 10','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M3X16','برغي سداسي M3 × 16','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M4X10','برغي سداسي M4 × 10','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M4X20','برغي سداسي M4 × 20','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M5X10','برغي سداسي M5 × 10','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M5X20','برغي سداسي M5 × 20','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M6X16','برغي سداسي M6 × 16','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M6X30','برغي سداسي M6 × 30','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M8X20','برغي سداسي M8 × 20','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M8X40','برغي سداسي M8 × 40','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M10X30','برغي سداسي M10 × 30','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4017-M12X40','برغي سداسي M12 × 40','برغي سداسي بخيط كامل؛ القيم الاسمية مرجعية لسلسلة ISO 4017 وليست شهادة مطابقة.','mechanical','bolt','steel-generic','ISO 4017','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M3','صامولة سداسية M3','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M4','صامولة سداسية M4','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M5','صامولة سداسية M5','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M6','صامولة سداسية M6','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M8','صامولة سداسية M8','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M10','صامولة سداسية M10','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M12','صامولة سداسية M12','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO4032-M16','صامولة سداسية M16','صامولة سداسية نمط 1؛ مقاس اسمي مرجعي لسلسلة ISO 4032.','mechanical','nut','steel-generic','ISO 4032','ISO-CATALOG','reference-only','standard-reference','mm',NULL),
('ISO7089-M4','وردة مسطحة M4','وردة مسطحة السلسلة العادية؛ أبعاد مرجعية لسلسلة ISO 7089.','mechanical','washer','steel-generic','ISO 7089','ISO-CATALOG','reference-only','standard-reference','mm','ring'),
('ISO7089-M5','وردة مسطحة M5','وردة مسطحة السلسلة العادية؛ أبعاد مرجعية لسلسلة ISO 7089.','mechanical','washer','steel-generic','ISO 7089','ISO-CATALOG','reference-only','standard-reference','mm','ring'),
('ISO7089-M6','وردة مسطحة M6','وردة مسطحة السلسلة العادية؛ أبعاد مرجعية لسلسلة ISO 7089.','mechanical','washer','steel-generic','ISO 7089','ISO-CATALOG','reference-only','standard-reference','mm','ring'),
('ISO7089-M8','وردة مسطحة M8','وردة مسطحة السلسلة العادية؛ أبعاد مرجعية لسلسلة ISO 7089.','mechanical','washer','steel-generic','ISO 7089','ISO-CATALOG','reference-only','standard-reference','mm','ring'),
('BLUM-CLIPTOP-110','مفصلة BLUM CLIP top 110°','مفصلة أثاث بزاوية فتح اسمية 110°؛ راجع كتالوج الشركة لتحديد رقم الصنف والقاعدة.','furniture','hinge',NULL,NULL,'BLUM','manufacturer-terms','catalog-reference','degree',NULL),
('BLUM-CLIPTOP-155','مفصلة BLUM CLIP top 155°','مفصلة واسعة الزاوية بفتح اسمي 155°؛ التوافق يعتمد على قاعدة المفصلة والباب.','furniture','hinge',NULL,NULL,'BLUM','manufacturer-terms','catalog-reference','degree',NULL),
('BLUM-TANDEM-500','مجرى درج BLUM TANDEM 500','نظام مجاري درج بطول اسمي 500 مم؛ تحقق من رقم المجموعة وآلية الحركة.','furniture','drawer-slide',NULL,NULL,'BLUM','manufacturer-terms','catalog-reference','mm',NULL),
('BLUM-MOVENTO-450','مجرى درج BLUM MOVENTO 450','مجرى درج مخفي بطول اسمي 450 مم؛ يتطلب مكونات التثبيت المطابقة للنظام.','furniture','drawer-slide',NULL,NULL,'BLUM','manufacturer-terms','catalog-reference','mm',NULL),
('OB-VSLOT-2020','مقطع ألمنيوم V-Slot 20×20','مقطع ألمنيوم V-Slot؛ 20×20 مم تسمية مقطع اسمية من كتالوج المورد وليست شهادة مادة.','construction','aluminium-profile','aluminium-6063',NULL,'OPENBUILDs','manufacturer-terms','catalog-reference','mm',NULL),
('OB-VSLOT-2040','مقطع ألمنيوم V-Slot 20×40','مقطع ألمنيوم V-Slot؛ 20×40 مم تسمية مقطع اسمية من كتالوج المورد.','construction','aluminium-profile','aluminium-6063',NULL,'OPENBUILDs','manufacturer-terms','catalog-reference','mm',NULL),
('MISUMI-2020','مقطع ألمنيوم صناعي 20×20','قطاع ألمنيوم صناعي اسمي 20×20 مم؛ يختلف شكل الأخاديد حسب السلسلة.','construction','aluminium-profile','aluminium-6063',NULL,'MISUMI','manufacturer-terms','catalog-reference','mm',NULL),
('MISUMI-4040','مقطع ألمنيوم صناعي 40×40','قطاع ألمنيوم صناعي اسمي 40×40 مم؛ تحقق من السلسلة ورمز المقطع.','construction','aluminium-profile','aluminium-6063',NULL,'MISUMI','manufacturer-terms','catalog-reference','mm',NULL),
('STEEL-SQ-20X20X2','أنبوب فولاذ مربع 20×20×2','أنبوب مربع مجوف؛ أبعاد اسمية خارجية وسماكة جدار مرجعية من فهرس المورد.','construction','steel-profile','steel-unspecified',NULL,'METALS4U','manufacturer-terms','catalog-reference','mm',NULL),
('STEEL-SQ-25X25X2','أنبوب فولاذ مربع 25×25×2','أنبوب مربع مجوف؛ أبعاد اسمية خارجية وسماكة جدار مرجعية من فهرس المورد.','construction','steel-profile','steel-unspecified',NULL,'METALS4U','manufacturer-terms','catalog-reference','mm',NULL),
('STEEL-SQ-30X30X2','أنبوب فولاذ مربع 30×30×2','أنبوب مربع مجوف؛ أبعاد اسمية خارجية وسماكة جدار مرجعية من فهرس المورد.','construction','steel-profile','steel-unspecified',NULL,'METALS4U','manufacturer-terms','catalog-reference','mm',NULL),
('STEEL-SQ-40X40X3','أنبوب فولاذ مربع 40×40×3','أنبوب مربع مجوف؛ أبعاد اسمية خارجية وسماكة جدار مرجعية من فهرس المورد.','construction','steel-profile','steel-unspecified',NULL,'METALS4U','manufacturer-terms','catalog-reference','mm',NULL),
('VISHAY-RES-10K','مقاومة 10 kΩ','مقاومة ثابتة؛ راجع صفحة بيانات رقم القطعة لتحديد القدرة والتفاوت والحزمة.','electronics','resistor',NULL,NULL,'VISHAY','manufacturer-terms','catalog-reference','ohm',NULL),
('VISHAY-RES-1K','مقاومة 1 kΩ','مقاومة ثابتة؛ القيمة الاسمية 1 kΩ ولا تحدد وحدها القدرة أو التفاوت.','electronics','resistor',NULL,NULL,'VISHAY','manufacturer-terms','catalog-reference','ohm',NULL),
('VISHAY-RES-220R','مقاومة 220 Ω','مقاومة ثابتة؛ القيمة الاسمية 220 Ω ولا تحدد وحدها القدرة أو التفاوت.','electronics','resistor',NULL,NULL,'VISHAY','manufacturer-terms','catalog-reference','ohm',NULL),
('TI-NE555','مؤقت NE555','دارة مؤقت NE555؛ توجد حزم وإصدارات مختلفة ويجب اختيار رقم القطعة قبل رسم الغلاف.','electronics','timer-ic','silicon',NULL,'TI','manufacturer-terms','catalog-reference','piece',NULL),
('TI-LM7805','منظم جهد 7805','منظم جهد خطي 5V من عائلة 78xx؛ الحزمة والتيار يعتمدان على رقم القطعة.','electronics','voltage-regulator','silicon',NULL,'TI','manufacturer-terms','catalog-reference','volt',NULL),
('VISHAY-1N4007','دايود 1N4007','دايود تقويم 1A؛ يجب التحقق من الحزمة والشركة في صفحة البيانات.','electronics','diode','silicon',NULL,'VISHAY','manufacturer-terms','catalog-reference','piece',NULL),
('VISHAY-LED-RED-5MM','LED أحمر 5 مم','LED أحمر بقطر اسمي 5 مم؛ لا تُستنتج قيم التيار أو الجهد من القطر.','electronics','led','silicon',NULL,'VISHAY','manufacturer-terms','catalog-reference','mm',NULL),
('INFINEON-IRLZ44N','MOSFET IRLZ44N','ترانزستور قدرة MOSFET؛ تحقق من الحزمة والحدود الكهربائية من ورقة البيانات.','electronics','mosfet','silicon',NULL,'INFINEON','manufacturer-terms','catalog-reference','piece',NULL),
('ARDUINO-UNO-R3','لوحة Arduino UNO Rev3','لوحة متحكم مرجعية؛ أبعاد اللوحة وتوزيع الموصلات وفق وثائق Arduino Rev3.','electronics','microcontroller-board','fr4',NULL,'ARDUINO','manufacturer-terms','catalog-reference','piece',NULL),
('VISHAY-CAP-100NF','مكثف سيراميكي 0.1 µF','قيمة سعوية اسمية 0.1 ميكروفاراد؛ الجهد والحزمة والتفاوت تعتمد على رقم القطعة المحدد.','electronics','capacitor',NULL,NULL,'VISHAY','manufacturer-terms','catalog-reference','microfarad',NULL)
)
INSERT INTO "library_items" ("code","name","description","specialty_id","type_id","material_id","standard_id","source_id","license_id","accuracy_id","unit_id","studio_shape","updated_at")
SELECT s.code,s.name,s.description,sp.id,t.id,m.id,st.id,src.id,lic.id,acc.id,u.id,s.shape,CURRENT_TIMESTAMP
FROM seed s
JOIN "library_specialties" sp ON sp.code=s.specialty
JOIN "library_types" t ON t.code=s.type
LEFT JOIN "library_materials" m ON m.code=s.material
LEFT JOIN "library_standards" st ON st.code=s.standard
JOIN "library_sources" src ON src.code=s.source
JOIN "library_licenses" lic ON lic.code=s.license
JOIN "library_accuracies" acc ON acc.code=s.accuracy
JOIN "library_units" u ON u.code=s.unit;

-- Measurement rows are explicit and individually unit-tagged; do not infer missing dimensions.
WITH dims(code,name,value,unit,sort_order) AS (VALUES
('ISO4017-M3X10','القطر الاسمي',3,'mm',1),('ISO4017-M3X10','الطول الاسمي',10,'mm',2),
('ISO4017-M3X16','القطر الاسمي',3,'mm',1),('ISO4017-M3X16','الطول الاسمي',16,'mm',2),
('ISO4017-M4X10','القطر الاسمي',4,'mm',1),('ISO4017-M4X10','الطول الاسمي',10,'mm',2),
('ISO4017-M4X20','القطر الاسمي',4,'mm',1),('ISO4017-M4X20','الطول الاسمي',20,'mm',2),
('ISO4017-M5X10','القطر الاسمي',5,'mm',1),('ISO4017-M5X10','الطول الاسمي',10,'mm',2),
('ISO4017-M5X20','القطر الاسمي',5,'mm',1),('ISO4017-M5X20','الطول الاسمي',20,'mm',2),
('ISO4017-M6X16','القطر الاسمي',6,'mm',1),('ISO4017-M6X16','الطول الاسمي',16,'mm',2),
('ISO4017-M6X30','القطر الاسمي',6,'mm',1),('ISO4017-M6X30','الطول الاسمي',30,'mm',2),
('ISO4017-M8X20','القطر الاسمي',8,'mm',1),('ISO4017-M8X20','الطول الاسمي',20,'mm',2),
('ISO4017-M8X40','القطر الاسمي',8,'mm',1),('ISO4017-M8X40','الطول الاسمي',40,'mm',2),
('ISO4017-M10X30','القطر الاسمي',10,'mm',1),('ISO4017-M10X30','الطول الاسمي',30,'mm',2),
('ISO4017-M12X40','القطر الاسمي',12,'mm',1),('ISO4017-M12X40','الطول الاسمي',40,'mm',2),
('ISO4032-M3','قطر اللولب الاسمي',3,'mm',1),('ISO4032-M4','قطر اللولب الاسمي',4,'mm',1),('ISO4032-M5','قطر اللولب الاسمي',5,'mm',1),('ISO4032-M6','قطر اللولب الاسمي',6,'mm',1),('ISO4032-M8','قطر اللولب الاسمي',8,'mm',1),('ISO4032-M10','قطر اللولب الاسمي',10,'mm',1),('ISO4032-M12','قطر اللولب الاسمي',12,'mm',1),('ISO4032-M16','قطر اللولب الاسمي',16,'mm',1),
('ISO7089-M4','القطر الداخلي الاسمي',4.3,'mm',1),('ISO7089-M4','القطر الخارجي الاسمي',9,'mm',2),('ISO7089-M4','السماكة الاسمية',0.8,'mm',3),
('ISO7089-M5','القطر الداخلي الاسمي',5.3,'mm',1),('ISO7089-M5','القطر الخارجي الاسمي',10,'mm',2),('ISO7089-M5','السماكة الاسمية',1,'mm',3),
('ISO7089-M6','القطر الداخلي الاسمي',6.4,'mm',1),('ISO7089-M6','القطر الخارجي الاسمي',12,'mm',2),('ISO7089-M6','السماكة الاسمية',1.6,'mm',3),
('ISO7089-M8','القطر الداخلي الاسمي',8.4,'mm',1),('ISO7089-M8','القطر الخارجي الاسمي',16,'mm',2),('ISO7089-M8','السماكة الاسمية',1.6,'mm',3),
('BLUM-CLIPTOP-110','زاوية الفتح الاسمية',110,'degree',1),('BLUM-CLIPTOP-155','زاوية الفتح الاسمية',155,'degree',1),
('BLUM-TANDEM-500','الطول الاسمي',500,'mm',1),('BLUM-MOVENTO-450','الطول الاسمي',450,'mm',1),
('OB-VSLOT-2020','العرض الاسمي',20,'mm',1),('OB-VSLOT-2020','الارتفاع الاسمي',20,'mm',2),
('OB-VSLOT-2040','العرض الاسمي',20,'mm',1),('OB-VSLOT-2040','الارتفاع الاسمي',40,'mm',2),
('MISUMI-2020','العرض الاسمي',20,'mm',1),('MISUMI-2020','الارتفاع الاسمي',20,'mm',2),
('MISUMI-4040','العرض الاسمي',40,'mm',1),('MISUMI-4040','الارتفاع الاسمي',40,'mm',2),
('STEEL-SQ-20X20X2','العرض الخارجي الاسمي',20,'mm',1),('STEEL-SQ-20X20X2','الارتفاع الخارجي الاسمي',20,'mm',2),('STEEL-SQ-20X20X2','سماكة الجدار الاسمية',2,'mm',3),
('STEEL-SQ-25X25X2','العرض الخارجي الاسمي',25,'mm',1),('STEEL-SQ-25X25X2','الارتفاع الخارجي الاسمي',25,'mm',2),('STEEL-SQ-25X25X2','سماكة الجدار الاسمية',2,'mm',3),
('STEEL-SQ-30X30X2','العرض الخارجي الاسمي',30,'mm',1),('STEEL-SQ-30X30X2','الارتفاع الخارجي الاسمي',30,'mm',2),('STEEL-SQ-30X30X2','سماكة الجدار الاسمية',2,'mm',3),
('STEEL-SQ-40X40X3','العرض الخارجي الاسمي',40,'mm',1),('STEEL-SQ-40X40X3','الارتفاع الخارجي الاسمي',40,'mm',2),('STEEL-SQ-40X40X3','سماكة الجدار الاسمية',3,'mm',3),
('VISHAY-RES-10K','المقاومة',10000,'ohm',1),('VISHAY-RES-1K','المقاومة',1000,'ohm',1),('VISHAY-RES-220R','المقاومة',220,'ohm',1),
('TI-NE555','عدد المؤقتات',1,'piece',1),('TI-LM7805','جهد الخرج الاسمي',5,'volt',1),('VISHAY-1N4007','عدد الدايودات',1,'piece',1),('VISHAY-LED-RED-5MM','قطر LED الاسمي',5,'mm',1),('INFINEON-IRLZ44N','عدد الترانزستورات',1,'piece',1),('ARDUINO-UNO-R3','عدد اللوحات',1,'piece',1),('VISHAY-CAP-100NF','السعة الاسمية',0.1,'microfarad',1)
)
INSERT INTO "library_measurements" ("item_id","name","value","unit_id","sort_order")
SELECT i.id,d.name,d.value,u.id,d.sort_order FROM dims d JOIN "library_items" i ON i.code=d.code JOIN "library_units" u ON u.code=d.unit;
