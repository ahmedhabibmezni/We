import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShieldCheck, FileText, X, Download } from 'lucide-react-native';
import { Colors } from '../constants/Colors';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';

interface ContractPreviewProps {
  tontineId: string;
  tontineName: string;
  onSigned: () => void;
  onCancel: () => void;
}

type SignState = 'idle' | 'signing' | 'success' | 'error';

export default function ContractPreview({
  tontineId,
  tontineName,
  onSigned,
  onCancel,
}: ContractPreviewProps) {
  const { user } = useAuthStore();
  const [signState, setSignState] = useState<SignState>('idle');
  const [certificate, setCertificate] = useState<{
    ehouwiya_id: string;
    issued_at: string;
    expires_at: string;
    authority: string;
  } | null>(null);

  const today = new Date().toLocaleDateString('fr-TN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const handleSign = async () => {
    setSignState('signing');
    try {
      const res = await api.post<{ success: boolean; certificate: typeof certificate }>(
        `/ehouwiya/mock-verify`,
        { full_name: user?.full_name, cin: user?.cin },
      );
      if (res.data.success) {
        setCertificate(res.data.certificate);
        setSignState('success');
        setTimeout(() => {
          onSigned();
        }, 2200);
      } else {
        setSignState('error');
      }
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erreur de signature';
      Alert.alert('Erreur', msg);
      setSignState('error');
    }
  };

  if (signState === 'success') {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.successContainer}>
          <View style={styles.successIcon}>
            <ShieldCheck size={48} color={Colors.primary} />
          </View>
          <Text style={styles.successTitle}>Contrat signé !</Text>
          <Text style={styles.successSub}>Votre identité a été vérifiée via e-Houwiya</Text>

          {certificate && (
            <View style={styles.certCard}>
              <View style={styles.certHeader}>
                <ShieldCheck size={14} color={Colors.secondary} />
                <Text style={styles.certAuthority}>{certificate.authority}</Text>
              </View>
              <Text style={styles.certId}>ID : {certificate.ehouwiya_id}</Text>
              <Text style={styles.certValid}>
                Valide jusqu'au {new Date(certificate.expires_at).toLocaleDateString('fr-TN')}
              </Text>
              <View style={styles.certStatus}>
                <Text style={styles.certStatusText}>● VALIDE</Text>
              </View>
            </View>
          )}

          <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} />
          <Text style={styles.redirectText}>Redirection en cours...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onCancel} style={styles.closeBtn}>
          <X size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Contrat d'adhésion</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Contract document */}
        <View style={styles.contractDoc}>
          <View style={styles.contractDocHeader}>
            <FileText size={18} color={Colors.secondary} />
            <Text style={styles.contractDocTitle}>CONTRAT DE TONTINE NUMÉRIQUE</Text>
          </View>
          <Text style={styles.contractSubtitle}>Jam3ia Digitale — Tontine Digitale</Text>
          <Text style={styles.contractVersion}>Version v1.0 | {today}</Text>

          <View style={styles.contractDivider} />

          <ContractSection title="1. PARTIES">
            <Text style={styles.contractText}>
              Le présent contrat est conclu entre les membres de la tontine :{'\n\n'}
              <Text style={styles.contractBold}>{tontineName}</Text>
              {'\n\n'}
              Membre signataire :{'\n'}
              <Text style={styles.contractBold}>{user?.full_name ?? '—'}</Text>
              {'\n'}
              CIN : {user?.cin ?? '—'}
            </Text>
          </ContractSection>

          <ContractSection title="2. OBJET">
            <Text style={styles.contractText}>
              Les membres s'engagent à participer à un mécanisme d'épargne collective tournante (Jam3ia) géré par la plateforme Tontine Digitale, conformément aux règles définies lors de la création du groupe.
            </Text>
          </ContractSection>

          <ContractSection title="3. OBLIGATIONS">
            <ContractBullet text="Paiement mensuel avant le 5 de chaque mois" />
            <ContractBullet text="Maintien d'un solde wallet suffisant pour la cotisation" />
            <ContractBullet text="Notification immédiate en cas de difficultés de paiement" />
            <ContractBullet text="Respect de l'ordre de passage défini par l'IA ou le groupe" />
          </ContractSection>

          <ContractSection title="4. PÉNALITÉS">
            <Text style={styles.contractText}>
              Tout retard supérieur à 3 jours entraîne une pénalité de <Text style={styles.contractBold}>5% du montant</Text> de la cotisation par jour de retard, prélevée automatiquement sur le wallet.
            </Text>
          </ContractSection>

          <ContractSection title="5. FONDS MUTUEL">
            <Text style={styles.contractText}>
              2% de chaque cagnotte est prélevé et versé dans un fonds mutuel d'assurance collective destiné à couvrir les éventuels défauts de paiement.
            </Text>
          </ContractSection>

          <ContractSection title="6. CADRE LÉGAL">
            <Text style={styles.contractText}>
              Le présent contrat est régi par la <Text style={styles.contractBold}>Loi n° 2000-83 du 9 août 2000</Text> relative aux échanges et au commerce électroniques en Tunisie.{'\n\n'}
              La signature électronique est effectuée via <Text style={styles.contractBold}>e-Houwiya</Text> et certifiée par <Text style={styles.contractBold}>TUNTRUST — Agence Nationale de Certification Électronique</Text>.
            </Text>
          </ContractSection>

          <View style={styles.contractDivider} />

          <View style={styles.signatureArea}>
            <View style={styles.signatureLine}>
              <Text style={styles.signatureLabel}>Signataire</Text>
              <Text style={styles.signatureValue}>{user?.full_name ?? '—'}</Text>
            </View>
            <View style={styles.signatureLine}>
              <Text style={styles.signatureLabel}>Date</Text>
              <Text style={styles.signatureValue}>{today}</Text>
            </View>
            <View style={styles.signatureLine}>
              <Text style={styles.signatureLabel}>Méthode</Text>
              <Text style={styles.signatureValue}>e-Houwiya / TUNTRUST</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Sign button */}
      <View style={styles.footer}>
        <Text style={styles.footerNote}>
          En signant, vous acceptez l'ensemble des clauses du contrat
        </Text>
        <TouchableOpacity
          style={[styles.signBtn, signState === 'signing' && styles.signBtnDisabled]}
          onPress={handleSign}
          disabled={signState === 'signing'}
          activeOpacity={0.85}
        >
          {signState === 'signing' ? (
            <View style={styles.signBtnInner}>
              <ActivityIndicator color="#fff" size="small" />
              <Text style={styles.signBtnText}>Vérification e-Houwiya...</Text>
            </View>
          ) : (
            <View style={styles.signBtnInner}>
              <ShieldCheck size={18} color="#fff" />
              <Text style={styles.signBtnText}>Signer avec e-Houwiya</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function ContractSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.contractSection}>
      <Text style={styles.contractSectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function ContractBullet({ text }: { text: string }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.contractText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.card,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  scroll: { padding: 20, paddingBottom: 8 },
  contractDoc: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  contractDocHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  contractDocTitle: { fontSize: 13, fontWeight: '800', color: Colors.secondary, letterSpacing: 0.5 },
  contractSubtitle: { fontSize: 12, color: Colors.textMuted, marginBottom: 2 },
  contractVersion: { fontSize: 11, color: Colors.textMuted },
  contractDivider: { height: 1, backgroundColor: Colors.border, marginVertical: 16 },
  contractSection: { marginBottom: 16 },
  contractSectionTitle: { fontSize: 12, fontWeight: '800', color: Colors.text, marginBottom: 8, letterSpacing: 0.5 },
  contractText: { fontSize: 13, color: Colors.textMuted, lineHeight: 20 },
  contractBold: { fontWeight: '700', color: Colors.text },
  bulletRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  bulletDot: { fontSize: 13, color: Colors.primary, marginTop: 2 },
  signatureArea: { gap: 10 },
  signatureLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  signatureLabel: { fontSize: 12, color: Colors.textMuted },
  signatureValue: { fontSize: 12, fontWeight: '600', color: Colors.text },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.card,
  },
  footerNote: {
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    marginBottom: 12,
  },
  signBtn: {
    backgroundColor: Colors.secondary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: Colors.secondary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  signBtnDisabled: { opacity: 0.7 },
  signBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  signBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  // Success state
  successContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  successIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  successTitle: { fontSize: 28, fontWeight: '800', color: Colors.text, marginBottom: 8 },
  successSub: { fontSize: 15, color: Colors.textMuted, textAlign: 'center', marginBottom: 24 },
  certCard: {
    backgroundColor: Colors.secondaryLight,
    borderRadius: 16,
    padding: 16,
    width: '100%',
    borderWidth: 1,
    borderColor: Colors.secondary + '40',
  },
  certHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  certAuthority: { fontSize: 11, fontWeight: '700', color: Colors.secondary, flex: 1 },
  certId: { fontSize: 12, color: Colors.textMuted, marginBottom: 4 },
  certValid: { fontSize: 12, color: Colors.textMuted, marginBottom: 10 },
  certStatus: {
    backgroundColor: Colors.success + '20',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  certStatusText: { fontSize: 12, fontWeight: '800', color: Colors.success },
  redirectText: { fontSize: 13, color: Colors.textMuted, marginTop: 8 },
});
