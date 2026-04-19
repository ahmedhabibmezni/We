import GovernmentHeader from '../components/GovernmentHeader';
import EHouwiyaBrand from '../components/EHouwiyaBrand';
import OperatorFooter from '../components/OperatorFooter';

export default function Home() {
  return (
    <div className="eh-shell">
      <GovernmentHeader />
      <EHouwiyaBrand />
      <main className="eh-main">
        <div style={{ width: '100%', maxWidth: 720 }}>
          <div className="eh-hero">
            <h1>Votre Identité Numérique Tunisienne</h1>
            <div className="ar-h1">هويتك الرقمية التونسية</div>
            <p>
              e-Houwiya vous permet de prouver votre identité en ligne auprès des services publics
              et des partenaires privés agréés, en toute sécurité et conformément à la loi
              n° 2000-83.
            </p>
          </div>

          <div className="eh-hero">
            <div className="features">
              <div className="feature">
                <h3>🛡️ Sécurité maximale</h3>
                <p>Chiffrement TUNTRUST de bout en bout. Vos données restent protégées.</p>
              </div>
              <div className="feature">
                <h3>📱 Mobile-first</h3>
                <p>Connexion via votre numéro de téléphone Tunisie Télécom, Ooredoo ou Orange.</p>
              </div>
              <div className="feature">
                <h3>⚖️ Valeur légale</h3>
                <p>Signature électronique reconnue par la loi tunisienne.</p>
              </div>
            </div>
          </div>
        </div>
      </main>
      <OperatorFooter />
    </div>
  );
}
