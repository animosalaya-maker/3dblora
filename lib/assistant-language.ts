export const assistantLanguages = ["auto", "ar", "en", "tr"] as const;
export type AssistantLanguage = (typeof assistantLanguages)[number];

/**
 * Keeps assistant replies understandable without changing CAD command semantics.
 * "auto" follows the language of the latest user message; explicit values let the
 * editor and engineering workspace share the same language selection contract.
 */
export function assistantLanguageInstruction(language: AssistantLanguage = "auto"): string {
  switch (language) {
    case "ar":
      return "Reply in clear Arabic. Keep product names and standard technical terms when useful.";
    case "en":
      return "Reply in clear English. Keep standard engineering terminology and metric units.";
    case "tr":
      return "Reply in clear Turkish. Keep standard engineering terminology and metric units.";
    default:
      return "Detect the language of the user's latest message and reply in that same language (including Arabic, English, or Turkish). Do not force Arabic when the user writes in another language. Keep technical terminology and metric units clear.";
  }
}

/** Resolve the reply language from the explicit choice or the latest user text. */
export function assistantDetectedLanguage(language: AssistantLanguage, sampleText: string): Exclude<AssistantLanguage, "auto"> {
  if (language !== "auto") return language;
  if (/[\u0600-\u06ff]/.test(sampleText)) return "ar";
  if (/[çğıöşüİı]/i.test(sampleText) || /(?:merhaba|lütfen|teşekkürler|nasılsın|tamam|ölçü|yükseklik|genişlik)/i.test(sampleText)) return "tr";
  return "en";
}

/** Resolve the speech-synthesis locale from the selected mode and the latest user text. */
export function assistantSpeechLocale(language: AssistantLanguage, sampleText: string): string {
  const detected = assistantDetectedLanguage(language, sampleText);
  return detected === "ar" ? "ar-SA" : detected === "tr" ? "tr-TR" : "en-US";
}

const assistantFieldLabels: Record<Exclude<AssistantLanguage, "auto">, Record<string, string>> = {
  ar: {
    width: "العرض", height: "الارتفاع", depth: "العمق", doors: "عدد الأبواب", shelves: "عدد الرفوف", thickness: "السماكة", finish: "الخامة", wheelDiameter: "قطر العجلة", seatWidth: "عرض المقعد", casterDiameter: "قطر العجلة الأمامية",
    boardThickness: "سماكة اللوحة", pcbLayers: "طبقات اللوحة", connectorCount: "عدد الموصلات", shaftDiameter: "قطر المحور", flangeDiameter: "قطر القاعدة",
    boltHoleCount: "ثقوب التثبيت", platformTravel: "مشوار المنصة", hydraulicStroke: "شوط الأسطوانة الهيدروليكية", loadCapacity: "سعة التحميل",
    wheelbase: "قاعدة العجلات", frameTube: "أنبوب الهيكل", motorPower: "قدرة المحرك", cupVolume: "سعة الكوب", wallThickness: "سماكة الجدار",
    passengerCapacity: "سعة الركاب", doorCount: "عدد الأبواب", seatCount: "عدد المقاعد", windowCount: "عدد النوافذ", sleepingCapacity: "أماكن النوم",
    axleCount: "عدد المحاور", bedCount: "عدد الأسرّة", solarPanelCount: "الألواح الشمسية", waterTankCapacity: "سعة خزان المياه",
    heaterPower: "قدرة السخان", heaterLevels: "مستويات التسخين", microwavePower: "قدرة الميكروويف", microwaveCapacity: "سعة الميكروويف", turntableDiameter: "قطر الصحن الدوار"
  },
  en: {
    width: "Width", height: "Height", depth: "Depth", doors: "Door count", shelves: "Shelf count", thickness: "Thickness", finish: "Finish", wheelDiameter: "Wheel diameter", seatWidth: "Seat width", casterDiameter: "Caster diameter",
    boardThickness: "Board thickness", pcbLayers: "PCB layers", connectorCount: "Connector count", shaftDiameter: "Shaft diameter", flangeDiameter: "Flange diameter",
    boltHoleCount: "Bolt-hole count", platformTravel: "Platform travel", hydraulicStroke: "Hydraulic stroke", loadCapacity: "Load capacity",
    wheelbase: "Wheelbase", frameTube: "Frame tube", motorPower: "Motor power", cupVolume: "Cup volume", wallThickness: "Wall thickness",
    passengerCapacity: "Passenger capacity", doorCount: "Door count", seatCount: "Seat count", windowCount: "Window count", sleepingCapacity: "Sleeping capacity",
    axleCount: "Axle count", bedCount: "Bed count", solarPanelCount: "Solar panel count", waterTankCapacity: "Water tank capacity",
    heaterPower: "Heater power", heaterLevels: "Heating levels", microwavePower: "Microwave power", microwaveCapacity: "Microwave capacity", turntableDiameter: "Turntable diameter"
  },
  tr: {
    width: "Genişlik", height: "Yükseklik", depth: "Derinlik", doors: "Kapı sayısı", shelves: "Raf sayısı", thickness: "Kalınlık", finish: "Kaplama", wheelDiameter: "Tekerlek çapı", seatWidth: "Koltuk genişliği", casterDiameter: "Ön tekerlek çapı",
    boardThickness: "Kart kalınlığı", pcbLayers: "PCB katmanları", connectorCount: "Konnektör sayısı", shaftDiameter: "Mil çapı", flangeDiameter: "Flanş çapı",
    boltHoleCount: "Cıvata deliği sayısı", platformTravel: "Platform hareket mesafesi", hydraulicStroke: "Hidrolik strok", loadCapacity: "Taşıma kapasitesi",
    wheelbase: "Aks mesafesi", frameTube: "Kadro borusu", motorPower: "Motor gücü", cupVolume: "Bardak hacmi", wallThickness: "Duvar kalınlığı",
    passengerCapacity: "Yolcu kapasitesi", doorCount: "Kapı sayısı", seatCount: "Koltuk sayısı", windowCount: "Pencere sayısı", sleepingCapacity: "Yatak kapasitesi",
    axleCount: "Aks sayısı", bedCount: "Yatak sayısı", solarPanelCount: "Güneş paneli sayısı", waterTankCapacity: "Su deposu kapasitesi",
    heaterPower: "Isıtıcı gücü", heaterLevels: "Isıtma kademeleri", microwavePower: "Mikrodalga gücü", microwaveCapacity: "Mikrodalga kapasitesi", turntableDiameter: "Döner tabla çapı"
  }
};

export function assistantFieldLabel(field: string, language: Exclude<AssistantLanguage, "auto">): string {
  return assistantFieldLabels[language][field] ?? field;
}

export type AssistantUiKey =
  | "assistantName" | "engineeringAssistantName" | "language" | "automatic"
  | "arabic" | "english" | "turkish" | "analyzeImage" | "analyzingImage"
  | "speak" | "listening" | "voiceOn" | "voiceOff" | "messagePlaceholder"
  | "engineeringPlaceholder" | "send" | "imageUpload" | "working" | "engineeringExample" | "engineeringDisclaimer";

const assistantUiLabels: Record<Exclude<AssistantLanguage, "auto">, Record<AssistantUiKey, string>> = {
  ar: {
    assistantName: "مساعد BLORA CAD", engineeringAssistantName: "مساعد BLORA CAD الهندسي",
    language: "لغة المساعد", automatic: "تلقائي", arabic: "العربية", english: "English", turkish: "Türkçe",
    analyzeImage: "تحليل صورة", analyzingImage: "جارٍ تحليل الصورة...", speak: "تحدث", listening: "يستمع...",
    voiceOn: "الصوت مفعّل", voiceOff: "الصوت متوقف", messagePlaceholder: "اكتب العرض أو الارتفاع أو طلبك...",
    engineeringPlaceholder: "اكتب أمراً لتعديل المنتج الحالي...", send: "إرسال", imageUpload: "إرفاق صورة للتحليل", working: "جارٍ العمل...", engineeringExample: "مثال: غيّر عرض الكرسي إلى 480 مم، أو اجعل قطر العجلة 650 مم.", engineeringDisclaimer: "المساعد يطبق الأبعاد والمعاملات المدعومة فقط. لا تعتمد مواصفات السلامة أو التحميل للتصنيع دون مراجعة هندسية."
  },
  en: {
    assistantName: "BLORA CAD Assistant", engineeringAssistantName: "BLORA CAD Engineering Assistant",
    language: "Assistant language", automatic: "Automatic", arabic: "Arabic", english: "English", turkish: "Turkish",
    analyzeImage: "Analyze image", analyzingImage: "Analyzing image...", speak: "Speak", listening: "Listening...",
    voiceOn: "Voice on", voiceOff: "Voice off", messagePlaceholder: "Enter a dimension or describe what to change...",
    engineeringPlaceholder: "Describe a change to the current product...", send: "Send", imageUpload: "Attach image for analysis", working: "Working...", engineeringExample: "Example: Set the chair width to 480 mm or the wheel diameter to 650 mm.", engineeringDisclaimer: "Only supported dimensions and parameters are applied. Safety and load specifications require engineering review before manufacturing."
  },
  tr: {
    assistantName: "BLORA CAD Asistanı", engineeringAssistantName: "BLORA CAD Mühendislik Asistanı",
    language: "Asistan dili", automatic: "Otomatik", arabic: "Arapça", english: "İngilizce", turkish: "Türkçe",
    analyzeImage: "Görseli analiz et", analyzingImage: "Görsel analiz ediliyor...", speak: "Konuş", listening: "Dinliyor...",
    voiceOn: "Ses açık", voiceOff: "Ses kapalı", messagePlaceholder: "Bir ölçü girin veya değişikliği açıklayın...",
    engineeringPlaceholder: "Mevcut üründe yapılacak değişikliği yazın...", send: "Gönder", imageUpload: "Analiz için görsel ekle", working: "İşleniyor...", engineeringExample: "Örnek: Sandalye genişliğini 480 mm veya tekerlek çapını 650 mm yap.", engineeringDisclaimer: "Yalnızca desteklenen ölçüler ve parametreler uygulanır. Güvenlik ve yük değerleri üretimden önce mühendislik incelemesi gerektirir."
  }
};

export function assistantUiText(language: AssistantLanguage, key: AssistantUiKey): string {
  const locale = language === "auto" ? "ar" : language;
  return assistantUiLabels[locale][key];
}
