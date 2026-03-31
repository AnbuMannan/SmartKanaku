export type Category = 'Entertainment' | 'Utilities' | 'Education' | 'Software' | 'Health' | 'Other';

export interface Subscription {
  id: string;
  name: string;
  amount: number;
  currency: string;
  category: Category;
  recurrence: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  startDate: string; // ISO string
  nextBillingDate: string; // ISO string
  isFreeTrial: boolean;
  trialEndDate?: string; // ISO string
  icon?: string;
  status?: 'active' | 'paused';
}

export interface Bill {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  category: Category;
  isPaid: boolean;
}

export interface AppState {
  subscriptions: Subscription[];
  bills: Bill[];
  lastUpdated: string; // ISO string
  budgets?: Record<Category, number>;
}

export interface Insight {
  id: string;
  title: string;
  description: string;
  type: 'saving' | 'warning' | 'info';
  actionLabel?: string;
  actionUrl?: string;
}

export interface DangerZone {
  startDate: string;
  endDate: string;
  totalAmount: number;
  count: number;
}
