import { useEffect, useMemo, useState } from 'react';
import { Brain, TrendingUp, Award, RefreshCw } from 'lucide-react';
import { type ColumnDef } from '@tanstack/react-table';
import StatCard from '../components/StatCard';
import DataTable from '../components/DataTable';
import api from '../services/api';

interface ScoredMember {
  id: string;
  full_name: string;
  phone: string;
  reliability_score: number;
  total_cycles_completed: number;
  total_cycles_defaulted: number;
  ehouwiya_verified: boolean;
  micro_credit_eligible: boolean;
}

const SEED: ScoredMember[] = [
  { id: '1', full_name: 'Fatma Ben Ali', phone: '+21698765432', reliability_score: 92, total_cycles_completed: 5, total_cycles_defaulted: 0, ehouwiya_verified: true, micro_credit_eligible: true },
  { id: '2', full_name: 'Mohamed Trabelsi', phone: '+21622345678', reliability_score: 78, total_cycles_completed: 3, total_cycles_defaulted: 0, ehouwiya_verified: true, micro_credit_eligible: true },
  { id: '3', full_name: 'Sonia Gharbi', phone: '+21698888888', reliability_score: 65, total_cycles_completed: 2, total_cycles_defaulted: 0, ehouwiya_verified: true, micro_credit_eligible: true },
  { id: '4', full_name: 'Ahmed Chabbi', phone: '+21655554444', reliability_score: 48, total_cycles_completed: 1, total_cycles_defaulted: 1, ehouwiya_verified: false, micro_credit_eligible: false },
  { id: '5', full_name: 'Leila Mansouri', phone: '+21677778888', reliability_score: 84, total_cycles_completed: 4, total_cycles_defaulted: 0, ehouwiya_verified: true, micro_credit_eligible: true },
];

const tier = (score: number) =>
  score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : 'D';

const tierColor = (t: string) =>
  t === 'A' ? 'bg-emerald-50 text-emerald-700'
  : t === 'B' ? 'bg-blue-50 text-blue-700'
  : t === 'C' ? 'bg-amber-50 text-amber-700'
  : 'bg-red-50 text-red-700';

export default function AIScoring() {
  const [rows, setRows] = useState<ScoredMember[]>(SEED);
  const [loading, setLoading] = useState(false);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ items: ScoredMember[] }>('/admin/users', {
        params: { limit: 50, sort: 'reliability_score' },
      });
      const items = data.items ?? [];
      if (items.length > 0) setRows(items);
    } catch {
      // fallback to seed
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const stats = useMemo(() => {
    const avg =
      rows.length > 0 ? Math.round(rows.reduce((s, r) => s + r.reliability_score, 0) / rows.length) : 0;
    const eligible = rows.filter((r) => r.micro_credit_eligible).length;
    const tierA = rows.filter((r) => r.reliability_score >= 80).length;
    return { avg, eligible, tierA };
  }, [rows]);

  const columns: ColumnDef<ScoredMember>[] = [
    {
      accessorKey: 'full_name',
      header: 'Membre',
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-gray-900">{row.original.full_name}</div>
          <div className="text-xs text-gray-400">{row.original.phone}</div>
        </div>
      ),
    },
    {
      accessorKey: 'reliability_score',
      header: 'Score IA',
      cell: ({ getValue }) => {
        const score = getValue() as number;
        const t = tier(score);
        return (
          <div className="flex items-center gap-2">
            <span className="font-bold text-gray-900">{score}/100</span>
            <span className={`px-2 py-0.5 rounded text-xs font-bold ${tierColor(t)}`}>{t}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'total_cycles_completed',
      header: 'Cycles ✓',
      cell: ({ getValue }) => <span className="text-emerald-600 font-semibold">{getValue() as number}</span>,
    },
    {
      accessorKey: 'total_cycles_defaulted',
      header: 'Défauts',
      cell: ({ getValue }) => {
        const n = getValue() as number;
        return <span className={n > 0 ? 'text-red-600 font-semibold' : 'text-gray-400'}>{n}</span>;
      },
    },
    {
      accessorKey: 'ehouwiya_verified',
      header: 'e-Houwiya',
      cell: ({ getValue }) =>
        (getValue() as boolean) ? (
          <span className="text-xs px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded">✓ Vérifié</span>
        ) : (
          <span className="text-xs px-2 py-0.5 bg-gray-50 text-gray-500 rounded">Non vérifié</span>
        ),
    },
    {
      accessorKey: 'micro_credit_eligible',
      header: 'Micro-crédit',
      cell: ({ getValue }) =>
        (getValue() as boolean) ? (
          <span className="text-xs px-2 py-0.5 bg-purple-50 text-purple-700 rounded font-semibold">Éligible</span>
        ) : (
          <span className="text-xs px-2 py-0.5 bg-gray-50 text-gray-500 rounded">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Scores IA</h1>
          <p className="text-sm text-gray-500 mt-1">
            Profils de fiabilité calculés par le moteur de scoring alternatif.
          </p>
        </div>
        <button
          onClick={fetchAll}
          className="flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg hover:bg-gray-50"
        >
          <RefreshCw className="w-4 h-4" />
          Recalculer
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Score moyen"
          value={`${stats.avg}/100`}
          subtitle="Population active"
          iconBg="#EEEDFE"
          icon={<Brain className="w-5 h-5" style={{ color: '#534AB7' }} />}
        />
        <StatCard
          title="Tier A (≥80)"
          value={stats.tierA}
          subtitle="Membres premium"
          iconBg="#E1F5EE"
          icon={<Award className="w-5 h-5" style={{ color: '#1D9E75' }} />}
        />
        <StatCard
          title="Éligibles micro-crédit"
          value={stats.eligible}
          subtitle="Pipeline bancaire"
          iconBg="#FFF7E6"
          icon={<TrendingUp className="w-5 h-5" style={{ color: '#EF9F27' }} />}
        />
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900">Classement des membres</h2>
        </div>
        <DataTable<ScoredMember> data={rows} columns={columns} isLoading={loading} />
      </div>
    </div>
  );
}
