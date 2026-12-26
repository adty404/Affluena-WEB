import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoalContributionPage } from './goals/GoalContributionPage';
import { RecurringFormPage } from './recurring/RecurringFormPage';

// These datetime-local fields must show local time, because the forms read them
// back as local time. CI runs in UTC, where a UTC value would go unnoticed.
vi.stubEnv('TZ', 'Asia/Jakarta');

const mocks = vi.hoisted(() => ({
  updateRule: vi.fn().mockResolvedValue({}),
  rule: {
    id: 'rule-1',
    name: 'Internet',
    type: 'expense',
    wallet_id: 'wallet-1',
    category_id: 'category-1',
    amount_minor: 350000,
    frequency: 'monthly',
    interval_count: 1,
    next_run_at: '2026-12-31T18:30:00Z', // 1 Jan 2027, 01:30 in WIB
    end_at: '2027-12-31T17:00:00Z', // 1 Jan 2028, 00:00 in WIB
    status: 'active',
    note: '',
    color: '',
    icon: '',
  },
  goal: { id: 'goal-1', name: 'Liburan', target_amount_minor: 1000000, collected_amount_minor: 0 },
  wallets: {
    wallets: [
      { id: 'wallet-1', name: 'Kas', type: 'cash', balance_minor: 1000000 },
      { id: 'wallet-2', name: 'Liburan', type: 'goal', goal_id: 'goal-1', balance_minor: 0 },
    ],
  },
  categories: { categories: [{ id: 'category-1', name: 'Tagihan', type: 'expense' }] },
}));

vi.mock('../layouts/AppLayout', () => ({ AppLayout: ({ children }: { children: ReactElement }) => children }));
vi.mock('../components/ui/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../hooks/useWallets', () => ({ useWallets: () => ({ data: mocks.wallets, isLoading: false }) }));
vi.mock('../hooks/useCategories', () => ({ useCategories: () => ({ data: mocks.categories }) }));
vi.mock('../hooks/useGoals', () => ({ useGoal: () => ({ data: mocks.goal, isLoading: false }) }));
vi.mock('../hooks/useTransactions', () => ({
  useCreateTransaction: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('../hooks/useRecurring', () => ({
  useRecurringRule: () => ({ data: mocks.rule, isLoading: false }),
  useCreateRecurringRule: () => ({ mutateAsync: vi.fn() }),
  useUpdateRecurringRule: () => ({ mutateAsync: mocks.updateRule }),
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T18:30:00Z') });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function render(path: string, route: string, element: ReactElement) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

function datetimeInputs() {
  return Array.from(document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]'));
}

async function click(label: string) {
  const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.trim() === label);
  if (!button) throw new Error(`button "${label}" not found`);
  await act(async () => button.click());
}

describe('datetime-local fields in WIB', () => {
  it('runs in a timezone where UTC and local time differ', () => {
    expect(new Date().getTimezoneOffset()).toBe(-420);
  });

  it('keeps the schedule when a recurring rule is saved without changes', async () => {
    await render('/recurring/rule-1/edit', '/recurring/:id/edit', <RecurringFormPage />);
    expect(datetimeInputs().map((input) => input.value)).toEqual(['2027-01-01T01:30', '2028-01-01T00:00']);

    await click('Simpan Aturan');
    expect(mocks.updateRule).toHaveBeenCalledTimes(1);
    const { data } = mocks.updateRule.mock.calls[0][0];
    expect(data.next_run_at).toBe('2026-12-31T18:30:00.000Z');
    expect(data.end_at).toBe('2027-12-31T17:00:00.000Z');
  });

  it('records a goal contribution at the current time by default', async () => {
    await render('/goals/goal-1/contribute', '/goals/:id/contribute', <GoalContributionPage />);
    expect(datetimeInputs().map((input) => input.value)).toEqual(['2027-01-01T01:30']);
  });
});
