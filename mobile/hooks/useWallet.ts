import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';

export interface WalletData {
  wallet_id: string;
  user_id: string;
  balance: number;
  frozen_balance: number;
  available: number;
  total_deposited: number;
  total_withdrawn: number;
  is_active: boolean;
  updated_at: string;
}

export interface Transaction {
  id: string;
  type: string;
  amount: number;
  direction: 'credit' | 'debit';
  balance_after: number;
  description: string | null;
  reference: string | null;
  tontine_id: string | null;
  created_at: string;
}

interface UseWalletReturn {
  wallet: WalletData | null;
  transactions: Transaction[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  hasMore: boolean;
  topUpMock: (amount: number, source?: 'D17' | 'BANK' | 'CASH') => Promise<void>;
}

const PAGE_SIZE = 20;
const REFRESH_INTERVAL = 30_000;

export function useWallet(): UseWalletReturn {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchWallet = useCallback(async () => {
    try {
      const { data } = await api.get<WalletData>('/wallet/balance');
      setWallet(data);
      setError(null);
    } catch {
      setError('Impossible de charger le solde');
    }
  }, []);

  const fetchTransactions = useCallback(async (pageNum: number, append: boolean) => {
    try {
      const { data } = await api.get<{ items?: Transaction[]; transactions?: Transaction[] }>(
        '/wallet/transactions',
        { params: { page: pageNum + 1, limit: PAGE_SIZE } },
      );
      const fetched = data.items ?? data.transactions ?? [];
      setTransactions((prev) => (append ? [...prev, ...fetched] : fetched));
      setHasMore(fetched.length === PAGE_SIZE);
    } catch {
      setError('Impossible de charger les transactions');
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setPage(0);
    await Promise.all([fetchWallet(), fetchTransactions(0, false)]);
    setLoading(false);
  }, [fetchWallet, fetchTransactions]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const nextPage = page + 1;
    await fetchTransactions(nextPage, true);
    setPage(nextPage);
    setLoadingMore(false);
  }, [loadingMore, hasMore, page, fetchTransactions]);

  const topUpMock = useCallback(
    async (amount: number, source: 'D17' | 'BANK' | 'CASH' = 'D17') => {
      const { data } = await api.post<{ balance: WalletData }>('/wallet/topup/mock', {
        amount,
        source,
      });
      if (data.balance) setWallet(data.balance);
      await fetchTransactions(0, false);
      setPage(0);
    },
    [fetchTransactions],
  );

  useEffect(() => {
    refresh();
    intervalRef.current = setInterval(fetchWallet, REFRESH_INTERVAL);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  return { wallet, transactions, loading, loadingMore, error, refresh, loadMore, hasMore, topUpMock };
}
