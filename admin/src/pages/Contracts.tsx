import { useEffect, useMemo, useState } from 'react';
import { type ColumnDef } from '@tanstack/react-table';
import { FileText, ShieldCheck, Search, Download } from 'lucide-react';
import { format } from 'date-fns';
import StatCard from '../components/StatCard';
import DataTable from '../components/DataTable';
import api from '../services/api';

interface ContractRow {
  id: string;
  tontine_id: string;
  tontine_name: string;
  member_name: string;
  contract_version: string;
  signed_at: string | null;
  expires_at: string | null;
  is_valid: boolean;
  pdf_url: string | null;
  contract_hash: string;
}

const SEED: ContractRow[] = [
  { id: 'c1', tontine_id: 't1', tontine_name: 'Tontine Tunis Centre', member_name: 'Fatma Ben Ali', contract_version: 'v1.0', signed_at: '2026-03-15T10:30:00Z', expires_at: '2027-03-15T10:30:00Z', is_valid: true, pdf_url: '#', contract_hash: 'a1b2c3d4e5f6' },
  { id: 'c2', tontine_id: 't1', tontine_name: 'Tontine Tunis Centre', member_name: 'Mohamed Trabelsi', contract_version: 'v1.0', signed_at: '2026-03-16T14:12:00Z', expires_at: '2027-03-16T14:12:00Z', is_valid: true, pdf_url: '#', contract_hash: 'b2c3d4e5f6a1' },
  { id: 'c3', tontine_id: 't2', tontine_name: 'Tontine Sfax Artisans', member_name: 'Sonia Gharbi', contract_version: 'v1.0', signed_at: '2026-03-20T09:00:00Z', expires_at: '2027-03-20T09:00:00Z', is_valid: true, pdf_url: '#', contract_hash: 'c3d4e5f6a1b2' },
  { id: 'c4', tontine_id: 't3', tontine_name: 'Tontine Diaspora Paris', member_name: 'Ahmed Chabbi', contract_version: 'v1.0', signed_at: null, expires_at: null, is_valid: false, pdf_url: null, contract_hash: '' },
];

export default function Contracts() {
  const [rows, setRows] = useState<ContractRow[]>(SEED);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const { data } = await api.get<{ items: ContractRow[] }>('/admin/contracts');
        const items = data.items ?? [];
        if (items.length > 0) setRows(items);
      } catch {
        // fallback to seed
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.member_name.toLowerCase().includes(q) ||
        r.tontine_name.toLowerCase().includes(q) ||
        r.contract_hash.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const stats = useMemo(() => {
    const signed = rows.filter((r) => r.signed_at).length;
    const valid = rows.filter((r) => r.is_valid).length;
    return { total: rows.length, signed, valid };
  }, [rows]);

  const columns: ColumnDef<ContractRow>[] = [
    {
      accessorKey: 'member_name',
      header: 'Signataire',
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-gray-900">{row.original.member_name}</div>
          <div className="text-xs text-gray-400">{row.original.tontine_name}</div>
        </div>
      ),
    },
    {
      accessorKey: 'contract_version',
      header: 'Version',
      cell: ({ getValue }) => <span className="text-gray-600 text-xs">{getValue() as string}</span>,
    },
    {
      accessorKey: 'signed_at',
      header: 'Signé le',
      cell: ({ getValue }) => {
        const v = getValue() as string | null;
        return v ? (
          <span className="text-gray-700 text-xs">{format(new Date(v), 'dd/MM/yyyy HH:mm')}</span>
        ) : (
          <span className="text-amber-600 text-xs font-semibold">En attente</span>
        );
      },
    },
    {
      accessorKey: 'is_valid',
      header: 'Statut',
      cell: ({ getValue }) =>
        (getValue() as boolean) ? (
          <span className="px-2 py-0.5 text-xs bg-emerald-50 text-emerald-700 rounded font-semibold">
            ✓ Valide
          </span>
        ) : (
          <span className="px-2 py-0.5 text-xs bg-gray-50 text-gray-500 rounded">Inactif</span>
        ),
    },
    {
      accessorKey: 'contract_hash',
      header: 'Hash SHA256',
      cell: ({ getValue }) => (
        <span className="text-xs font-mono text-gray-400">{(getValue() as string).slice(0, 12) || '—'}…</span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        row.original.pdf_url ? (
          <a
            href={row.original.pdf_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs px-2 py-1 bg-gray-50 hover:bg-gray-100 rounded text-gray-700"
          >
            <Download className="w-3 h-3" /> PDF
          </a>
        ) : (
          <span className="text-xs text-gray-300">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Contrats</h1>
        <p className="text-sm text-gray-500 mt-1">
          Suivi des contrats Jam3ia signés via e-Houwiya / TunTrust.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Contrats émis"
          value={stats.total}
          subtitle="Toutes tontines"
          iconBg="#E1F5EE"
          icon={<FileText className="w-5 h-5" style={{ color: '#1D9E75' }} />}
        />
        <StatCard
          title="Signés"
          value={stats.signed}
          subtitle={`${Math.round((stats.signed / Math.max(1, stats.total)) * 100)}% du total`}
          iconBg="#EEEDFE"
          icon={<ShieldCheck className="w-5 h-5" style={{ color: '#534AB7' }} />}
        />
        <StatCard
          title="Valides aujourd'hui"
          value={stats.valid}
          subtitle="Conformes loi 2000-83"
          iconBg="#FFF7E6"
          icon={<ShieldCheck className="w-5 h-5" style={{ color: '#EF9F27' }} />}
        />
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-gray-900">Tous les contrats</h2>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher membre, tontine, hash…"
              className="pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded-lg w-72 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        </div>
        <DataTable<ContractRow> data={filtered} columns={columns} isLoading={loading} />
      </div>
    </div>
  );
}
