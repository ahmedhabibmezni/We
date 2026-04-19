export default function OperatorFooter() {
  return (
    <footer className="eh-footer">
      <div className="eh-footer-inner">
        <div className="eh-operators">
          <span style={{ color: '#999', fontSize: 12, fontWeight: 600 }}>
            Opérateurs partenaires :
          </span>
          <div className="eh-operator">
            <span className="eh-operator-dot op-tt" />
            Tunisie Télécom
          </div>
          <div className="eh-operator">
            <span className="eh-operator-dot op-ooredoo" />
            Ooredoo
          </div>
          <div className="eh-operator">
            <span className="eh-operator-dot op-orange" />
            Orange
          </div>
        </div>

        <div className="eh-footer-meta">
          <div>
            <a href="#">Mentions légales</a>
            <a href="#">Politique de confidentialité</a>
            <a href="#">Aide · مساعدة</a>
          </div>
          <div>
            © {new Date().getFullYear()} TUNTRUST · Agence Nationale de Certification Électronique
          </div>
        </div>

        <div className="eh-watermark">
          ⚠ Environnement de démonstration · Hackathon Finnovo 2026 · Non-officiel
        </div>
      </div>
    </footer>
  );
}
