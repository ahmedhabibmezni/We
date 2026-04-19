import { useEffect, useState, useCallback, useMemo } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import { RefreshCw, Download, X, AlertTriangle, TrendingUp, TrendingDown, Wallet } from 'lucide-react';
import DataTable from '../components/DataTable';
import api from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type TxType = 'topup_d17' | 'topup_bank' | 'topup_cash' | 'tontine_contribution' | 'tontine_payout' | 'late_fee' | 'mutual_fund' | 'withdrawal';
type TxDirection = 'credit' | 'debit';

interface AdminTransaction {
  id: string;
  user_name: string;
  user_phone: string;
  type: TxType;
  amount: number;
  direction: TxDirection;
  balance_after: number;
  tontine_name: string | null;
  reference: string | null;
  status: 'completed' | 'pending' | 'failed';
  created_at: string;
}

interface PlatformStats {
  total_balance: number;
  total_frozen: number;
  total_deposited_all_time: number;
  total_withdrawn_all_time: number;
  active_wallets: number;
}

// ─── Seed data ────────────────────────────────────────────────────────────────

const SEED_STATS: PlatformStats = {
  total_balance: 6991.5,
  total_frozen: 2400.0,
  total_deposited_all_time: 18500.0,
  total_withdrawn_all_time: 11508.5,
  active_wallets: 7,
};

const TYPE_LABELS: Record<TxType, string> = {
  topup_d17: 'Recharge D17',
  topup_bank: 'Recharge Banque',
  topup_cash: 'Recharge Cash',
  tontine_contribution: 'Contribution',
  tontine_payout: 'Payout tontine',
  late_fee: 'Pénalité retard',
  mutual_fund: 'Fonds mutuel',
  withdrawal: 'Retrait',
};

function makeSeedTx(id: string, user_name: string, user_phone: string, type: TxType, amount: number, direction: TxDirection, tontine_name: string | null, daysAgo: number): AdminTransaction {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return { id, user_name, user_phone, type, amount, direction, balance_after: Math.random() * 2000, tontine_name, reference: type.startsWith('topup') ? `REF-${id}` : null, status: 'completed', created_at: d.toISOString() };
}

const SEED_TXS: AdminTransaction[] = [
  makeSeedTx('1', 'Fatma Ben Ali', '+216 71 234 567', 'topup_d17', 500, 'credit', null, 0),
  makeSeedTx('2', 'Youssef Trabelsi', '+216 72 345 678', 'tontine_contribution', 200, 'debit', 'Tontine Tunis Centre', 1),
  makeSeedTx('3', 'Fatma Ben Ali', '+216 71 234 567', 'tontine_payout', 1372, 'credit', 'Tontine Tunis Centre', 2),
  makeSeedTx('4', 'Karim Jebali', '+216 74 567 890', 'topup_bank', 1000, 'credit', null, 3),
  makeSeedTx('5', 'Mariem Chaabane', '+216 73 456 789', 'tontine_contribution', 200, 'debit', 'Tontine Tunis Centre', 3),
  makeSeedTx('6', 'Hedi Karray', '+216 76 789 012', 'withdrawal', 300, 'debit', null, 4),
  makeSeedTx('7', 'Sonia Amara', '+216 75 678 901', 'topup_d17', 100, 'credit', null, 5),
  makeSeedTx('8', 'Amine Ghribi', '+216 78 901 234', 'tontine_contribution', 100, 'debit', 'Tontine Diaspora Paris', 5),
  makeSeedTx('9', 'Leila Sfaxi', '+216 77 890 123', 'late_fee', 10, 'debit', 'Tontine Tunis Centre', 6),
  makeSeedTx('10', 'Karim Jebali', '+216 74 567 890', 'tontine_contribution', 500, 'debit', 'Tontine Sfax Artisans', 7),
  makeSeedTx('11', 'Fatma Ben Ali', '+216 71 234 567', 'mutual_fund', 4, 'debit', 'Tontine Tunis Centre', 8),
  makeSeedTx('12', 'Youssef Trabelsi', '+216 72 345 678', 'topup_cash', 200, 'credit', null, 10),
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) { return new Intl.NumberFormat('fr-TN', { minimumFractionDigits: 3 }).format(n); }
function fmtDate(s: string) { return new Date(s).toLocaleDateString('fr-FR'); }

const TYPE_COLORS: Record<TxType, string> = {
  topup_d17: 'bg-green-100 text-green-700',
  topup_bank: 'bg-green-100 text-green-700',
  topup_cash: 'bg-green-100 text-green-700',
  tontine_contribution: 'bg-blue-100 text-blue-700',
  tontine_payout: 'bg-purple-100 text-purple-700',
  late_fee: 'bg-red-100 text-red-600',
  mutual_fund: 'bg-amber-100 text-amber-700',
  withdrawal: 'bg-gray-100 text-gray-600',
};

function exportCSV(txs: AdminTransaction[]) {
  const header = ['ID', 'Utilisateur', 'Téléphone', 'Type', 'Montant', 'Direction', 'Tontine', 'Référence', 'Statut', 'Date'];
  const rows = txs.map((t) => [
    t.id, t.user_name, t.user_phone, TYPE_LABELS[t.type], t.amount.toFixed(3), t.direction,
    t.tontine_name ?? '', t.reference ?? '', t.status, t.created_at,
  ]);
  const csv = [header, ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `transactions_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Wallets() {
  const [txs, setTxs] = useState<AdminTransaction[]>([]);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  const [typeFilter, setTypeFilter] = useState<TxType | 'all'>('all');
  const [dirFilter, setDirFilter] = useState<TxDirection | 'all'>('all');
  const [userSearch, setUserSearch] = useState('');
  const [amountMin, setAmountMin] = useState('');
  const [amountMax, setAmountMax] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const [txRes, statsRes] = await Promise.all([
        api.get<{ transactions: AdminTransaction[] }>('/admin/transactions'),
        api.get<PlatformStats>('/admin/wallets'),
      ]);
      setTxs(txRes.data.transactions);
      setStats(statsRes.data);
      setIsDemo(false);
    } catch {
      setTxs(SEED_TXS);
      setStats(SEED_STATS);
      setIsDemo(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => txs.filter((t) => {
    if (typeFilter !== 'all' && t.type !== typeFilter) return false;
    if (dirFilter !== 'all' && t.direction !== dirFilter) return false;
    if (userSearch && !t.user_name.toLowerCase().includes(userSearch.toLowerCase()) && !t.user_phone.includes(userSearch)) return false;
    if (amountMin && t.amount < Number(amountMin)) return false;
    if (amountMax && t.amount > Number(amountMax)) return false;
    if (dateFrom && new Date(t.created_at) < new Date(dateFrom)) return false;
    if (dateTo && new Date(t.created_at) > new Date(dateTo + 'T23:59:59')) return false;
    return true;
  }), [txs, typeFilter, dirFilter, userSearch, amountMin, amountMax, dateFrom, dateTo]);

  const columns = useMemo<ColumnDef<AdminTransaction, unknown>[]>(() => [
    {
      id: 'user', header: 'Utilisateur', accessorKey: 'user_name',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-gray-900 text-sm">{row.original.user_name}</p>
          <p className="text-xs text-gray-400">{row.original.user_phone}</p>
        </div>
      ),
    },
    {
      id: 'type', header: 'Type', accessorKey: 'type',
      cell: ({ getValue }) => {
        const t = getValue() as TxType;
        return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_COLORS[t]}`}>{TYPE_LABELS[t]}</span>;
      },
    },
    {
      id: 'amount', header: 'Montant', accessorKey: 'amount',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {row.original.direction === 'credit'
            ? <TrendingUp size={14} className="text-green-500" />
            : <TrendingDown size={14} className="text-red-500" />}
          <span className={`font-semibold ${row.original.direction === 'credit' ? 'text-green-700' : 'text-red-600'}`}>
            {row.original.direction === 'credit' ? '+' : '-'}{fmt(row.original.amount)} TND
          </span>
        </div>
      ),
    },
    {
      id: 'tontine', header: 'Tontine', accessorKey: 'tontine_name',
      cell: ({ getValue }) => {
        const v = getValue() as string | null;
        return v ? <span className="text-xs text-purple-700 bg-purple-50 px-2 py-0.5 rounded">{v}</span> : <span className="text-gray-300">—</span>;
      },
    },
    {
      id: 'reference', header: 'Référence', accessorKey: 'reference',
      cell: ({ getValue }) => {
        const v = getValue() as string | null;
        return v ? <span className="text-xs font-mono text-gray-500">{v}</span> : <span className="text-gray-300">—</span>;
      },
    },
    {
      id: 'status', header: 'Statut', accessorKey: 'status',
      cell: ({ getValue }) => {
        const s = getValue() as string;
        const styles: Record<string, string> = { completed: 'bg-green-100 text-green-700', pending: 'bg-amber-100 text-amber-700', failed: 'bg-red-100 text-red-600' };
        return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${styles[s] ?? 'bg-gray-100 text-gray-500'}`}>{s}</span>;
      },
    },
    {
      id: 'date', header: 'Date', accessorKey: 'created_at',
      cell: ({ getValue }) => <span className="text-xs text-gray-400">{fmtDate(getValue() as string)}</span>,
    },
  ], []);

  const totalDeposits = filtered.filter((t) => t.direction === 'credit').reduce((s, t) => s + t.amount, 0);
  const totalWithdrawals = filtered.filter((t) => t.direction === 'debit').reduce((s, t) => s + t.amount, 0);

  const TX_TYPES: TxType[] = ['topup_d17', 'topup_bank', 'topup_cash', 'tontine_contribution', 'tontine_payout', 'late_fee', 'mutual_fund', 'withdrawal'];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Flux Financiers</h1>
          <p className="text-sm text-gray-400">{filtered.length} transactions</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => exportCSV(filtered)} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium">
            <Download size={15} /> Export CSV
          </button>
          <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-white border border-gray-200 hover:bg-gray-50">
            <RefreshCw size={15} /> Actualiser
          </button>
        </div>
      </div>

      {/* Platform stats */}
      {stats && (
        <div className="grid grid-cols-5 gap-3">
          {[
            { icon: <Wallet size={18} />, label: 'Fonds disponibles', value: `${fmt(stats.total_balance)} TND`, color: 'text-green-700', bg: 'bg-green-50' },
            { icon: <TrendingDown size={18} />, label: 'Fonds gelés', value: `${fmt(stats.total_frozen)} TND`, color: 'text-amber-700', bg: 'bg-amber-50' },
            { icon: <TrendingUp size={18} />, label: 'Dépôts totaux', value: `${fmt(stats.total_deposited_all_time)} TND`, color: 'text-blue-700', bg: 'bg-blue-50' },
            { icon: <TrendingDown size={18} />, label: 'Retraits totaux', value: `${fmt(stats.total_withdrawn_all_time)} TND`, color: 'text-red-600', bg: 'bg-red-50' },
            { icon: <Wallet size={18} />, label: 'Wallets actifs', value: String(stats.active_wallets), color: 'text-gray-700', bg: 'bg-gray-100' },
          ].map(({ icon, label, value, color, bg }) => (
            <div key={label} className="bg-white rounded-xl border border-gray-100 p-4">
              <div className={`w-8 h-8 rounded-lg ${bg} ${color} flex items-center justify-center mb-2`}>{icon}</div>
              <p className={`text-lg font-bold ${color}`}>{value}</p>
              <p className="text-xs text-gray-400 mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <input type="text" placeholder="Rechercher utilisateur…" value={userSearch} onChange={(e) => setUserSearch(e.target.value)}
            className="flex-1 min-w-[180px] px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/30" />

          <div className="flex rounded-xl border border-gray-200 overflow-hidden text-xs">
            {(['all', 'credit', 'debit'] as const).map((d) => (
              <button key={d} onClick={() => setDirFilter(d)}
                className={`px-3 py-2 font-medium transition-colors ${dirFilter === d ? 'bg-green-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                {d === 'all' ? 'Tous' : d === 'credit' ? '+ Entrées' : '- Sorties'}
              </button>
            ))}
          </div>

          <button onClick={() => setShowFilters(!showFilters)} className="flex items-center gap-1 px-3 py-2 text-sm border border-gray-200 rounded-xl hover:bg-gray-50">
            Filtres avancés {showFilters ? <X size={13} /> : '+'}
          </button>
        </div>

        {showFilters && (
          <div className="flex items-end gap-4 flex-wrap pt-2 border-t border-gray-50">
            <div>
              <label className="text-xs text-gray-400 block mb-1">Type</label>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as TxType | 'all')}
                className="px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none">
                <option value="all">Tous les types</option>
                {TX_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Montant min (TND)</label>
              <input type="number" value={amountMin} onChange={(e) => setAmountMin(e.target.value)}
                className="w-24 px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none" placeholder="0" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Montant max (TND)</label>
              <input type="number" value={amountMax} onChange={(e) => setAmountMax(e.target.value)}
                className="w-24 px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none" placeholder="∞" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Depuis</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
                className="px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Jusqu'au</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
                className="px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none" />
            </div>
            <button onClick={() => { setTypeFilter('all'); setDirFilter('all'); setUserSearch(''); setAmountMin(''); setAmountMax(''); setDateFrom(''); setDateTo(''); }}
              className="flex items-center gap-1 px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 border border-gray-200 rounded-lg">
              <X size={13} /> Réinitialiser
            </button>
          </div>
        )}
      </div>

      {/* Filtered totals */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
          <p className="text-lg font-bold text-green-700">+{fmt(totalDeposits)} TND</p>
          <p className="text-xs text-gray-400">Entrées (filtrées)</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
          <p className="text-lg font-bold text-red-600">-{fmt(totalWithdrawals)} TND</p>
          <p className="text-xs text-gray-400">Sorties (filtrées)</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
          <p className={`text-lg font-bold ${totalDeposits - totalWithdrawals >= 0 ? 'text-gray-800' : 'text-red-600'}`}>
            {totalDeposits - totalWithdrawals >= 0 ? '+' : ''}{fmt(totalDeposits - totalWithdrawals)} TND
          </p>
          <p className="text-xs text-gray-400">Net (filtré)</p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <DataTable data={filtered} columns={columns} isLoading={isLoading} emptyMessage="Aucune transaction trouvée" pageSize={10} />
      </div>

      {isDemo && (
        <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
          <AlertTriangle size={14} /> Mode démo — données simulées (backend non connecté)
        </div>
      )}
    </div>
  );
}
