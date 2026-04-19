import { useLocation } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import api from '../../services/api';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/users': 'Gestion des membres',
  '/tontines': 'Gestion des tontines',
  '/wallets': 'Flux financiers',
  '/contracts': 'Contrats signés',
  '/ai-scoring': 'Score IA alternatif',
  '/settings': 'Paramètres',
};

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

const TYPE_COLOR: Record<string, string> = {
  payment_due: 'bg-amber-100 text-amber-700',
  payout_received: 'bg-green-100 text-green-700',
  contract_ready: 'bg-purple-100 text-purple-700',
  tontine_started: 'bg-blue-100 text-blue-700',
};

const SEED_NOTIFS: Notification[] = [
  { id: '1', type: 'payment_due', title: 'Paiement en retard', body: 'Mariem Chaabane — Tontine Tunis Centre (cycle 3)', is_read: false, created_at: new Date(Date.now() - 2 * 3600_000).toISOString() },
  { id: '2', type: 'tontine_started', title: 'Tontine démarrée', body: 'Tontine Diaspora Paris a atteint 10/10 membres', is_read: false, created_at: new Date(Date.now() - 5 * 3600_000).toISOString() },
  { id: '3', type: 'contract_ready', title: 'Contrat signé', body: 'Karim Jebali a signé son contrat via e-Houwiya', is_read: true, created_at: new Date(Date.now() - 24 * 3600_000).toISOString() },
];

export default function TopBar() {
  const { pathname } = useLocation();
  const title = PAGE_TITLES[pathname] ?? 'Admin';
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notification[]>(SEED_NOTIFS);
  const panelRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifs.filter((n) => !n.is_read).length;

  useEffect(() => {
    const interval = setInterval(() => setLastRefresh(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!open) return;
    api.get<{ notifications: Notification[] }>('/admin/notifications')
      .then((res) => { if (res.data.notifications?.length) setNotifs(res.data.notifications); })
      .catch(() => {/* keep seed */});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  const markAllRead = () => setNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
  const markRead = (id: string) => setNotifs((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true } : n));

  const handleRefresh = () => setLastRefresh(new Date());

  return (
    <header className="h-14 px-6 flex items-center justify-between bg-white border-b border-gray-200 shrink-0">
      <h1 className="text-base font-semibold text-gray-900">{title}</h1>

      <div className="flex items-center gap-3">
        <span className="text-xs text-gray-400 hidden sm:block">
          Actualisé à {format(lastRefresh, 'HH:mm', { locale: fr })}
        </span>

        <button
          onClick={handleRefresh}
          title="Actualiser"
          className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="23,4 23,10 17,10" />
            <polyline points="1,20 1,14 7,14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
        </button>

        {/* Notifications bell */}
        <div className="relative" ref={panelRef}>
          <button
            onClick={() => setOpen((v) => !v)}
            title="Notifications"
            className={`relative p-2 rounded-lg transition-colors ${open ? 'bg-gray-100 text-gray-700' : 'text-gray-500 hover:bg-gray-100'}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 text-white text-[9px] font-bold rounded-full flex items-center justify-center" style={{ background: '#E24B4A' }}>
                {unreadCount}
              </span>
            )}
          </button>

          {open && (
            <div className="absolute right-0 top-11 w-80 bg-white rounded-2xl shadow-xl border border-gray-100 z-50 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                <span className="text-sm font-semibold text-gray-900">Notifications</span>
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="text-xs text-green-600 hover:underline">
                    Tout marquer lu
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
                {notifs.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-8">Aucune notification</p>
                ) : notifs.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => markRead(n.id)}
                    className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors flex gap-3 ${!n.is_read ? 'bg-blue-50/40' : ''}`}
                  >
                    <span className={`mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${TYPE_COLOR[n.type] ?? 'bg-gray-100 text-gray-500'}`}>
                      {n.type.replace(/_/g, ' ')}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm truncate ${!n.is_read ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>{n.title}</p>
                      <p className="text-xs text-gray-400 truncate mt-0.5">{n.body}</p>
                      <p className="text-[10px] text-gray-300 mt-1">
                        {formatDistanceToNow(new Date(n.created_at), { addSuffix: true, locale: fr })}
                      </p>
                    </div>
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 shrink-0" />}
                  </button>
                ))}
              </div>

              <div className="px-4 py-2.5 border-t border-gray-100 text-center">
                <button onClick={() => setOpen(false)} className="text-xs text-gray-400 hover:text-gray-600">Fermer</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
