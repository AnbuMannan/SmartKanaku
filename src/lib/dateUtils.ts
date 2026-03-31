import { 
  addMonths, 
  addYears, 
  addWeeks, 
  isAfter, 
  startOfDay, 
  format, 
  differenceInDays,
  setDay,
  lastDayOfMonth,
  getDate,
  setDate
} from 'date-fns';

export type Recurrence = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export function calculateNextBillingDate(startDate: Date, recurrence: Recurrence): Date {
  const today = startOfDay(new Date());
  let nextDate = startOfDay(startDate);

  // If the start date is in the future, that's the first billing date
  if (isAfter(nextDate, today)) {
    return nextDate;
  }

  // Iterate until we find the next date after today
  while (!isAfter(nextDate, today)) {
    switch (recurrence) {
      case 'weekly':
        nextDate = addWeeks(nextDate, 1);
        break;
      case 'monthly':
        nextDate = addMonths(nextDate, 1);
        break;
      case 'quarterly':
        nextDate = addMonths(nextDate, 3);
        break;
      case 'yearly':
        nextDate = addYears(nextDate, 1);
        break;
    }
  }

  return nextDate;
}

export function getDaysRemaining(targetDate: Date): number {
  return differenceInDays(startOfDay(targetDate), startOfDay(new Date()));
}
