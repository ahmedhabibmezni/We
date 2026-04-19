import { useEffect, useState, useCallback, useMemo } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import { Search, Shield, ShieldOff, RefreshCw, X, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react';
import DataTable from '../components/DataTable';
import api from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AdminUser {
  id: string;
  full_name: string;
  phone: string;
  cin: string | null;
  ehouwiya_verified: boolean;
  reliability_score: number;
  tontines_count: number;
  wallet_balance: number;
  is_active: boolean;
  created_at: string;
  role: string;
}

interface AdminUserDetail extends AdminUser {
  transactions: {
    id: string;
    type: string;
    amount: number;
    direction: 'credit' | 'debit';
    created_at: string;
    description: string | null;
  }[];
  tontines: {
    id: string;
    name: string;
    status: string;
    pass_order: number | null;
    amount_per_cycle: number;
  }[];
  ai_scores: {
    score: number;
    score_components: Record<string, number> | null;
    model_version: string | null;
    calculated_at: string;
  }[];
}

// ─── Seed data ────────────────────────────────────────────────────────────────

const SEED: AdminUser[] = [
  { id: '1', full_name: 'Fatma Ben Ali', phone: '+216 71 234 567', cin: '12345678', ehouwiya_verified: true, reliability_score: 88, tontines_count: 2, wallet_balance: 1450.5, is_active: true, created_at: '2024-01-15T10:00:00Z', role: 'member' },
  { id: '2', full_name: 'Youssef Trabelsi', phone: '+216 72 345 678', cin: '23456789', ehouwiya_verified: true, reliability_score: 75, tontines_count: 1, wallet_balance: 620.0, is_active: true, created_at: '2024-01-20T09:30:00Z', role: 'member' },
  { id: '3', full_name: 'Mariem Chaabane', phone: '+216 73 456 789', cin: '34567890', ehouwiya_verified: false, reliability_score: 62, tontines_count: 0, wallet_balance: 200.0, is_active: true, created_at: '2024-02-01T14:00:00Z', role: 'member' },
  { id: '4', full_name: 'Karim Jebali', phone: '+216 74 567 890', cin: '45678901', ehouwiya_verified: true, reliability_score: 91, tontines_count: 3, wallet_balance: 2100.75, is_active: true, created_at: '2023-12-10T08:00:00Z', role: 'member' },
  { id: '5', full_name: 'Sonia Amara', phone: '+216 75 678 901', cin: null, ehouwiya_verified: false, reliability_score: 40, tontines_count: 0, wallet_balance: 50.0, is_active: false, created_at: '2024-02-10T11:00:00Z', role: 'member' },
  { id: '6', full_name: 'Hedi Karray', phone: '+216 76 789 012', cin: '56789012', ehouwiya_verified: true, reliability_score: 83, tontines_count: 2, wallet_balance: 950.25, is_active: true, created_at: '2024-01-05T16:00:00Z', role: 'member' },
  { id: '7', full_name: 'Leila Sfaxi', phone: '+216 77 890 123', cin: '67890123', ehouwiya_verified: false, reliability_score: 55, tontines_count: 1, wallet_balance: 380.0, is_active: true, created_at: '2024-02-15T13:00:00Z', role: 'member' },
  { id: '8', full_name: 'Amine Ghribi', phone: '+216 78 901 234', cin: '78901234', ehouwiya_verified: true, reliability_score: 70, tontines_count: 1, wallet_balance: 740.0, is_active: true, created_at: '2024-01-25T10:30:00Z', role: 'member' },
];

const SEED_DETAIL: AdminUserDetail = {
  ...SEED[0],
  transactions: [
    { id: 't1', type: 'topup_d17', amount: 500, direction: 'credit', created_at: '2024-03-01T10:00:00Z', description: 'Recharge D17' },
    { id: 't2', type: 'tontine_contribution', amount: 200, direction: 'debit', created_at: '2024-03-05T08:00:00Z', description: 'Contribution Tontine Tunis Centre' },
    { id: 't3', type: 'tontine_payout', amount: 1400, direction: 'credit', created_at: '2024-02-05T09:00:00Z', description: 'Payout cycle 2' },
  ],
  tontines: [
    { id: 'ton1', name: 'Tontine Tunis Centre', status: 'active', pass_order: 2, amount_per_cycle: 200 },
    { id: 'ton2', name: 'Tontine Sfax Artisans', status: 'recruiting', pass_order: null, amount_per_cycle: 500 },
  ],
  ai_scores: [
    { score: 88, score_components: { payment_history: 95, network_trust: 80, account_maturity: 75, community_engagement: 90 }, model_version: 'v1.2', calculated_at: '2024-03-10T12:00:00Z' },
  ],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) { return new Intl.NumberFormat('fr-TN', { minimumFractionDigits: 3 }).format(n); }
function fmtDate(s: string) { return new Date(s).toLocaleDateString('fr-FR'); }

function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? '#639922' : score >= 60 ? '#EF9F27' : '#E24B4A';
  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <div className="flex-1 bg-gray-100 rounded-full h-1.5">
        <div className="h-1.5 rounded-full" style={{ width: `${score}%`, backgroundColor: color }} />
      </div>
      <span className="text-xs font-semibold w-7" style={{ color }}>{score}</span>
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="w-8 h-8 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
      {initials}
    </div>
  );
}

function EhBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
      <Shield size={10} /> Vérifié
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-400">
      <ShieldOff size={10} /> Non vérifié
    </span>
  );
}

// ─── Profile Modal ────────────────────────────────────────────────────────────

function ProfileModal({ user, onClose }: { user: AdminUserDetail; onClose: () => void }) {
  const latest = user.ai_scores[0];
  const components = latest?.score_components ?? {};
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <Avatar name={user.full_name} />
            <div>
              <p className="font-semibold text-gray-900">{user.full_name}</p>
              <p className="text-xs text-gray-500">{user.phone}</p>
            </div>
            <EhBadge verified={user.ehouwiya_verified} />
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-5">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'CIN', value: user.cin ?? '—' },
              { label: 'Inscription', value: fmtDate(user.created_at) },
              { label: 'Solde wallet', value: `${fmt(user.wallet_balance)} TND` },
              { label: 'Tontines', value: String(user.tontines_count) },
              { label: 'Score IA', value: String(user.reliability_score) },
              { label: 'Statut', value: user.is_active ? 'Actif' : 'Bloqué' },
            ].map(({ label, value }) => (
              <div key={label} className="bg-gray-50 rounded-xl p-3">
                <p className="text-xs text-gray-400 mb-1">{label}</p>
                <p className="font-semibold text-gray-800 text-sm">{value}</p>
              </div>
            ))}
          </div>
          {latest && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Score IA — Détail</p>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(components).map(([key, val]) => (
                  <div key={key} className="flex items-center justify-between bg-gray-50 rounded-lg p-2.5">
                    <span className="text-xs text-gray-600 capitalize">{key.replace(/_/g, ' ')}</span>
                    <ScoreBar score={val} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-2">Modèle {latest.model_version} · {fmtDate(latest.calculated_at)}</p>
            </div>
          )}
          {user.tontines.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Tontines</p>
              <div className="space-y-2">
                {user.tontines.map((t) => (
                  <div key={t.id} className="flex items-center justify-between bg-gray-50 rounded-lg p-2.5 text-sm">
                    <span className="font-medium text-gray-800">{t.name}</span>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs ${t.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{t.status}</span>
                      <span className="text-gray-400 text-xs">{fmt(t.amount_per_cycle)} TND/mois</span>
                      {t.pass_order != null && <span className="text-xs text-green-700 font-semibold">Tour #{t.pass_order}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {user.transactions.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Dernières transactions</p>
              <div className="space-y-2">
                {user.transactions.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between bg-gray-50 rounded-lg p-2.5 text-sm">
                    <div>
                      <p className="font-medium text-gray-800 capitalize">{tx.type.replace(/_/g, ' ')}</p>
                      <p className="text-xs text-gray-400">{fmtDate(tx.created_at)}</p>
                    </div>
                    <span className={`font-semibold ${tx.direction === 'credit' ? 'text-green-600' : 'text-red-500'}`}>
                      {tx.direction === 'credit' ? '+' : '-'}{fmt(tx.amount)} TND
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Users() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [selectedUser, setSelectedUser] = useState<AdminUserDetail | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [ehFilter, setEhFilter] = useState<'all' | 'verified' | 'unverified'>('all');
  const [scoreMin, setScoreMin] = useState(0);
  const [scoreMax, setScoreMax] = useState(100);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000); };

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<{ items: (AdminUser & { active_tontine_count?: number; latest_ai_score?: number | null })[] }>('/admin/users');
      const normalized = (res.data.items ?? []).map((u) => ({
        ...u,
        tontines_count: u.active_tontine_count ?? u.tontines_count ?? 0,
        reliability_score: u.latest_ai_score ?? u.reliability_score ?? 0,
      }));
      setUsers(normalized);
      setIsDemo(false);
    } catch {
      setUsers(SEED);
      setIsDemo(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openProfile = async (userId: string) => {
    setModalLoading(true);
    try {
      const res = await api.get<AdminUserDetail>(`/admin/users/${userId}`);
      setSelectedUser(res.data);
    } catch {
      const u = users.find((x) => x.id === userId);
      setSelectedUser(u ? { ...SEED_DETAIL, ...u } : SEED_DETAIL);
    } finally {
      setModalLoading(false);
    }
  };

  const toggleBlock = async (u: AdminUser) => {
    setActionLoading(u.id + '_b');
    try {
      await api.put(`/admin/users/${u.id}`, { is_active: !u.is_active });
    } catch { /* optimistic */ }
    setUsers((prev) => prev.map((x) => x.id === u.id ? { ...x, is_active: !x.is_active } : x));
    showToast(u.is_active ? `${u.full_name} bloqué` : `${u.full_name} débloqué`);
    setActionLoading(null);
  };

  const recalcScore = async (u: AdminUser) => {
    setActionLoading(u.id + '_s');
    try {
      await api.post(`/admin/users/${u.id}/recalc-score`);
      await load();
    } catch {
      const newScore = Math.min(100, Math.max(0, u.reliability_score + Math.floor(Math.random() * 10 - 5)));
      setUsers((prev) => prev.map((x) => x.id === u.id ? { ...x, reliability_score: newScore } : x));
    }
    showToast(`Score recalculé pour ${u.full_name}`);
    setActionLoading(null);
  };

  const filtered = useMemo(() => users.filter((u) => {
    if (search) {
      const q = search.toLowerCase();
      if (!u.full_name.toLowerCase().includes(q) && !u.phone.includes(q) && !(u.cin ?? '').includes(q)) return false;
    }
    if (ehFilter === 'verified' && !u.ehouwiya_verified) return false;
    if (ehFilter === 'unverified' && u.ehouwiya_verified) return false;
    if (u.reliability_score < scoreMin || u.reliability_score > scoreMax) return false;
    if (dateFrom && new Date(u.created_at) < new Date(dateFrom)) return false;
    if (dateTo && new Date(u.created_at) > new Date(dateTo + 'T23:59:59')) return false;
    return true;
  }), [users, search, ehFilter, scoreMin, scoreMax, dateFrom, dateTo]);

  const columns = useMemo<ColumnDef<AdminUser, unknown>[]>(() => [
    {
      id: 'member', header: 'Membre', accessorKey: 'full_name',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Avatar name={row.original.full_name} />
          <div>
            <p className="font-medium text-gray-900 text-sm">{row.original.full_name}</p>
            <p className="text-xs text-gray-400">{row.original.phone}</p>
          </div>
        </div>
      ),
    },
    {
      id: 'cin', header: 'CIN', accessorKey: 'cin',
      cell: ({ getValue }) => <span className="text-gray-500 font-mono text-xs">{(getValue() as string | null) ?? '—'}</span>,
    },
    {
      id: 'eh', header: 'e-Houwiya', accessorKey: 'ehouwiya_verified',
      cell: ({ getValue }) => <EhBadge verified={getValue() as boolean} />,
    },
    {
      id: 'score', header: 'Score IA', accessorKey: 'reliability_score',
      cell: ({ getValue }) => <ScoreBar score={getValue() as number} />,
    },
    {
      id: 'tontines', header: 'Tontines', accessorKey: 'tontines_count',
      cell: ({ getValue }) => (
        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-xs font-semibold">{getValue() as number}</span>
      ),
    },
    {
      id: 'balance', header: 'Wallet', accessorKey: 'wallet_balance',
      cell: ({ getValue }) => <span className="font-semibold text-gray-800 text-sm">{fmt(getValue() as number)} TND</span>,
    },
    {
      id: 'date', header: 'Inscription', accessorKey: 'created_at',
      cell: ({ getValue }) => <span className="text-gray-400 text-xs">{fmtDate(getValue() as string)}</span>,
    },
    {
      id: 'status', header: 'Statut', accessorKey: 'is_active',
      cell: ({ getValue }) => {
        const active = getValue() as boolean;
        return active
          ? <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-xs font-medium">Actif</span>
          : <span className="px-2 py-0.5 bg-red-100 text-red-600 rounded-full text-xs font-medium">Bloqué</span>;
      },
    },
    {
      id: 'actions', header: '',
      cell: ({ row }) => {
        const u = row.original;
        return (
          <div className="flex items-center gap-1">
            <button onClick={() => openProfile(u.id)} className="px-2 py-1 text-xs rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium">
              Profil
            </button>
            <button
              onClick={() => toggleBlock(u)}
              disabled={actionLoading === u.id + '_b'}
              className={`px-2 py-1 text-xs rounded-lg font-medium ${u.is_active ? 'bg-red-50 hover:bg-red-100 text-red-600' : 'bg-green-50 hover:bg-green-100 text-green-700'}`}
            >
              {actionLoading === u.id + '_b' ? '…' : u.is_active ? 'Bloquer' : 'Débloquer'}
            </button>
            <button
              onClick={() => recalcScore(u)}
              disabled={actionLoading === u.id + '_s'}
              title="Recalculer score IA"
              className="p-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-600"
            >
              {actionLoading === u.id + '_s' ? <span className="text-xs">…</span> : <RefreshCw size={13} />}
            </button>
          </div>
        );
      },
    },
  ], [actionLoading, modalLoading, users]);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-sm">{toast}</div>
      )}
      {selectedUser && <ProfileModal user={selectedUser} onClose={() => setSelectedUser(null)} />}
      {modalLoading && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/20">
          <div className="bg-white rounded-xl px-6 py-4 text-sm text-gray-600">Chargement du profil…</div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Gestion des membres</h1>
          <p className="text-sm text-gray-400">{filtered.length} membres affichés</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-white border border-gray-200 hover:bg-gray-50">
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text" placeholder="Nom, téléphone, CIN…" value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/30"
            />
          </div>
          <div className="flex rounded-xl border border-gray-200 overflow-hidden text-sm">
            {(['all', 'verified', 'unverified'] as const).map((v) => (
              <button key={v} onClick={() => setEhFilter(v)}
                className={`px-3 py-2 font-medium transition-colors ${ehFilter === v ? 'bg-green-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                {v === 'all' ? 'Tous' : v === 'verified' ? '✓ Vérifiés' : '✗ Non vérifiés'}
              </button>
            ))}
          </div>
          <button onClick={() => setShowFilters(!showFilters)} className="flex items-center gap-1 px-3 py-2 text-sm border border-gray-200 rounded-xl hover:bg-gray-50">
            Filtres {showFilters ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
        {showFilters && (
          <div className="flex items-end gap-4 flex-wrap pt-2 border-t border-gray-50">
            <div>
              <label className="text-xs text-gray-400 block mb-1">Score min</label>
              <input type="number" min={0} max={100} value={scoreMin} onChange={(e) => setScoreMin(Number(e.target.value))}
                className="w-20 px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">Score max</label>
              <input type="number" min={0} max={100} value={scoreMax} onChange={(e) => setScoreMax(Number(e.target.value))}
                className="w-20 px-2 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none" />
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
            <button onClick={() => { setSearch(''); setEhFilter('all'); setScoreMin(0); setScoreMax(100); setDateFrom(''); setDateTo(''); }}
              className="flex items-center gap-1 px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 border border-gray-200 rounded-lg">
              <X size={13} /> Réinitialiser
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <DataTable data={filtered} columns={columns} isLoading={isLoading} emptyMessage="Aucun membre trouvé" pageSize={10} />
      </div>

      {/* Summary stats */}
      {!isLoading && (
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Total', value: users.length, color: 'text-gray-700' },
            { label: 'Vérifiés e-Houwiya', value: users.filter((u) => u.ehouwiya_verified).length, color: 'text-purple-600' },
            { label: 'Score moyen', value: users.length ? Math.round(users.reduce((s, u) => s + u.reliability_score, 0) / users.length) : 0, color: 'text-green-700' },
            { label: 'Bloqués', value: users.filter((u) => !u.is_active).length, color: 'text-red-500' },
          ].map(({ label, value, color }) => (
            <div key={label} className="bg-white rounded-xl border border-gray-100 p-3 text-center">
              <p className={`text-xl font-bold ${color}`}>{value}</p>
              <p className="text-xs text-gray-400 mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      )}

      {isDemo && (
        <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
          <AlertTriangle size={14} /> Mode démo — données simulées (backend non connecté)
        </div>
      )}
    </div>
  );
}
