const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatMonthDay(isoDate: string): string {
  const [, monthStr, dayStr] = isoDate.slice(0, 10).split("-");
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!month || !day || month < 1 || month > 12) return isoDate;
  return `${SHORT_MONTHS[month - 1]} ${day}`;
}

export function formatPostDate(isoDate: string, currentYear: number): string {
  const [yearStr, monthStr, dayStr] = isoDate.slice(0, 10).split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!year || !month || !day || month < 1 || month > 12) return isoDate;
  const base = `${SHORT_MONTHS[month - 1]} ${day}`;
  return year === currentYear ? base : `${base}, ${year}`;
}
