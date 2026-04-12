export interface Transaction {
  id: string;
  date: string;
  amount: number;
  category: string;
  description: string;
  type: 'income' | 'expense';
  recurring_id: string | null;
  account_id?: string | null;
}

export interface RecurringTemplate {
  id: string;
  title: string;
  amount: number;
  category: string;
  type: 'income' | 'expense';
  frequency: 'weekly' | 'biweekly' | 'monthly';
  anchor_date: string;
}

export interface Budget {
  id: string;
  category: string;
  monthly_limit: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
}

export interface Goal {
  id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  color: 'blue' | 'gold' | 'green' | 'purple' | 'orange';
  deposits: { amount: number; date: string }[];
}

export interface MonthlySummary {
  month: string;
  income: number;
  spent: number;
  remaining: number;
  saved: number;
}

const BASE = '/api/personal/finance';

const json = (res: Response) => {
  if (!res.ok) throw new Error(`Finance API ${res.status}`);
  return res.json();
};

const voidDelete = (res: Response): void => {
  if (!res.ok) throw new Error(`Finance API ${res.status}`);
};

export const getSummary = (month: string, accountId?: string): Promise<MonthlySummary> => {
  const params = new URLSearchParams({ month });
  if (accountId) params.set('account_id', accountId);
  return fetch(`${BASE}/summary?${params.toString()}`).then(json);
};

export const getTransactions = (
  month?: string,
  category?: string,
  accountId?: string,
): Promise<Transaction[]> => {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  if (category) params.set('category', category);
  if (accountId) params.set('account_id', accountId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return fetch(`${BASE}/transactions${qs}`).then(json);
};

export const createTransaction = (
  data: Omit<Transaction, 'id'>,
): Promise<Transaction> =>
  fetch(`${BASE}/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateTransaction = (
  id: string,
  data: Partial<Omit<Transaction, 'id'>>,
): Promise<Transaction> =>
  fetch(`${BASE}/transactions/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteTransaction = (id: string): Promise<void> =>
  fetch(`${BASE}/transactions/${id}`, { method: 'DELETE' }).then(voidDelete);

export const getBudgets = (): Promise<Budget[]> =>
  fetch(`${BASE}/budgets`).then(json);

export const createBudget = (data: Omit<Budget, 'id'>): Promise<Budget> =>
  fetch(`${BASE}/budgets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateBudget = (
  id: string,
  data: Partial<Omit<Budget, 'id'>>,
): Promise<Budget> =>
  fetch(`${BASE}/budgets/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteBudget = (id: string): Promise<void> =>
  fetch(`${BASE}/budgets/${id}`, { method: 'DELETE' }).then(voidDelete);

export const getGoals = (): Promise<Goal[]> =>
  fetch(`${BASE}/goals`).then(json);

export const createGoal = (
  data: Pick<Goal, 'title' | 'target_amount' | 'color'>,
): Promise<Goal> =>
  fetch(`${BASE}/goals`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const updateGoal = (
  id: string,
  data: Partial<Pick<Goal, 'title' | 'target_amount' | 'color'>>,
): Promise<Goal> =>
  fetch(`${BASE}/goals/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteGoal = (id: string): Promise<void> =>
  fetch(`${BASE}/goals/${id}`, { method: 'DELETE' }).then(voidDelete);

export const depositGoal = (
  id: string,
  amount: number,
  date: string,
): Promise<Goal> =>
  fetch(`${BASE}/goals/${id}/deposit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, date }),
  }).then(json);

export const getRecurring = (): Promise<RecurringTemplate[]> =>
  fetch(`${BASE}/recurring`).then(json);

export const createRecurring = (
  data: Omit<RecurringTemplate, 'id'>,
): Promise<RecurringTemplate> =>
  fetch(`${BASE}/recurring`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }).then(json);

export const deleteRecurring = (id: string): Promise<void> =>
  fetch(`${BASE}/recurring/${id}`, { method: 'DELETE' }).then(voidDelete);
