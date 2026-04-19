import { useEffect, useState, useCallback, useMemo } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import { RefreshCw, X, AlertTriangle, Users, TrendingUp, Download } from 'lucide-react';
import DataTable from '../components/DataTable';
import api from '../services/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type TontineStatus = 'recruiting' | 'active' | 'completed' | 'cancelled' | 'suspended';

interface AdminTontine {
  id: string;
  name: string;
  creator_name: string;
  amount_per_cycle: number;
  total_members: number;
  current_members: number;
  current_cycle: number;
  status: TontineStatus;
  start_date: string | null;
  total_circulation: number;
  ai_optimized: boolean;
  is_sharia_compliant: boolean;
  created_at: string;
}

interface TontineMember {
  id: string;
  user_name: string;
  phone: string;
  pass_order: number;
  status: string;
  has_paid_current_cycle: boolean;
  reliability_score: number;
}

interface TontineDetail extends AdminTontine {
  description: string | null;
  late_fee_percent: number;
  mutual_fund_percent: number;
  members: TontineMember[];
  payment_timeline: { cycle: number; payout_user: string; date: string; amount: number }[];
}

// ─── Seed data ────────────────────────────────────────────────────────────────

const SEED: AdminTontine[] = [
  { id: '1', name: 'Tontine Tunis Centre', creator_name: 'Fatma Ben Ali', amount_per_cycle: 200, total_members: 8, current_members: 8, current_cycle: 3, status: 'active', start_date: '2024-01-05', total_circulation: 1600, ai_optimized: true, is_sharia_compliant: true, created_at: '2023-12-20T10:00:00Z' },
  { id: '2', name: 'Tontine Sfax Artisans', creator_name: 'Karim Jebali', amount_per_cycle: 500, total_members: 6, current_members: 4, current_cycle: 0, status: 'recruiting', start_date: null, total_circulation: 0, ai_optimized: false, is_sharia_compliant: true, created_at: '2024-02-01T09:00:00Z' },
  { id: '3', name: 'Tontine Diaspora Paris', creator_name: 'Hedi Karray', amount_per_cycle: 100, total_members: 10, current_members: 10, current_cycle: 1, status: 'active', start_date: '2024-02-15', total_circulation: 1000, ai_optimized: true, is_sharia_compliant: false, created_at: '2024-01-20T14:00:00Z' },
];

const SEED_DETAIL: TontineDetail = {
  ...SEED[0],
  description: 'Tontine mensuelle pour les résidents du centre de Tunis.',
  late_fee_percent: 5,
  mutual_fund_percent: 2,
  members: [
    { id: 'm1', user_name: 'Fatma Ben Ali', phone: '+216 71 234 567', pass_order: 1, status: 'active', has_paid_current_cycle: true, reliability_score: 88 },
    { id: 'm2', user_name: 'Youssef Trabelsi', phone: '+216 72 345 678', pass_order: 2, status: 'active', has_paid_current_cycle: true, reliability_score: 75 },
    { id: 'm3', user_name: 'Mariem Chaabane', phone: '+216 73 456 789', pass_order: 3, status: 'active', has_paid_current_cycle: false, reliability_score: 62 },
    { id: 'm4', user_name: 'Karim Jebali', phone: '+216 74 567 890', pass_order: 4, status: 'active', has_paid_current_cycle: true, reliability_score: 91 },
  ],
  payment_timeline: [
    { cycle: 1, payout_user: 'Fatma Ben Ali', date: '2024-02-05', amount: 1372 },
    { cycle: 2, payout_user: 'Youssef Trabelsi', date: '2024-03-05', amount: 1372 },
    { cycle: 3, payout_user: 'Mariem Chaabane', date: '2024-04-05', amount: 1372 },
  ],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) { return new Intl.NumberFormat('fr-TN', { minimumFractionDigits: 3 }).format(n); }
function fmtDate(s: string) { return new Date(s).toLocaleDateString('fr-FR'); }

const STATUS_STYLE: Record<TontineStatus, string> = {
  recruiting: 'bg-blue-100 text-blue-700',
  active: 'bg-green-100 text-green-700',
  completed: 'bg-gray-100 text-gray-600',
  cancelled: 'bg-red-100 text-red-600',
  suspended: 'bg-amber-100 text-amber-700',
};
const STATUS_LABEL: Record<TontineStatus, string> = {
  recruiting: 'Recrutement', active: 'Active', completed: 'Terminée', cancelled: 'Annulée', suspended: 'Suspendue',
};

function StatusBadge({ status }: { status: TontineStatus }) {
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

function MembersProgress({ current, total }: { current: number; total: number }) {
  const pct = total ? (current / total) * 100 : 0;
  return (
    <div className="flex items-center gap-2 min-w-[90px]">
      <div className="flex-1 bg-gray-100 rounded-full h-1.5">
        <div className="h-1.5 rounded-full bg-green-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-600 font-medium w-10">{current}/{total}</span>
    </div>
  );
}

// ─── Detail Panel ─────────────────────────────────────────────────────────────

function DetailPanel({ tontine, onClose, onAction }: {
  tontine: TontineDetail;
  onClose: () => void;
  onAction: (id: string, action: string) => void;
}) {
  const [tab, setTab] = useState<'members' | 'timeline'>('members');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div>
            <div className="flex items-center gap-2">
              <p className="font-bold text-gray-900">{tontine.name}</p>
              <StatusBadge status={tontine.status} />
              {tontine.ai_optimized && <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-xs font-medium">IA</span>}
              {tontine.is_sharia_compliant && <span className="px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-medium">Halal</span>}
            </div>
            <p className="text-xs text-gray-400 mt-0.5">Créateur : {tontine.creator_name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4">
          {/* KPIs */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Montant/cycle', value: `${fmt(tontine.amount_per_cycle)} TND` },
              { label: 'Membres', value: `${tontine.current_members}/${tontine.total_members}` },
              { label: 'Cycle courant', value: tontine.current_cycle > 0 ? `${tontine.current_cycle}/${tontine.total_members}` : '—' },
              { label: 'Circulation totale', value: `${fmt(tontine.total_circulation)} TND` },
              { label: 'Pénalité retard', value: `${tontine.late_fee_percent}%` },
              { label: 'Fonds mutuel', value: `${tontine.mutual_fund_percent}%` },
            ].map(({ label, value }) => (
              <div key={label} className="bg-gray-50 rounded-xl p-3">
                <p className="text-xs text-gray-400 mb-1">{label}</p>
                <p className="font-semibold text-gray-800 text-sm">{value}</p>
              </div>
            ))}
          </div>

          {/* Admin actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs text-gray-400 font-semibold uppercase tracking-wider mr-1">Actions admin :</p>
            {tontine.status === 'active' && (
              <button onClick={() => onAction(tontine.id, 'suspend')} className="px-3 py-1.5 text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg font-medium">
                Suspendre
              </button>
            )}
            {tontine.status === 'suspended' && (
              <button onClick={() => onAction(tontine.id, 'reactivate')} className="px-3 py-1.5 text-xs bg-green-50 hover:bg-green-100 text-green-700 rounded-lg font-medium">
                Réactiver
              </button>
            )}
            {tontine.status === 'active' && (
              <button onClick={() => onAction(tontine.id, 'next_cycle')} className="flex items-center gap-1 px-3 py-1.5 text-xs bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-medium">
                <TrendingUp size={12} /> Forcer cycle suivant
              </button>
            )}
            <button onClick={() => onAction(tontine.id, 'export')} className="flex items-center gap-1 px-3 py-1.5 text-xs bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg font-medium">
              <Download size={12} /> Exporter
            </button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-100">
            {(['members', 'timeline'] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)}
                className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === t ? 'border-green-600 text-green-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                {t === 'members' ? `Membres (${tontine.members.length})` : 'Chronologie'}
              </button>
            ))}
          </div>

          {tab === 'members' && (
            <div className="space-y-2">
              {tontine.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between bg-gray-50 rounded-xl p-3">
                  <div className="flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-xs font-bold">
                      #{m.pass_order}
                    </div>
                    <div>
                      <p className="font-medium text-sm text-gray-800">{m.user_name}</p>
                      <p className="text-xs text-gray-400">{m.phone}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${m.has_paid_current_cycle ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                      {m.has_paid_current_cycle ? 'Payé' : 'En retard'}
                    </span>
                    <span className="text-xs text-gray-400">Score {m.reliability_score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'timeline' && (
            <div className="space-y-2">
              {tontine.payment_timeline.map((p) => (
                <div key={p.cycle} className="flex items-center gap-3 bg-gray-50 rounded-xl p-3">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${p.cycle <= tontine.current_cycle ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-500'}`}>
                    {p.cycle}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-800">{p.payout_user}</p>
                    <p className="text-xs text-gray-400">{fmtDate(p.date)}</p>
                  </div>
                  <span className="font-semibold text-green-700 text-sm">{fmt(p.amount)} TND</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Tontines() {
  const [tontines, setTontines] = useState<AdminTontine[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [selected, setSelected] = useState<TontineDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<TontineStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000); };

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<{ items: (AdminTontine & { creator_id?: string })[] }>('/admin/tontines');
      const normalized = (res.data.items ?? []).map((t) => ({
        ...t,
        creator_name: t.creator_name ?? t.creator_id ?? '—',
      }));
      setTontines(normalized);
      setIsDemo(false);
    } catch {
      setTontines(SEED);
      setIsDemo(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await api.get<TontineDetail>(`/admin/tontines/${id}`);
      setSelected(res.data);
    } catch {
      const t = tontines.find((x) => x.id === id);
      setSelected(t ? { ...SEED_DETAIL, ...t } : SEED_DETAIL);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAction = async (tontineId: string, action: string) => {
    try {
      if (action === 'export') {
        showToast('Export en cours…');
        return;
      }
      await api.put(`/admin/tontines/${tontineId}`, { action });
      showToast(`Action "${action}" effectuée`);
      setSelected(null);
      load();
    } catch {
      if (action === 'suspend') {
        setTontines((prev) => prev.map((t) => t.id === tontineId ? { ...t, status: 'suspended' as TontineStatus } : t));
      } else if (action === 'reactivate') {
        setTontines((prev) => prev.map((t) => t.id === tontineId ? { ...t, status: 'active' as TontineStatus } : t));
      } else if (action === 'next_cycle') {
        setTontines((prev) => prev.map((t) => t.id === tontineId ? { ...t, current_cycle: t.current_cycle + 1 } : t));
      }
      showToast(`Action "${action}" effectuée (démo)`);
      setSelected(null);
    }
  };

  const filtered = useMemo(() => tontines.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (search && !t.name.toLowerCase().includes(search.toLowerCase()) && !t.creator_name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [tontines, statusFilter, search]);

  const columns = useMemo<ColumnDef<AdminTontine, unknown>[]>(() => [
    {
      id: 'name', header: 'Nom', accessorKey: 'name',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-gray-900 text-sm">{row.original.name}</p>
          <p className="text-xs text-gray-400">{row.original.creator_name}</p>
        </div>
      ),
    },
    {
      id: 'amount', header: 'Montant/cycle', accessorKey: 'amount_per_cycle',
      cell: ({ getValue }) => <span className="font-semibold text-gray-800">{fmt(getValue() as number)} TND</span>,
    },
    {
      id: 'members', header: 'Membres', accessorKey: 'current_members',
      cell: ({ row }) => <MembersProgress current={row.original.current_members} total={row.original.total_members} />,
    },
    {
      id: 'cycle', header: 'Cycle', accessorKey: 'current_cycle',
      cell: ({ row }) => (
        <span className="text-gray-600 text-sm">
          {row.original.current_cycle > 0 ? `${row.original.current_cycle}/${row.original.total_members}` : '—'}
        </span>
      ),
    },
    {
      id: 'circulation', header: 'Circulation', accessorKey: 'total_circulation',
      cell: ({ getValue }) => <span className="font-semibold text-green-700">{fmt(getValue() as number)} TND</span>,
    },
    {
      id: 'flags', header: 'Options',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {row.original.ai_optimized && <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded text-xs font-medium">IA</span>}
          {row.original.is_sharia_compliant && <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded text-xs font-medium">Halal</span>}
        </div>
      ),
    },
    {
      id: 'status', header: 'Statut', accessorKey: 'status',
      cell: ({ getValue }) => <StatusBadge status={getValue() as TontineStatus} />,
    },
    {
      id: 'actions', header: '',
      cell: ({ row }) => (
        <button onClick={() => openDetail(row.original.id)} className="px-2 py-1 text-xs rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium flex items-center gap-1">
          <Users size={12} /> Détail
        </button>
      ),
    },
  ], [tontines]);

  const statuses: (TontineStatus | 'all')[] = ['all', 'recruiting', 'active', 'completed', 'suspended', 'cancelled'];

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-gray-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-sm">{toast}</div>
      )}
      {selected && <DetailPanel tontine={selected} onClose={() => setSelected(null)} onAction={handleAction} />}
      {detailLoading && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/20">
          <div className="bg-white rounded-xl px-6 py-4 text-sm text-gray-600">Chargement…</div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Gestion des tontines</h1>
          <p className="text-sm text-gray-400">{filtered.length} tontines</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-xl bg-white border border-gray-200 hover:bg-gray-50">
          <RefreshCw size={15} /> Actualiser
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <input type="text" placeholder="Nom, créateur…" value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/30" />
        </div>
        <div className="flex rounded-xl border border-gray-200 overflow-hidden text-xs">
          {statuses.map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-2 font-medium capitalize transition-colors ${statusFilter === s ? 'bg-green-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
              {s === 'all' ? 'Toutes' : STATUS_LABEL[s as TontineStatus]}
            </button>
          ))}
        </div>
        {(search || statusFilter !== 'all') && (
          <button onClick={() => { setSearch(''); setStatusFilter('all'); }} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600">
            <X size={13} /> Réinitialiser
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <DataTable data={filtered} columns={columns} isLoading={isLoading} emptyMessage="Aucune tontine trouvée" pageSize={10} />
      </div>

      {/* Summary */}
      {!isLoading && (
        <div className="grid grid-cols-5 gap-3">
          {[
            { label: 'Total', value: tontines.length, color: 'text-gray-700' },
            { label: 'Recrutement', value: tontines.filter((t) => t.status === 'recruiting').length, color: 'text-blue-600' },
            { label: 'Actives', value: tontines.filter((t) => t.status === 'active').length, color: 'text-green-700' },
            { label: 'Terminées', value: tontines.filter((t) => t.status === 'completed').length, color: 'text-gray-400' },
            { label: 'Suspendues', value: tontines.filter((t) => t.status === 'suspended').length, color: 'text-amber-600' },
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
