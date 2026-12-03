type PeriodEvent = {
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  paymentDate?: string;
  timestamp?: string;
};

function parseDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

function endOfProviderDay(value: string): Date | undefined {
  const date = parseDate(value);
  if (!date) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) date.setUTCHours(23, 59, 59, 999);
  return date;
}

function addCalendarMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    year,
    month,
    Math.min(date.getUTCDate(), lastDay),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ));
}

export function resolveWaffoRenewalPeriod(
  event: PeriodEvent,
  validMonths: number,
  previousExpiry: string,
) {
  if (!Number.isInteger(validMonths) || validMonths <= 0) {
    throw new Error("Invalid Waffo subscription billing interval");
  }
  const start = parseDate(event.currentPeriodStart) ||
    parseDate(event.paymentDate) ||
    parseDate(event.timestamp);
  if (!start) throw new Error("Waffo renewal has no valid start date");
  const explicitEnd = event.currentPeriodEnd
    ? endOfProviderDay(event.currentPeriodEnd)
    : undefined;
  if (event.currentPeriodEnd && !explicitEnd) {
    throw new Error("Invalid Waffo renewal period end");
  }
  const end = explicitEnd || new Date(addCalendarMonths(start, validMonths).getTime() - 1);
  const prior = parseDate(previousExpiry);
  if (end <= start || (prior && end <= prior)) {
    throw new Error("Waffo renewal period does not advance entitlement expiry");
  }
  return { start: start.toISOString(), end: end.toISOString() };
}
