import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import GovernmentHeader from '../components/GovernmentHeader';
import EHouwiyaBrand from '../components/EHouwiyaBrand';
import OperatorFooter from '../components/OperatorFooter';

export default function Callback() {
  const [params] = useSearchParams();
  const code = params.get('code');
  const error = params.get('error');

  useEffect(() => {
    const t = setTimeout(() => window.close(), 4000);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="eh-shell">
      <GovernmentHeader />
      <EHouwiyaBrand />
      <main className="eh-main">
        <div className="eh-card">
          <div className="eh-card-body">
            {error ? (
              <div className="eh-success">
                <div
                  className="eh-success-icon"
                  style={{ background: 'var(--eh-red)' }}
                >
                  ✕
                </div>
                <h2>Autorisation refusée</h2>
                <p>Vous avez refusé le partage de vos données. Vous pouvez fermer cette fenêtre.</p>
              </div>
            ) : (
              <div className="eh-success">
                <div className="eh-success-icon">✓</div>
                <h2>Identité vérifiée</h2>
                <p>
                  Votre identité a été partagée avec succès. Vous pouvez fermer cette fenêtre et
                  retourner à l'application.
                </p>
                {code && (
                  <code style={{ marginTop: 12, fontSize: 11, color: 'var(--eh-muted)' }}>
                    Code : {code.substring(0, 24)}…
                  </code>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
      <OperatorFooter />
    </div>
  );
}
