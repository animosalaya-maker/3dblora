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

/** Resolve the speech-synthesis locale from the selected mode and the latest user text. */
export function assistantSpeechLocale(language: AssistantLanguage, sampleText: string): string {
  if (language === "ar") return "ar-SA";
  if (language === "tr") return "tr-TR";
  if (language === "en") return "en-US";
  if (/[\u0600-\u06ff]/.test(sampleText)) return "ar-SA";
  if (/[çğıöşüİı]/i.test(sampleText) || /(?:merhaba|lütfen|teşekkürler|nasılsın|tamam|ölçü|yükseklik|genişlik)/i.test(sampleText)) return "tr-TR";
  return "en-US";
}

export type AssistantUiKey =
  | "assistantName" | "engineeringAssistantName" | "language" | "automatic"
  | "arabic" | "english" | "turkish" | "analyzeImage" | "analyzingImage"
  | "speak" | "listening" | "voiceOn" | "voiceOff" | "messagePlaceholder"
  | "engineeringPlaceholder" | "send" | "imageUpload" | "working" | "engineeringExample" | "engineeringDisclaimer";

const assistantUiLabels: Record<Exclude<AssistantLanguage, "auto">, Record<AssistantUiKey, string>> = {
  ar: {
    assistantName: "مساعد BELORA", engineeringAssistantName: "مساعد BELORA الهندسي",
    language: "لغة المساعد", automatic: "تلقائي", arabic: "العربية", english: "English", turkish: "Türkçe",
    analyzeImage: "تحليل صورة", analyzingImage: "جارٍ تحليل الصورة...", speak: "تحدث", listening: "يستمع...",
    voiceOn: "الصوت مفعّل", voiceOff: "الصوت متوقف", messagePlaceholder: "اكتب العرض أو الارتفاع أو طلبك...",
    engineeringPlaceholder: "اكتب أمراً لتعديل المنتج الحالي...", send: "إرسال", imageUpload: "إرفاق صورة للتحليل", working: "جارٍ العمل...", engineeringExample: "مثال: غيّر عرض الكرسي إلى 480 مم، أو اجعل قطر العجلة 650 مم.", engineeringDisclaimer: "المساعد يطبق الأبعاد والمعاملات المدعومة فقط. لا تعتمد مواصفات السلامة أو التحميل للتصنيع دون مراجعة هندسية."
  },
  en: {
    assistantName: "BELORA Assistant", engineeringAssistantName: "BELORA Engineering Assistant",
    language: "Assistant language", automatic: "Automatic", arabic: "Arabic", english: "English", turkish: "Turkish",
    analyzeImage: "Analyze image", analyzingImage: "Analyzing image...", speak: "Speak", listening: "Listening...",
    voiceOn: "Voice on", voiceOff: "Voice off", messagePlaceholder: "Enter a dimension or describe what to change...",
    engineeringPlaceholder: "Describe a change to the current product...", send: "Send", imageUpload: "Attach image for analysis", working: "Working...", engineeringExample: "Example: Set the chair width to 480 mm or the wheel diameter to 650 mm.", engineeringDisclaimer: "Only supported dimensions and parameters are applied. Safety and load specifications require engineering review before manufacturing."
  },
  tr: {
    assistantName: "BELORA Asistanı", engineeringAssistantName: "BELORA Mühendislik Asistanı",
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
