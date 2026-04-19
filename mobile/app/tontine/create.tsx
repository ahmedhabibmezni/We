import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Minus, Plus, ChevronRight } from 'lucide-react-native';
import { Colors } from '../../constants/Colors';
import api from '../../services/api';

const AMOUNT_PRESETS = [100, 200, 300, 500, 1000];
const MIN_MEMBERS = 2;
const MAX_MEMBERS = 20;
const MIN_DURATION = 15;
const MAX_DURATION = 90;

export default function CreateTontine() {
  const router = useRouter();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState(200);
  const [customAmount, setCustomAmount] = useState('');
  const [useCustomAmount, setUseCustomAmount] = useState(false);
  const [members, setMembers] = useState(6);
  const [duration, setDuration] = useState(30);
  const [aiOptimized, setAiOptimized] = useState(true);
  const [shariaCompliant, setShariaCompliant] = useState(true);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'form' | 'preview'>('form');

  const effectiveAmount = useCustomAmount ? parseFloat(customAmount) || 0 : amount;
  const totalPayout = effectiveAmount * (members - 1) * 0.98; // 2% mutual fund
  const totalDuration = members * duration;

  const canPreview = name.trim().length >= 3 && effectiveAmount >= 10 && members >= MIN_MEMBERS;

  const handleCreate = async () => {
    setLoading(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        amount_per_cycle: effectiveAmount,
        total_members: members,
        cycle_duration_days: duration,
        ai_optimized: aiOptimized,
        is_sharia_compliant: shariaCompliant,
      };

      const res = await api.post<{ tontine: { id: string } }>('/tontines', payload);
      router.replace(`/tontine/${res.data.tontine.id}`);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Erreur lors de la création';
      Alert.alert('Erreur', msg);
    } finally {
      setLoading(false);
    }
  };

  if (step === 'preview') {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.navBar}>
          <TouchableOpacity onPress={() => setStep('form')} style={styles.backBtn}>
            <ArrowLeft size={20} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.navTitle}>Aperçu</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.previewHero}>
            <Text style={styles.previewName}>{name}</Text>
            {description ? <Text style={styles.previewDesc}>{description}</Text> : null}
          </View>

          <View style={styles.previewGrid}>
            <PreviewStat label="Cotisation" value={`${effectiveAmount.toFixed(0)} TND/mois`} />
            <PreviewStat label="Membres" value={`${members} personnes`} />
            <PreviewStat label="Cycle" value={`${duration} jours`} />
            <PreviewStat label="Durée totale" value={`~${totalDuration} jours`} />
          </View>

          <View style={styles.payoutHighlight}>
            <Text style={styles.payoutLabel}>Chaque membre recevra à son tour</Text>
            <Text style={styles.payoutAmount}>{totalPayout.toFixed(3)} TND</Text>
            <Text style={styles.payoutSub}>Déduction 2% → fonds mutuel d'assurance</Text>
          </View>

          <View style={styles.featureRow}>
            <FeatureChip active={aiOptimized} label="🤖 Ordre optimisé par IA" />
            <FeatureChip active={shariaCompliant} label="☪️ Conforme Sharia" />
          </View>

          <TouchableOpacity
            style={[styles.createBtn, loading && styles.createBtnDisabled]}
            onPress={handleCreate}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.createBtnText}>Créer la Jam3ia</Text>
                <ChevronRight size={18} color="#fff" />
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={20} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>Créer une Jam3ia</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Name */}
        <Text style={styles.sectionLabel}>Nom de la tontine *</Text>
        <TextInput
          style={styles.input}
          placeholder="ex: Tontine Famille Mezni"
          placeholderTextColor={Colors.textMuted}
          value={name}
          onChangeText={setName}
          maxLength={100}
        />

        {/* Description */}
        <Text style={styles.sectionLabel}>Description (optionnel)</Text>
        <TextInput
          style={[styles.input, styles.inputMultiline]}
          placeholder="Décrivez votre groupe..."
          placeholderTextColor={Colors.textMuted}
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={3}
          maxLength={300}
        />

        {/* Amount */}
        <Text style={styles.sectionLabel}>Cotisation mensuelle (TND) *</Text>
        <View style={styles.presetRow}>
          {AMOUNT_PRESETS.map((p) => (
            <TouchableOpacity
              key={p}
              style={[styles.preset, !useCustomAmount && amount === p && styles.presetActive]}
              onPress={() => { setAmount(p); setUseCustomAmount(false); }}
            >
              <Text style={[styles.presetText, !useCustomAmount && amount === p && styles.presetTextActive]}>
                {p}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.preset, useCustomAmount && styles.presetActive]}
            onPress={() => setUseCustomAmount(true)}
          >
            <Text style={[styles.presetText, useCustomAmount && styles.presetTextActive]}>Autre</Text>
          </TouchableOpacity>
        </View>
        {useCustomAmount && (
          <TextInput
            style={styles.input}
            placeholder="Montant en TND (ex: 750)"
            placeholderTextColor={Colors.textMuted}
            value={customAmount}
            onChangeText={setCustomAmount}
            keyboardType="numeric"
          />
        )}

        {/* Members stepper */}
        <Text style={styles.sectionLabel}>Nombre de membres *</Text>
        <View style={styles.stepperRow}>
          <TouchableOpacity
            style={[styles.stepperBtn, members <= MIN_MEMBERS && styles.stepperBtnDisabled]}
            onPress={() => setMembers((m) => Math.max(MIN_MEMBERS, m - 1))}
            disabled={members <= MIN_MEMBERS}
          >
            <Minus size={18} color={members <= MIN_MEMBERS ? Colors.border : Colors.text} />
          </TouchableOpacity>
          <View style={styles.stepperValue}>
            <Text style={styles.stepperNum}>{members}</Text>
            <Text style={styles.stepperSub}>personnes</Text>
          </View>
          <TouchableOpacity
            style={[styles.stepperBtn, members >= MAX_MEMBERS && styles.stepperBtnDisabled]}
            onPress={() => setMembers((m) => Math.min(MAX_MEMBERS, m + 1))}
            disabled={members >= MAX_MEMBERS}
          >
            <Plus size={18} color={members >= MAX_MEMBERS ? Colors.border : Colors.text} />
          </TouchableOpacity>
        </View>

        {/* Cycle duration */}
        <Text style={styles.sectionLabel}>Durée d'un cycle</Text>
        <View style={styles.stepperRow}>
          <TouchableOpacity
            style={[styles.stepperBtn, duration <= MIN_DURATION && styles.stepperBtnDisabled]}
            onPress={() => setDuration((d) => Math.max(MIN_DURATION, d - 5))}
            disabled={duration <= MIN_DURATION}
          >
            <Minus size={18} color={duration <= MIN_DURATION ? Colors.border : Colors.text} />
          </TouchableOpacity>
          <View style={styles.stepperValue}>
            <Text style={styles.stepperNum}>{duration}</Text>
            <Text style={styles.stepperSub}>jours</Text>
          </View>
          <TouchableOpacity
            style={[styles.stepperBtn, duration >= MAX_DURATION && styles.stepperBtnDisabled]}
            onPress={() => setDuration((d) => Math.min(MAX_DURATION, d + 5))}
            disabled={duration >= MAX_DURATION}
          >
            <Plus size={18} color={duration >= MAX_DURATION ? Colors.border : Colors.text} />
          </TouchableOpacity>
        </View>

        {/* Options */}
        <Text style={styles.sectionLabel}>Options</Text>
        <View style={styles.toggleCard}>
          <View style={styles.toggleRow}>
            <View>
              <Text style={styles.toggleLabel}>🤖 Ordre optimisé par IA</Text>
              <Text style={styles.toggleDesc}>L'IA détermine le meilleur ordre de passage selon les besoins de chacun</Text>
            </View>
            <Switch
              value={aiOptimized}
              onValueChange={setAiOptimized}
              trackColor={{ true: Colors.primary, false: Colors.border }}
              thumbColor="#fff"
            />
          </View>
          <View style={[styles.toggleRow, { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 12, paddingTop: 12 }]}>
            <View>
              <Text style={styles.toggleLabel}>☪️ Conforme Sharia</Text>
              <Text style={styles.toggleDesc}>Aucun intérêt ou pénalité non-conforme</Text>
            </View>
            <Switch
              value={shariaCompliant}
              onValueChange={setShariaCompliant}
              trackColor={{ true: Colors.primary, false: Colors.border }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Preview button */}
        <TouchableOpacity
          style={[styles.previewBtn, !canPreview && styles.previewBtnDisabled]}
          onPress={() => setStep('preview')}
          disabled={!canPreview}
          activeOpacity={0.85}
        >
          <Text style={styles.previewBtnText}>Aperçu et création →</Text>
        </TouchableOpacity>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function PreviewStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.previewStat}>
      <Text style={styles.previewStatLabel}>{label}</Text>
      <Text style={styles.previewStatValue}>{value}</Text>
    </View>
  );
}

function FeatureChip({ active, label }: { active: boolean; label: string }) {
  return (
    <View style={[styles.featureChip, active ? styles.featureChipActive : styles.featureChipInactive]}>
      <Text style={[styles.featureChipText, !active && styles.featureChipTextInactive]}>{label}</Text>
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
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 20,
    marginBottom: 8,
  },
  input: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.text,
  },
  inputMultiline: { minHeight: 80, textAlignVertical: 'top' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  preset: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  presetActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  presetText: { fontSize: 14, fontWeight: '600', color: Colors.text },
  presetTextActive: { color: '#fff' },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 52,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  stepperBtnDisabled: { opacity: 0.3 },
  stepperValue: { flex: 1, alignItems: 'center' },
  stepperNum: { fontSize: 26, fontWeight: '800', color: Colors.text },
  stepperSub: { fontSize: 11, color: Colors.textMuted },
  toggleCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleLabel: { fontSize: 14, fontWeight: '600', color: Colors.text, marginBottom: 2 },
  toggleDesc: { fontSize: 12, color: Colors.textMuted, maxWidth: 260 },
  previewBtn: {
    marginTop: 24,
    backgroundColor: Colors.primary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  previewBtnDisabled: { backgroundColor: Colors.border, shadowOpacity: 0 },
  previewBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  // Preview step
  previewHero: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  previewName: { fontSize: 26, fontWeight: '800', color: Colors.text, textAlign: 'center', marginBottom: 6 },
  previewDesc: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', lineHeight: 20 },
  previewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },
  previewStat: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  previewStatLabel: { fontSize: 12, color: Colors.textMuted, marginBottom: 4 },
  previewStatValue: { fontSize: 16, fontWeight: '700', color: Colors.text },
  payoutHighlight: {
    backgroundColor: Colors.primaryDark,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    marginBottom: 20,
  },
  payoutLabel: { fontSize: 13, color: 'rgba(255,255,255,0.7)', marginBottom: 4 },
  payoutAmount: { fontSize: 32, fontWeight: '800', color: '#fff', marginBottom: 4 },
  payoutSub: { fontSize: 11, color: 'rgba(255,255,255,0.5)' },
  featureRow: { flexDirection: 'row', gap: 10, marginBottom: 28 },
  featureChip: { flex: 1, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 1 },
  featureChipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  featureChipInactive: { backgroundColor: Colors.card, borderColor: Colors.border },
  featureChipText: { fontSize: 12, fontWeight: '600', color: Colors.primary, textAlign: 'center' },
  featureChipTextInactive: { color: Colors.textMuted },
  createBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  createBtnDisabled: { opacity: 0.6 },
  createBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
