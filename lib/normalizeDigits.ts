// تحويل الأرقام العربية (٠١٢٣٤٥٦٧٨٩) والفارسية (۰-۹) إلى إنجليزية (0-9) تلقائياً
export function normalizeDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .trim();
}
