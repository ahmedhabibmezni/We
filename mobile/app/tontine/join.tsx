import { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Zap, Clock } from 'lucide-react-native';
import { Colors } from '../../constants/Colors';
import api from '../../services/api';
import ContractPreview from '../../components/ContractPreview';

const URGENCY_LABELS: Record<number, { label: string; icon: string; desc: string }> = {
  1: { label: 'Très urgent', icon: '🔴', desc: 'J\'ai besoin de l\'argent le plus tôt possible' },
  2: { label: 'Urgent', icon: '🟠', desc: 'Dès que possible' },
  3: { label: 'Neutre', icon: '🟡', desc: 'Pas de préférence particulière' },
  4: { label: 'Flexible', icon: '🟢', desc: 'Je peux attendre' },
  5: { label: 'Très flexible', icon: '🔵', desc: 'Je préfère passer en dernier' },
};

export default function JoinTontine() {
  const router = useRouter();
  const { id, name, amount, members, sign_only } = useLocalSearchParams<{
    id: string;
    name: string;
    amount: string;
    members: string;
    sign_only?: string;
  }>();

  const totalMembers = parseInt(members ?? '0', 10);
  const amountNum = parseFloat(amount ?? '0');

  const [desiredMonth, setDesiredMonth] = useState(1);
  const [urgency, setUrgency] = useState(3);
  const [aiOrder, setAiOrder] = useState<number | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [showContract, setShowContract] = useState(sign_only === 'true');
  const [joinedMemberId, setJoinedMemberId] = useState<string | null>(null);

  useEffect(() => {
    if (!id || sign_only === 'true') return;
    fetchAiOrder();
  }, [desiredMonth, urgency]);

  const fetchAiOrder = async () => {
    if (!id) return;
    setAiLoading(true);
    try {
      const res = await api.post<{ suggested_pass_order: number }>(`/tontines/${id}/optimize`, {
        desired_pass_month: desiredMonth,
        urgency_level: urgency,
      });
      setAiOrder(res.data.suggested_pass_order);
    } catch {
      setAiOrder(null);
    } finally {
      setAiLoading(false);
    }
  };

  const handleJoin = async () => {
    setJoining(true);
    try {
      const res = await api.post<{ member: { id: string } }>(`/tontines/${id}/join`, {
        desired_pass_month: desiredMonth,
        urgency_level: urgency,
      });
      setJoinedMemberId(res.data.member?.id ?? null);
      setShowContract(true);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erreur lors de l\'adhésion';
      Alert.alert('Erreur', msg);
    } finally {
      setJoining(false);
    }
  };

  const handleContractSigned = () => {
    setShowContract(false);
    router.replace(`/tontine/${id}`);
  };

  if (showContract) {
    return (
      <ContractPreview
        tontineId={id}
        tontineName={name}
        onSigned={handleContractSigned}
        onCancel={() => {
          setShowContract(false);
          if (sign_only !== 'true') router.back();
          else router.replace(`/tontine/${id}`);
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Rejoindre</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Tontine summary */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryName}>{name}</Text>
          <View style={styles.summaryStats}>
            <SummaryStat icon="💰" label="Cotisation" value={`${amountNum.toFixed(0)} TND/mois`} />
            <SummaryStat icon="👥" label="Membres" value={`${totalMembers} personnes`} />
            <SummaryStat icon="🎁" label="Vous recevrez" value={`${(amountNum * (totalMembers - 1) * 0.98).toFixed(0)} TND`} />
          </View>
        </View>

        {/* Desired pass month */}
        <Text style={styles.sectionLabel}>Mois souhaité pour recevoir l'argent</Text>
        <Text style={styles.sectionDesc}>Choisissez à quel mois vous souhaitez recevoir la cagnotte (l'IA optimisera selon tous les membres)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthRow}>
          {Array.from({ length: totalMembers }, (_, i) => i + 1).map((m) => (
            <TouchableOpacity
              key={m}
              style={[styles.monthChip, desiredMonth === m && styles.monthChipActive]}
              onPress={() => setDesiredMonth(m)}
            >
              <Text style={[styles.monthNum, desiredMonth === m && styles.monthNumActive]}>Mois {m}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Urgency slider */}
        <Text style={styles.sectionLabel}>Niveau d'urgence</Text>
        <View style={styles.urgencyGrid}>
          {[1, 2, 3, 4, 5].map((level) => {
            const u = URGENCY_LABELS[level];
            return (
              <TouchableOpacity
                key={level}
                style={[styles.urgencyChip, urgency === level && styles.urgencyChipActive]}
                onPress={() => setUrgency(level)}
              >
                <Text style={styles.urgencyIcon}>{u.icon}</Text>
                <Text style={[styles.urgencyLabel, urgency === level && styles.urgencyLabelActive]}>{u.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {URGENCY_LABELS[urgency] && (
          <Text style={styles.urgencyDesc}>{URGENCY_LABELS[urgency].desc}</Text>
        )}

        {/* AI suggested order */}
        <View style={styles.aiCard}>
          <View style={styles.aiCardHeader}>
            <Zap size={16} color={Colors.primary} />
            <Text style={styles.aiCardTitle}>Ordre suggéré par l'IA</Text>
            {aiLoading && <ActivityIndicator size="small" color={Colors.primary} />}
          </View>
          {aiOrder != null ? (
            <View style={styles.aiOrderDisplay}>
              <Text style={styles.aiOrderNum}>#{aiOrder}</Text>
              <Text style={styles.aiOrderDesc}>sur {totalMembers} membres</Text>
            </View>
          ) : !aiLoading ? (
            <Text style={styles.aiOrderMuted}>L'IA calculera votre ordre après avoir analysé tous les membres</Text>
          ) : null}
          <View style={styles.aiNote}>
            <Clock size={12} color={Colors.textMuted} />
            <Text style={styles.aiNoteText}>L'ordre final sera confirmé au démarrage de la tontine</Text>
          </View>
        </View>

        {/* Join button */}
        <TouchableOpacity
          style={[styles.joinBtn, joining && styles.joinBtnDisabled]}
          onPress={handleJoin}
          disabled={joining}
          activeOpacity={0.85}
        >
          {joining ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.joinBtnText}>Rejoindre & Signer le contrat →</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.legalNote}>
          En cliquant, vous serez redirigé vers la signature électronique via e-Houwiya conformément à la Loi n° 2000-83 du 9 août 2000.
        </Text>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryStat({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={styles.summaryStat}>
      <Text style={styles.summaryStatIcon}>{icon}</Text>
      <Text style={styles.summaryStatLabel}>{label}</Text>
      <Text style={styles.summaryStatValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  navTitle: { fontSize: 18, fontWeight: '700', color: Colors.text },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  summaryCard: {
    backgroundColor: Colors.primaryDark,
    borderRadius: 20,
    padding: 20,
    marginBottom: 24,
  },
  summaryName: { fontSize: 20, fontWeight: '800', color: '#fff', marginBottom: 16 },
  summaryStats: { flexDirection: 'row', gap: 12 },
  summaryStat: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: 12 },
  summaryStatIcon: { fontSize: 20, marginBottom: 4 },
  summaryStatLabel: { fontSize: 10, color: 'rgba(255,255,255,0.6)', marginBottom: 2 },
  summaryStatValue: { fontSize: 13, fontWeight: '700', color: '#fff', textAlign: 'center' },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: 4,
  },
  sectionDesc: { fontSize: 12, color: Colors.textMuted, marginBottom: 12, lineHeight: 18 },
  monthRow: { gap: 8, marginBottom: 24 },
  monthChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  monthChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  monthNum: { fontSize: 13, fontWeight: '600', color: Colors.text },
  monthNumActive: { color: '#fff' },
  urgencyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  urgencyChip: {
    flex: 1,
    minWidth: '30%',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  urgencyChipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  urgencyIcon: { fontSize: 18, marginBottom: 4 },
  urgencyLabel: { fontSize: 11, fontWeight: '600', color: Colors.textMuted, textAlign: 'center' },
  urgencyLabelActive: { color: Colors.primary },
  urgencyDesc: { fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginBottom: 20 },
  aiCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: Colors.primaryLight,
  },
  aiCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  aiCardTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: Colors.text },
  aiOrderDisplay: { alignItems: 'center', paddingVertical: 12 },
  aiOrderNum: { fontSize: 40, fontWeight: '800', color: Colors.primary },
  aiOrderDesc: { fontSize: 13, color: Colors.textMuted },
  aiOrderMuted: { fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginBottom: 8 },
  aiNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background,
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
  },
  aiNoteText: { fontSize: 11, color: Colors.textMuted, flex: 1 },
  joinBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
    marginBottom: 12,
  },
  joinBtnDisabled: { opacity: 0.6 },
  joinBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  legalNote: {
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 12,
  },
});
