// INR online payments require the payer's real Indian mobile, not a placeholder.
export function normalizeIndianPaymentPhone(value: unknown): string | null {
  if (typeof value !== "string" || !/^\+?[\d ().-]+$/.test(value.trim())) return null;
  const digits = value.replace(/\D/g, "");
  const number = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(number) || /^(\d)\1{9}$/.test(number)) return null;
  return "+91" + number;
}
