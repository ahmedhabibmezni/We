import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Users,
  CalendarDays,
  TrendingUp,
  Clock,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react-native';
import { Colors } from '../../constants/Colors';
import { useAuthStore } from '../../store/authStore';
import { useTontineDetail, TontineMember } from '../../hooks/useTontine';
import MemberAvatar from '../../components/MemberAvatar';

const STATUS_LABELS: Record<string, string> = {
  recruiting: 'En recrutement',
  active: 'Active',
  completed: 'Terminée',
  cancelled: 'Annulée',
  suspended: 'Suspendue',
};

const STATUS_COLORS: Record<string, string> = {
  recruiting: Colors.accent,
  active: Colors.primary,
  completed: Colors.textMuted,
  cancelled: Colors.danger,
  suspended: Colors.danger,
};

export default function TontineDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const { tontine, loading, error, refresh } = useTontineDetail(id);
  const [joining, setJoining] = useState(false);

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <BackBtn onPress={() => router.back()} />
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 60 }} />
      </SafeAreaView>
    );
  }

  if (error || !tontine) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <BackBtn onPress={() => router.back()} />
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error ?? 'Tontine introuvable'}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={refresh}>
            <Text style={styles.retryText}>Réessayer</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const isMember = tontine.my_membership != null;
  const isCreator = tontine.creator_id === user?.id;
  const spotsLeft = tontine.total_members - tontine.current_members;
  const canJoin = !isMember && !isCreator && spotsLeft > 0 && tontine.status === 'recruiting';

  const cycleProgress =
    tontine.total_members > 0
      ? Math.min(tontine.current_cycle / tontine.total_members, 1)
      : 0;

  const memberProgress = tontine.total_members > 0
    ? tontine.current_members / tontine.total_members
    : 0;

  const myMembership = tontine.my_membership;
  const daysUntilNextCycle = tontine.start_date
    ? (() => {
        const start = new Date(tontine.start_date);
        const now = new Date();
        const elapsed = Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
        const daysInCycle = tontine.cycle_duration_days;
        return daysInCycle - (elapsed % daysInCycle);
      })()
    : null;

  const totalPayout = tontine.amount_per_cycle * (tontine.total_members - 1) * (1 - tontine.mutual_fund_percent / 100);

  const handleJoin = () => {
    router.push(`/tontine/join?id=${tontine.id}&name=${encodeURIComponent(tontine.name)}&amount=${tontine.amount_per_cycle}&members=${tontine.total_members}`);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Header */}
        <BackBtn onPress={() => router.back()} />

        {/* Hero */}
        <View style={styles.hero}>
          <View style={[styles.statusBadge, { backgroundColor: STATUS_COLORS[tontine.status] + '20' }]}>
            <Text style={[styles.statusText, { color: STATUS_COLORS[tontine.status] }]}>
              ● {STATUS_LABELS[tontine.status]}
            </Text>
          </View>
          <Text style={styles.heroName}>{tontine.name}</Text>
          {tontine.description ? (
            <Text style={styles.heroDesc}>{tontine.description}</Text>
          ) : null}

          <View style={styles.heroStats}>
            <StatPill icon="💰" label={`${tontine.amount_per_cycle.toFixed(0)} TND/mois`} />
            <StatPill icon="⏱" label={`${tontine.cycle_duration_days}j / cycle`} />
            {tontine.is_sharia_compliant && <StatPill icon="☪️" label="Sharia" />}
            {tontine.ai_optimized && <StatPill icon="🤖" label="IA optimisé" />}
          </View>
        </View>

        {/* Total payout highlight */}
        <View style={styles.payoutCard}>
          <Text style={styles.payoutLabel}>Vous recevrez à votre tour</Text>
          <Text style={styles.payoutAmount}>{totalPayout.toFixed(3)} TND</Text>
          <Text style={styles.payoutSub}>({tontine.mutual_fund_percent}% déduit → fonds mutuel)</Text>
        </View>

        {/* Progress section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Progression</Text>

          <View style={styles.progressRow}>
            <Users size={14} color={Colors.textMuted} />
            <Text style={styles.progressLabel}>Membres</Text>
            <Text style={styles.progressValue}>{tontine.current_members}/{tontine.total_members}</Text>
          </View>
          <View style={styles.progressBg}>
            <View style={[styles.progressFill, { width: `${memberProgress * 100}%` as any, backgroundColor: Colors.accent }]} />
          </View>

          {tontine.status === 'active' && (
            <>
              <View style={[styles.progressRow, { marginTop: 14 }]}>
                <CalendarDays size={14} color={Colors.textMuted} />
                <Text style={styles.progressLabel}>Cycle</Text>
                <Text style={styles.progressValue}>{tontine.current_cycle}/{tontine.total_members}</Text>
              </View>
              <View style={styles.progressBg}>
                <View style={[styles.progressFill, { width: `${cycleProgress * 100}%` as any }]} />
              </View>
            </>
          )}

          {daysUntilNextCycle != null && tontine.status === 'active' && (
            <View style={styles.nextCycleRow}>
              <Clock size={13} color={Colors.primary} />
              <Text style={styles.nextCycleText}>Prochain cycle dans {daysUntilNextCycle} jours</Text>
            </View>
          )}
        </View>

        {/* My membership status */}
        {isMember && myMembership && (
          <View style={[styles.card, styles.myStatusCard]}>
            <View style={styles.myStatusHeader}>
              <ShieldCheck size={16} color={Colors.primary} />
              <Text style={styles.cardTitle}>Mon statut</Text>
              {myMembership.contract_signed && (
                <View style={styles.signedBadge}>
                  <Text style={styles.signedText}>Contrat signé ✓</Text>
                </View>
              )}
            </View>

            <View style={styles.myStatusGrid}>
              <MyStatBox
                label="Mon tour"
                value={myMembership.pass_order != null ? `#${myMembership.pass_order}` : 'À définir'}
                sub={myMembership.desired_pass_month != null ? `Souhaité: mois ${myMembership.desired_pass_month}` : undefined}
              />
              <MyStatBox
                label="Urgence"
                value={URGENCY_LABELS[myMembership.urgency_level] ?? `${myMembership.urgency_level}/5`}
              />
            </View>

            {!myMembership.contract_signed && (
              <TouchableOpacity
                style={styles.signContractBtn}
                onPress={() => router.push(`/tontine/join?id=${tontine.id}&name=${encodeURIComponent(tontine.name)}&amount=${tontine.amount_per_cycle}&members=${tontine.total_members}&sign_only=true`)}
              >
                <Text style={styles.signContractText}>Signer le contrat →</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Members list */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Membres ({tontine.current_members})</Text>
          {tontine.members.map((m) => (
            <MemberRow key={m.id} member={m} isCurrentUser={m.user_id === user?.id} />
          ))}
          {spotsLeft > 0 && (
            <View style={styles.spotsLeftRow}>
              <Text style={styles.spotsLeftText}>{spotsLeft} place{spotsLeft > 1 ? 's' : ''} disponible{spotsLeft > 1 ? 's' : ''}</Text>
            </View>
          )}
        </View>

        {/* Payment schedule placeholder */}
        {tontine.status === 'active' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Calendrier des paiements</Text>
            {tontine.members
              .filter((m) => m.pass_order != null)
              .sort((a, b) => (a.pass_order ?? 0) - (b.pass_order ?? 0))
              .map((m, idx) => (
                <ScheduleRow
                  key={m.id}
                  member={m}
                  cycleNum={idx + 1}
                  isCurrent={tontine.current_cycle === idx + 1}
                  isPast={tontine.current_cycle > idx + 1}
                />
              ))}
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Floating action */}
      {canJoin && (
        <View style={styles.stickyFooter}>
          <TouchableOpacity style={styles.joinBtn} onPress={handleJoin} activeOpacity={0.9}>
            <Text style={styles.joinBtnText}>Rejoindre cette tontine</Text>
            <ChevronRight size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

function BackBtn({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.backBtn} onPress={onPress}>
      <ArrowLeft size={20} color={Colors.text} />
    </TouchableOpacity>
  );
}

function StatPill({ icon, label }: { icon: string; label: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillIcon}>{icon}</Text>
      <Text style={styles.pillText}>{label}</Text>
    </View>
  );
}

const URGENCY_LABELS: Record<number, string> = {
  1: 'Très urgent',
  2: 'Urgent',
  3: 'Neutre',
  4: 'Flexible',
  5: 'Très flexible',
};

function MemberRow({ member, isCurrentUser }: { member: TontineMember; isCurrentUser: boolean }) {
  const dots = Math.round(member.reliability_score / 20); // 0-5 dots
  return (
    <View style={[styles.memberRow, isCurrentUser && styles.memberRowSelf]}>
      <MemberAvatar name={member.full_name} size={36} />
      <View style={styles.memberInfo}>
        <Text style={styles.memberName}>
          {member.full_name}
          {isCurrentUser ? ' (moi)' : ''}
        </Text>
        <View style={styles.dotsRow}>
          {Array.from({ length: 5 }).map((_, i) => (
            <View
              key={i}
              style={[styles.dot, { backgroundColor: i < dots ? Colors.primary : Colors.border }]}
            />
          ))}
        </View>
      </View>
      <View style={styles.memberRight}>
        {member.pass_order != null && (
          <View style={styles.orderBadge}>
            <Text style={styles.orderText}>#{member.pass_order}</Text>
          </View>
        )}
        {member.contract_signed && (
          <ShieldCheck size={14} color={Colors.success} style={{ marginTop: 4 }} />
        )}
      </View>
    </View>
  );
}

function ScheduleRow({
  member,
  cycleNum,
  isCurrent,
  isPast,
}: {
  member: TontineMember;
  cycleNum: number;
  isCurrent: boolean;
  isPast: boolean;
}) {
  return (
    <View style={[styles.scheduleRow, isCurrent && styles.scheduleRowCurrent]}>
      <View style={[styles.cycleNumCircle, isCurrent && styles.cycleNumCurrent, isPast && styles.cycleNumPast]}>
        <Text style={[styles.cycleNum, (isCurrent || isPast) && styles.cycleNumDone]}>
          {isPast ? '✓' : cycleNum}
        </Text>
      </View>
      <Text style={[styles.scheduleName, isCurrent && styles.scheduleNameCurrent]} numberOfLines={1}>
        {member.full_name}
      </Text>
      {isCurrent && (
        <View style={styles.currentChip}>
          <Text style={styles.currentChipText}>En cours</Text>
        </View>
      )}
    </View>
  );
}

function MyStatBox({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.myStatBox}>
      <Text style={styles.myStatLabel}>{label}</Text>
      <Text style={styles.myStatValue}>{value}</Text>
      {sub && <Text style={styles.myStatSub}>{sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 24 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  hero: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  statusBadge: {
    alignSelf: 'flex-start',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 10,
  },
  statusText: { fontSize: 12, fontWeight: '700' },
  heroName: { fontSize: 26, fontWeight: '800', color: Colors.text, marginBottom: 6 },
  heroDesc: { fontSize: 14, color: Colors.textMuted, lineHeight: 20, marginBottom: 12 },
  heroStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.card,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillIcon: { fontSize: 13 },
  pillText: { fontSize: 12, color: Colors.text, fontWeight: '600' },
  payoutCard: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: Colors.primaryDark,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  payoutLabel: { fontSize: 13, color: 'rgba(255,255,255,0.7)', marginBottom: 4 },
  payoutAmount: { fontSize: 32, fontWeight: '800', color: '#fff', marginBottom: 4 },
  payoutSub: { fontSize: 11, color: 'rgba(255,255,255,0.5)' },
  card: {
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: Colors.text, marginBottom: 14 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  progressLabel: { flex: 1, fontSize: 13, color: Colors.textMuted },
  progressValue: { fontSize: 13, fontWeight: '700', color: Colors.text },
  progressBg: { height: 6, backgroundColor: Colors.border, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: Colors.primary, borderRadius: 4 },
  nextCycleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: Colors.primaryLight,
    borderRadius: 8,
    padding: 10,
  },
  nextCycleText: { fontSize: 12, color: Colors.primary, fontWeight: '600' },
  myStatusCard: { borderWidth: 1.5, borderColor: Colors.primaryLight },
  myStatusHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  signedBadge: {
    marginLeft: 'auto' as any,
    backgroundColor: Colors.success + '20',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  signedText: { fontSize: 11, color: Colors.success, fontWeight: '700' },
  myStatusGrid: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  myStatBox: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  myStatLabel: { fontSize: 11, color: Colors.textMuted, marginBottom: 4 },
  myStatValue: { fontSize: 18, fontWeight: '800', color: Colors.primary },
  myStatSub: { fontSize: 10, color: Colors.textMuted, marginTop: 2, textAlign: 'center' },
  signContractBtn: {
    backgroundColor: Colors.secondaryLight,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
  },
  signContractText: { color: Colors.secondary, fontWeight: '700', fontSize: 14 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  memberRowSelf: { backgroundColor: Colors.primaryLight + '40', borderRadius: 10, paddingHorizontal: 6 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 13, fontWeight: '600', color: Colors.text, marginBottom: 4 },
  dotsRow: { flexDirection: 'row', gap: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  memberRight: { alignItems: 'center' },
  orderBadge: {
    backgroundColor: Colors.secondaryLight,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  orderText: { fontSize: 12, color: Colors.secondary, fontWeight: '700' },
  spotsLeftRow: {
    marginTop: 10,
    backgroundColor: Colors.accent + '15',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
  },
  spotsLeftText: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  scheduleRowCurrent: { backgroundColor: Colors.primaryLight + '50', borderRadius: 10, paddingHorizontal: 8 },
  cycleNumCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cycleNumCurrent: { backgroundColor: Colors.primary },
  cycleNumPast: { backgroundColor: Colors.success },
  cycleNum: { fontSize: 12, fontWeight: '700', color: Colors.textMuted },
  cycleNumDone: { color: '#fff' },
  scheduleName: { flex: 1, fontSize: 13, color: Colors.text, fontWeight: '500' },
  scheduleNameCurrent: { fontWeight: '700' },
  currentChip: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  currentChipText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  stickyFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingBottom: 32,
    paddingTop: 12,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  joinBtn: {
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
  joinBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  errorBox: { alignItems: 'center', marginTop: 60, paddingHorizontal: 32 },
  errorText: { fontSize: 15, color: Colors.danger, textAlign: 'center', marginBottom: 16 },
  retryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryText: { color: '#fff', fontWeight: '700' },
});
