import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import GovernmentHeader from '../components/GovernmentHeader';
import EHouwiyaBrand from '../components/EHouwiyaBrand';
import OperatorFooter from '../components/OperatorFooter';

const API = (import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3000') + '/api/ehouwiya';

interface SessionInfo {
  state: string;
  app_name: string;
  scopes: string[];
  status: 'pending' | 'authorized' | 'denied' | 'consumed';
  redirect_uri: string;
}

const SCOPE_LABELS: Record<string, { fr: string; ar: string }> = {
  'identity:read': { fr: 'Nom complet et identité', ar: 'الاسم الكامل والهوية' },
  'cin:read': { fr: 'Numéro CIN (Carte d\'Identité)', ar: 'رقم بطاقة التعريف الوطنية' },
  'phone:read': { fr: 'Numéro de téléphone vérifié', ar: 'رقم الهاتف الموثق' },
  'email:read': { fr: 'Adresse e-mail', ar: 'البريد الإلكتروني' },
};

export default function AuthorizeConsent() {
  const [params] = useSearchParams();
  const state = params.get('state') ?? '';

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [digitalId, setDigitalId] = useState('EH-DEMO01');
  const [pin, setPin] = useState('');

  useEffect(() => {
    if (!state) {
      setError('Paramètre "state" manquant. Lien invalide.');
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const res = await fetch(`${API}/portal/session?state=${encodeURIComponent(state)}`);
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? 'Session introuvable ou expirée');
        }
        const data = (await res.json()) as SessionInfo;
        setSession(data);
        if (data.status !== 'pending') {
          setError('Cette demande d\'autorisation a déjà été traitée.');
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [state]);

  const handleAuthorize = async () => {
    setError(null);
    if (!/^EH-/i.test(digitalId.trim())) {
      setError('Identifiant numérique invalide. Format attendu : EH-XXXXXX');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('Le code PIN doit comporter 4 chiffres.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API}/portal/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state, digital_id: digitalId.trim().toUpperCase(), pin }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Autorisation refusée');
      window.location.href = body.redirect_url;
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(false);
    }
  };

  const handleDeny = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`${API}/portal/deny`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Erreur');
      window.location.href = body.redirect_url;
    } catch (e) {
      setError((e as Error).message);
      setSubmitting(false);
    }
  };

  return (
    <div className="eh-shell">
      <GovernmentHeader />
      <EHouwiyaBrand />
      <main className="eh-main">
        <div className="eh-card">
          <div className="eh-card-header">
            <h1>Autorisation d'accès à votre identité</h1>
            <div className="ar-title">طلب الوصول إلى هويتك الرقمية</div>
          </div>

          <div className="eh-card-body">
            {loading ? (
              <p style={{ textAlign: 'center', color: 'var(--eh-muted)', padding: '20px 0' }}>
                Chargement de la demande…
              </p>
            ) : !session ? (
              <div className="eh-error">{error ?? 'Session introuvable.'}</div>
            ) : (
              <>
                <div className="app-banner">
                  <div className="app-banner-icon">🤝</div>
                  <div className="app-banner-text">
                    <strong>{session.app_name}</strong>
                    <span>demande à vérifier votre identité · يطلب التحقق من هويتك</span>
                  </div>
                </div>

                <div className="eh-permissions">
                  <h4>Données partagées · البيانات المشاركة</h4>
                  <ul>
                    {session.scopes.map((s) => {
                      const label = SCOPE_LABELS[s] ?? { fr: s, ar: s };
                      return (
                        <li key={s}>
                          <span className="check">✓</span>
                          <span>{label.fr}</span>
                          <span className="ar">{label.ar}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="eh-field">
                  <label className="eh-label" htmlFor="digital_id">
                    Identifiant numérique <span className="ar">المعرف الرقمي</span>
                  </label>
                  <input
                    id="digital_id"
                    className="eh-input"
                    value={digitalId}
                    onChange={(e) => setDigitalId(e.target.value)}
                    placeholder="EH-XXXXXX"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <div className="eh-help">
                    Votre identifiant e-Houwiya à 8 caractères, communiqué par votre opérateur.
                  </div>
                </div>

                <div className="eh-field">
                  <label className="eh-label" htmlFor="pin">
                    Code PIN <span className="ar">الرمز السري</span>
                  </label>
                  <input
                    id="pin"
                    className="eh-input eh-pin-input"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="off"
                  />
                </div>

                <div className="eh-help-demo">
                  <strong>🧪 Mode démonstration</strong>
                  Utilisez <code>EH-DEMO01</code> avec PIN <code>0000</code> pour la démo
                  hackathon, ou n'importe quel identifiant <code>EH-XXXXXX</code> avec un PIN à 4
                  chiffres.
                </div>

                {error && <div className="eh-error">{error}</div>}

                <div className="eh-actions">
                  <button
                    className="eh-btn eh-btn-secondary"
                    onClick={handleDeny}
                    disabled={submitting}
                  >
                    Refuser · رفض
                  </button>
                  <button
                    className="eh-btn eh-btn-primary"
                    onClick={handleAuthorize}
                    disabled={submitting || !pin || !digitalId}
                  >
                    {submitting ? 'Traitement…' : 'Autoriser · موافقة'}
                  </button>
                </div>

                <div
                  style={{
                    marginTop: 16,
                    fontSize: 11,
                    color: 'var(--eh-muted)',
                    lineHeight: 1.6,
                    textAlign: 'center',
                  }}
                >
                  En autorisant, vous acceptez le partage des données ci-dessus avec{' '}
                  <strong>{session.app_name}</strong>. Cette autorisation est conforme à la loi
                  n° 2004-63 sur la protection des données personnelles.
                </div>
              </>
            )}
          </div>
        </div>
      </main>
      <OperatorFooter />
    </div>
  );
}
