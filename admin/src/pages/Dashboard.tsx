import { useEffect, useState, useCallback } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, FunnelChart, Funnel, LabelList } from 'recharts';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { type ColumnDef } from '@tanstack/react-table';
import StatCard from '../components/StatCard';
import UserGrowthChart from '../components/Charts/UserGrowthChart';
import CashFlowChart from '../components/Charts/CashFlowChart';
import DataTable from '../components/DataTable';
import {
  adminApi,
  type DashboardStats,
  type RecentTransaction,
  type Alert,
  type UserGrowthPoint,
  type CashFlowPoint,
  type TontineStatusBreakdown,
  type FunnelStep,
} from '../services/api';

// ─── Seed / fallback data (used when backend not available) ───────────────────

function seedUserGrowth(): UserGrowthPoint[] {
  const data: UserGrowthPoint[] = [];
  let total = 120;
  let verified = 80;
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    total += Math.floor(Math.random() * 8);
    verified += Math.floor(Math.random() * 5);
    data.push({ date: format(d, 'd MMM', { locale: fr }), total, verified });
  }
  return data;
}

function seedCashFlow(): CashFlowPoint[] {
  const data: CashFlowPoint[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    data.push({
      date: format(d, 'd MMM', { locale: fr }),
      deposits: Math.floor(Math.random() * 12000) + 3000,
      withdrawals: Math.floor(Math.random() * 6000) + 1000,
    });
  }
  return data;
}

const SEED_STATS: DashboardStats = {
  total_members: 847,
  verified_members: 612,
  total_cash_captured: 284650,
  active_tontines: 23,
  recruiting_tontines: 11,
  completed_tontines: 47,
  transactions_today: 38,
  transactions_week: 214,
};

const SEED_TRANSACTIONS: RecentTransaction[] = [
  { id: '1', user_name: 'Fatma Ben Ali', type: 'topup_d17', amount: 500, direction: 'credit', status: 'completed', created_at: new Date().toISOString() },
  { id: '2', user_name: 'Ahmed Trabelsi', type: 'tontine_contribution', amount: 200, direction: 'debit', status: 'completed', created_at: new Date().toISOString() },
  { id: '3', user_name: 'Sonia Gharbi', type: 'tontine_payout', amount: 1600, direction: 'credit', status: 'completed', created_at: new Date().toISOString() },
  { id: '4', user_name: 'Mohamed Chabbi', type: 'topup_bank', amount: 1000, direction: 'credit', status: 'completed', created_at: new Date().toISOString() },
  { id: '5', user_name: 'Leila Mansouri', type: 'tontine_contribution', amount: 500, direction: 'debit', status: 'completed', created_at: new Date().toISOString() },
  { id: '6', user_name: 'Khaled Jebali', type: 'withdrawal', amount: 800, direction: 'debit', status: 'completed', created_at: new Date().toISOString() },
  { id: '7', user_name: 'Rania Zouari', type: 'topup_d17', amount: 300, direction: 'credit', status: 'completed', created_at: new Date().toISOString() },
  { id: '8', user_name: 'Ines Hamdi', type: 'late_fee', amount: 25, direction: 'debit', status: 'completed', created_at: new Date().toISOString() },
  { id: '9', user_name: 'Bilel Saidi', type: 'tontine_contribution', amount: 200, direction: 'debit', status: 'pending', created_at: new Date().toISOString() },
  { id: '10', user_name: 'Amel Ferchichi', type: 'tontine_payout', amount: 2400, direction: 'credit', status: 'completed', created_at: new Date().toISOString() },
];

const SEED_ALERTS: Alert[] = [
  { id: '1', type: 'late_payment', message: 'Ahmed Trabelsi — paiement en retard de 5 jours (Tontine Tunis Centre)', severity: 'error', created_at: new Date().toISOString() },
  { id: '2', type: 'late_payment', message: 'Bilel Saidi — paiement en attente (Tontine Sfax Artisans)', severity: 'warning', created_at: new Date().toISOString() },
  { id: '3', type: 'blocked_tontine', message: 'Tontine Diaspora Paris — cycle 3 bloqué, 2 membres en défaut', severity: 'error', created_at: new Date().toISOString() },
];

const SEED_TONTINE_BREAKDOWN: TontineStatusBreakdown[] = [
  { status: 'Active', count: 23 },
  { status: 'Recrutement', count: 11 },
  { status: 'Terminée', count: 47 },
];

const SEED_FUNNEL: FunnelStep[] = [
  { name: 'Inscrits', value: 847 },
  { name: 'Vérifiés e-Houwiya', value: 612 },
  { name: 'Dans une tontine', value: 389 },
  { name: 'Cycle complet', value: 198 },
];

const DONUT_COLORS = ['#1D9E75', '#EF9F27', '#534AB7'];

// ─── Transaction type labels ─────────────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  topup_d17: 'Recharge D17',
  topup_bank: 'Virement bancaire',
  topup_cash: 'Espèces',
  topup_mock: 'Recharge demo',
  tontine_contribution: 'Cotisation',
  tontine_payout: 'Versement tontine',
  late_fee: 'Pénalité retard',
  mutual_fund: 'Fonds mutuel',
  withdrawal: 'Retrait',
};

// ─── Transaction table columns ────────────────────────────────────────────────

const TX_COLUMNS: ColumnDef<RecentTransaction>[] = [
  {
    accessorKey: 'user_name',
    header: 'Membre',
    cell: ({ getValue }) => (
      <span className="font-medium text-gray-900">{getValue() as string}</span>
    ),
  },
  {
    accessorKey: 'type',
    header: 'Type',
    cell: ({ getValue }) => (
      <span className="text-gray-600">{TYPE_LABELS[getValue() as string] ?? getValue() as string}</span>
    ),
  },
  {
    accessorKey: 'amount',
    header: 'Montant',
    cell: ({ row }) => {
      const { amount, direction } = row.original;
      return (
        <span className={`font-semibold ${direction === 'credit' ? 'text-green-600' : 'text-gray-700'}`}>
          {direction === 'credit' ? '+' : '-'}{amount.toLocaleString('fr-TN')} TND
        </span>
      );
    },
  },
  {
    accessorKey: 'status',
    header: 'Statut',
    cell: ({ getValue }) => {
      const status = getValue() as string;
      return (
        <span
          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
            status === 'completed'
              ? 'bg-green-50 text-green-700'
              : status === 'pending'
              ? 'bg-amber-50 text-amber-700'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {status === 'completed' ? 'Complété' : status === 'pending' ? 'En attente' : 'Échec'}
        </span>
      );
    },
  },
  {
    accessorKey: 'created_at',
    header: 'Date',
    cell: ({ getValue }) => (
      <span className="text-gray-400 text-xs">
        {format(new Date(getValue() as string), 'dd/MM HH:mm')}
      </span>
    ),
  },
];

// ─── Dashboard ────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const [stats, setStats] = useState<DashboardStats>(SEED_STATS);
  const [transactions, setTransactions] = useState<RecentTransaction[]>(SEED_TRANSACTIONS);
  const [alerts, setAlerts] = useState<Alert[]>(SEED_ALERTS);
  const [userGrowth, setUserGrowth] = useState<UserGrowthPoint[]>(seedUserGrowth());
  const [cashFlow, setCashFlow] = useState<CashFlowPoint[]>(seedCashFlow());
  const [tontineBreakdown, setTontineBreakdown] = useState<TontineStatusBreakdown[]>(SEED_TONTINE_BREAKDOWN);
  const [funnel, setFunnel] = useState<FunnelStep[]>(SEED_FUNNEL);
  const [isLoading, setIsLoading] = useState(false);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [statsRes, txRes, alertsRes, growthRes, cashRes, breakdownRes, funnelRes] =
        await Promise.allSettled([
          adminApi.getDashboardStats(),
          adminApi.getRecentTransactions(10),
          adminApi.getAlerts(),
          adminApi.getUserGrowth(30),
          adminApi.getCashFlow(14),
          adminApi.getTontineBreakdown(),
          adminApi.getConversionFunnel(),
        ]);

      if (statsRes.status === 'fulfilled') setStats(statsRes.value.data);
      if (txRes.status === 'fulfilled') setTransactions(txRes.value.data.transactions);
      if (alertsRes.status === 'fulfilled') setAlerts(alertsRes.value.data.alerts);
      if (growthRes.status === 'fulfilled') setUserGrowth(growthRes.value.data.data);
      if (cashRes.status === 'fulfilled') setCashFlow(cashRes.value.data.data);
      if (breakdownRes.status === 'fulfilled') setTontineBreakdown(breakdownRes.value.data.data);
      if (funnelRes.status === 'fulfilled') setFunnel(funnelRes.value.data.data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  return (
    <div className="space-y-6">

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total membres"
          value={stats.total_members.toLocaleString('fr-TN')}
          subtitle={`${stats.verified_members} vérifiés e-Houwiya`}
          iconBg="#E1F5EE"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1D9E75" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          }
          trend={{ value: 12, label: 'vs mois dernier' }}
        />
        <StatCard
          title="Cash capté (TND)"
          value={stats.total_cash_captured.toLocaleString('fr-TN')}
          subtitle="Monnaie informelle numérisée"
          iconBg="#EEEDFE"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#534AB7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
              <path d="M1 10h22" />
            </svg>
          }
          trend={{ value: 8, label: 'vs mois dernier' }}
        />
        <StatCard
          title="Tontines actives"
          value={stats.active_tontines}
          subtitle={`${stats.recruiting_tontines} en recrutement · ${stats.completed_tontines} terminées`}
          iconBg="#FFF7E6"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EF9F27" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12,6 12,12 16,14" />
            </svg>
          }
        />
        <StatCard
          title="Transactions aujourd'hui"
          value={stats.transactions_today}
          subtitle={`${stats.transactions_week} cette semaine`}
          iconBg="#FFF0F0"
          icon={
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#E24B4A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23,6 13.5,15.5 8.5,10.5 1,18" />
              <polyline points="17,6 23,6 23,12" />
            </svg>
          }
          trend={{ value: 5, label: 'vs hier' }}
        />
      </div>

      {/* ── Charts row 1: User Growth + Cash Flow ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Croissance membres — 30 jours</h2>
          <UserGrowthChart data={userGrowth} />
        </div>
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Flux cash — 14 jours (TND)</h2>
          <CashFlowChart data={cashFlow} />
        </div>
      </div>

      {/* ── Charts row 2: Donut + Funnel ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Donut — tontine status */}
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Répartition tontines</h2>
          <div className="flex items-center gap-6">
            <ResponsiveContainer width={160} height={160}>
              <PieChart>
                <Pie
                  data={tontineBreakdown}
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={3}
                >
                  {tontineBreakdown.map((_, i) => (
                    <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2 flex-1">
              {tontineBreakdown.map((item, i) => (
                <div key={item.status} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }}
                    />
                    <span className="text-sm text-gray-600">{item.status}</span>
                  </div>
                  <span className="text-sm font-semibold text-gray-900">{item.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Conversion funnel */}
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Entonnoir de conversion</h2>
          <ResponsiveContainer width="100%" height={160}>
            <FunnelChart>
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Funnel dataKey="value" data={funnel} isAnimationActive fill="#1D9E75">
                {funnel.map((_step, i) => (
                  <Cell
                    key={i}
                    fill={`rgba(29,158,117,${1 - i * 0.2})`}
                  />
                ))}
                <LabelList dataKey="name" position="right" style={{ fontSize: 11, fill: '#6B7280' }} />
                <LabelList dataKey="value" position="center" style={{ fontSize: 12, fontWeight: 700, fill: '#fff' }} />
              </Funnel>
            </FunnelChart>
          </ResponsiveContainer>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {funnel.map((_, i) => {
              const pct = i === 0 ? 100 : Math.round((funnel[i].value / funnel[0].value) * 100);
              return (
                <div key={funnel[i].name} className="text-xs text-gray-500">
                  <span className="font-semibold text-gray-900">{pct}%</span> {funnel[i].name}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Bottom row: Recent transactions + Alerts ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">

        {/* Recent transactions */}
        <div className="xl:col-span-2 bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">Dernières transactions</h2>
            <a href="/wallets" className="text-xs font-medium" style={{ color: '#1D9E75' }}>
              Voir tout →
            </a>
          </div>
          <DataTable<RecentTransaction>
            data={transactions}
            columns={TX_COLUMNS}
            isLoading={isLoading}
          />
        </div>

        {/* Alerts */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-900">
              Alertes
              {alerts.length > 0 && (
                <span
                  className="ml-2 text-xs font-bold px-1.5 py-0.5 rounded-full text-white"
                  style={{ background: '#E24B4A' }}
                >
                  {alerts.length}
                </span>
              )}
            </h2>
          </div>
          <div className="divide-y divide-gray-50">
            {alerts.length === 0 ? (
              <p className="px-5 py-8 text-sm text-gray-400 text-center">Aucune alerte</p>
            ) : (
              alerts.map((alert) => (
                <div key={alert.id} className="px-4 py-3 flex gap-3">
                  <div
                    className={`w-1.5 shrink-0 rounded-full mt-1 self-start ${
                      alert.severity === 'error' ? 'bg-red-400' : 'bg-amber-400'
                    }`}
                    style={{ height: 16 }}
                  />
                  <div>
                    <p className="text-xs text-gray-700 leading-snug">{alert.message}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {format(new Date(alert.created_at), 'dd/MM HH:mm')}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

    </div>
  );
}
