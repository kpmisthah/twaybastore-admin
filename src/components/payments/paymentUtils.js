// Small helpers shared by the Payments screens.

export const money = (v) =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(Number(v) || 0);

/** "2026-03-14" → "14 Mar 2026" */
export const fmtDate = (s) => {
  if (!s) return "—";
  const d = new Date(String(s).length === 10 ? `${s}T00:00:00` : s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

/** Today as YYYY-MM-DD in Malta. */
export const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Malta" }).format(new Date());

/** Customer colours: green = paid everything, yellow = paid some, red = paid nothing. */
export const STATUS = {
  PAID: { label: "Paid", pill: "bg-green-100 text-green-700", dot: "bg-green-500", ring: "border-green-300" },
  PARTIAL: { label: "Partial", pill: "bg-amber-100 text-amber-700", dot: "bg-amber-400", ring: "border-amber-300" },
  NOT_PAID: { label: "Not paid", pill: "bg-red-100 text-red-700", dot: "bg-red-500", ring: "border-red-300" },
};

/** Month-row colours; UPCOMING (not due yet, nothing paid) is grey so a new plan isn't a wall of red. */
export const ROW_STATUS = {
  PAID: { label: "Paid", pill: "bg-green-100 text-green-700" },
  PARTIAL: { label: "Partial", pill: "bg-amber-100 text-amber-700" },
  UNPAID: { label: "Not paid", pill: "bg-red-100 text-red-700" },
  UPCOMING: { label: "Upcoming", pill: "bg-gray-100 text-gray-500" },
};

export const METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "CARD", label: "Card" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "OTHER", label: "Other" },
];
export const methodLabel = (v) => METHODS.find((m) => m.value === v)?.label ?? v;

/** The plan's instalments the same way the server splits them: equal, the last one takes leftover cents. */
export function splitPlan(total, months) {
  const totalCents = Math.round(Number(total) * 100);
  if (!totalCents || !months) return null;
  const each = Math.floor(totalCents / months);
  return { each: each / 100, last: (totalCents - each * (months - 1)) / 100 };
}
