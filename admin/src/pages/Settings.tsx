import { useState } from 'react';
import { Save, Bell, Lock, Database, Server } from 'lucide-react';

export default function Settings() {
  const [orgName, setOrgName] = useState('Tontine Digitale — Banque pilote');
  const [supportEmail, setSupportEmail] = useState('support@tontine-digitale.tn');
  const [maxTontineMembers, setMaxTontineMembers] = useState(20);
  const [defaultLateFee, setDefaultLateFee] = useState(5);
  const [defaultMutualFund, setDefaultMutualFund] = useState(2);
  const [enableEhouwiya, setEnableEhouwiya] = useState(true);
  const [enableNotifications, setEnableNotifications] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const handleSave = () => {
    setSavedAt(new Date());
    setTimeout(() => setSavedAt(null), 3000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Paramètres</h1>
        <p className="text-sm text-gray-500 mt-1">
          Configuration de la plateforme et des règles métier par défaut.
        </p>
      </div>

      <Section title="Organisation" icon={<Server className="w-5 h-5 text-emerald-600" />}>
        <Field label="Nom de l'établissement">
          <input
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </Field>
        <Field label="Email support">
          <input
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            type="email"
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </Field>
      </Section>

      <Section title="Règles tontines par défaut" icon={<Database className="w-5 h-5 text-purple-600" />}>
        <Field label="Membres maximum par tontine">
          <input
            type="number"
            min={2}
            max={50}
            value={maxTontineMembers}
            onChange={(e) => setMaxTontineMembers(Number(e.target.value))}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </Field>
        <Field label="Pénalité retard par défaut (%)">
          <input
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={defaultLateFee}
            onChange={(e) => setDefaultLateFee(Number(e.target.value))}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </Field>
        <Field label="Fonds mutuel par défaut (%)">
          <input
            type="number"
            min={0}
            max={20}
            step={0.5}
            value={defaultMutualFund}
            onChange={(e) => setDefaultMutualFund(Number(e.target.value))}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </Field>
      </Section>

      <Section title="Intégrations" icon={<Lock className="w-5 h-5 text-amber-600" />}>
        <Toggle
          label="e-Houwiya / TunTrust"
          description="Vérification d'identité numérique tunisienne pour la validité juridique des contrats."
          value={enableEhouwiya}
          onChange={setEnableEhouwiya}
        />
        <Toggle
          label="Notifications push"
          description="Rappels de paiement, alertes de versement, signatures de contrat."
          value={enableNotifications}
          onChange={setEnableNotifications}
        />
        <Toggle
          label="Mode maintenance"
          description="Bloque toutes les transactions sauf admin. À utiliser pour les déploiements."
          value={maintenanceMode}
          onChange={setMaintenanceMode}
          danger
        />
      </Section>

      <div className="flex items-center gap-3 sticky bottom-0 bg-white py-4 border-t border-gray-100">
        <button
          onClick={handleSave}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700"
        >
          <Save className="w-4 h-4" />
          Enregistrer les modifications
        </button>
        {savedAt && (
          <span className="text-sm text-emerald-600 flex items-center gap-1">
            <Bell className="w-4 h-4" /> Sauvegardé à {savedAt.toLocaleTimeString('fr-TN')}
          </span>
        )}
      </div>
    </div>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-600 mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function Toggle({
  label,
  description,
  value,
  onChange,
  danger = false,
}: {
  label: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
  danger?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1">
        <div className={`text-sm font-medium ${danger ? 'text-red-700' : 'text-gray-900'}`}>{label}</div>
        <div className="text-xs text-gray-500 mt-0.5">{description}</div>
      </div>
      <button
        onClick={() => onChange(!value)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
          value ? (danger ? 'bg-red-500' : 'bg-emerald-500') : 'bg-gray-200'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white transition shadow ${
            value ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}
