export default function GovernmentHeader() {
  return (
    <header className="gov-header">
      <div className="gov-band">
        <div className="gov-band-inner">
          <span>République Tunisienne · Service Officiel</span>
          <span className="ar">الجمهورية التونسية · خدمة رسمية</span>
        </div>
      </div>
      <div className="gov-main">
        <TunisianFlag />
        <div className="gov-titles">
          <div className="gov-fr">
            <strong>République Tunisienne</strong>
            Ministère des Technologies de la Communication
          </div>
          <div className="gov-ar">
            <strong>الجمهورية التونسية</strong>
            وزارة تكنولوجيات الاتصال
          </div>
        </div>
      </div>
    </header>
  );
}

function TunisianFlag() {
  return (
    <svg
      className="gov-flag"
      viewBox="0 0 60 40"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Drapeau de la Tunisie"
    >
      <rect width="60" height="40" fill="#E70013" />
      <circle cx="30" cy="20" r="11" fill="#fff" />
      <circle cx="30" cy="20" r="8" fill="#E70013" />
      <circle cx="32.5" cy="20" r="6.5" fill="#fff" />
      <polygon
        points="30,15.5 30.95,18.05 33.65,18.05 31.5,19.65 32.4,22.2 30,20.6 27.6,22.2 28.5,19.65 26.35,18.05 29.05,18.05"
        fill="#E70013"
      />
    </svg>
  );
}
