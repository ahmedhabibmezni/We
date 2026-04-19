import { useState, useCallback, useEffect } from 'react';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';

export type TontineStatus = 'recruiting' | 'active' | 'completed' | 'cancelled' | 'suspended';

export interface TontineMember {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  pass_order: number | null;
  ai_suggested_order: number | null;
  urgency_level: number;
  desired_pass_month: number | null;
  status: 'active' | 'defaulted' | 'completed';
  contract_signed: boolean;
  reliability_score: number;
  joined_at: string;
}

export interface Tontine {
  id: string;
  name: string;
  description: string | null;
  creator_id: string;
  amount_per_cycle: number;
  total_members: number;
  current_members: number;
  cycle_duration_days: number;
  start_date: string | null;
  end_date: string | null;
  current_cycle: number;
  status: TontineStatus;
  ai_optimized: boolean;
  late_fee_percent: number;
  mutual_fund_percent: number;
  is_sharia_compliant: boolean;
  created_at: string;
}

export interface TontineDetail extends Tontine {
  members: TontineMember[];
  my_membership: TontineMember | null;
}

export interface TontineListItem {
  id: string;
  name: string;
  amount_per_cycle: number;
  total_members: number;
  current_members: number;
  current_cycle: number;
  status: TontineStatus;
  pass_order?: number;
  match_score?: number;
  ai_optimized: boolean;
}

export function useTontineList() {
  const [tontines, setTontines] = useState<TontineListItem[]>([]);
  const [myTontines, setMyTontines] = useState<TontineListItem[]>([]);
  const [recommendations, setRecommendations] = useState<(TontineListItem & { match_score: number; reasons: string[] })[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [allRes, myRes] = await Promise.allSettled([
        api.get<{ items: TontineListItem[] }>('/tontines'),
        api.get<{ items: TontineListItem[] }>('/tontines', { params: { my: true } }),
      ]);

      if (allRes.status === 'fulfilled') {
        setTontines(allRes.value.data.items ?? []);
      }
      if (myRes.status === 'fulfilled') {
        setMyTontines(myRes.value.data.items ?? []);
      }

      try {
        const recRes = await api.get<{ recommendations: typeof recommendations }>('/tontines/recommendations');
        setRecommendations(recRes.data.recommendations ?? []);
      } catch {
        // AI service offline — no recs
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, [fetchAll]);

  useEffect(() => {
    fetchAll();
  }, []);

  return { tontines, myTontines, recommendations, loading, refreshing, refresh };
}

export function useTontineDetail(id: string) {
  const [tontine, setTontine] = useState<TontineDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentUserId = useAuthStore((s) => s.user?.id);

  const fetch = useCallback(async () => {
    try {
      setError(null);
      const [tontineRes, membersRes] = await Promise.all([
        api.get<Tontine>(`/tontines/${id}`),
        api.get<{ items: TontineMember[] }>(`/tontines/${id}/members`),
      ]);
      const members = membersRes.data.items ?? [];
      const myMembership =
        members.find((m) => m.user_id === currentUserId) ?? null;
      setTontine({ ...tontineRes.data, members, my_membership: myMembership });
    } catch (e: unknown) {
      setError('Impossible de charger la tontine.');
    } finally {
      setLoading(false);
    }
  }, [id, currentUserId]);

  useEffect(() => {
    fetch();
  }, []);

  return { tontine, loading, error, refresh: fetch };
}
