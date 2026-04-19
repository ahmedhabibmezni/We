import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { Colors } from '../constants/Colors';

type TontineStatus = 'recruiting' | 'active' | 'completed' | 'cancelled' | 'suspended';

interface TontineCardProps {
  id: string;
  name: string;
  amount: number;
  totalMembers: number;
  currentMembers: number;
  status: TontineStatus;
  passOrder?: number;
  currentCycle?: number;
  matchScore?: number;
  onPress?: () => void;
  horizontal?: boolean;
}

const STATUS_LABELS: Record<TontineStatus, string> = {
  recruiting: 'Recrutement',
  active: 'Active',
  completed: 'Terminée',
  cancelled: 'Annulée',
  suspended: 'Suspendue',
};

const STATUS_COLORS: Record<TontineStatus, string> = {
  recruiting: Colors.accent,
  active: Colors.primary,
  completed: Colors.textMuted,
  cancelled: Colors.danger,
  suspended: Colors.danger,
};

export default function TontineCard({
  name,
  amount,
  totalMembers,
  currentMembers,
  status,
  passOrder,
  currentCycle,
  matchScore,
  onPress,
  horizontal = false,
}: TontineCardProps) {
  const progressRatio = currentCycle != null && totalMembers > 0
    ? Math.min(currentCycle / totalMembers, 1)
    : currentMembers / totalMembers;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.card, horizontal && styles.cardHorizontal]}
    >
      {matchScore != null && (
        <View style={styles.matchBadge}>
          <Text style={styles.matchText}>🤖 {matchScore}%</Text>
        </View>
      )}

      <View style={styles.row}>
        <Text style={[styles.statusDot, { color: STATUS_COLORS[status] }]}>●</Text>
        <Text style={[styles.statusLabel, { color: STATUS_COLORS[status] }]}>
          {STATUS_LABELS[status]}
        </Text>
      </View>

      <Text style={styles.name} numberOfLines={2}>{name}</Text>

      <Text style={styles.amount}>
        {amount.toFixed(0)} TND
        <Text style={styles.amountSub}> /mois</Text>
      </Text>

      <View style={styles.membersRow}>
        <Text style={styles.membersText}>
          {currentMembers}/{totalMembers} membres
        </Text>
        {passOrder != null && (
          <View style={styles.orderBadge}>
            <Text style={styles.orderText}>Tour #{passOrder}</Text>
          </View>
        )}
      </View>

      <View style={styles.progressBg}>
        <View style={[styles.progressFill, { width: `${progressRatio * 100}%` as any }]} />
      </View>

      {currentCycle != null && (
        <Text style={styles.cycleText}>Cycle {currentCycle}/{totalMembers}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHorizontal: {
    width: 220,
    marginBottom: 0,
    marginRight: 12,
  },
  matchBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: Colors.primaryLight,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  matchText: {
    fontSize: 11,
    color: Colors.primary,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 6,
  },
  statusDot: {
    fontSize: 8,
  },
  statusLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 4,
  },
  amount: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primary,
    marginBottom: 10,
  },
  amountSub: {
    fontSize: 13,
    fontWeight: '400',
    color: Colors.textMuted,
  },
  membersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  membersText: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  orderBadge: {
    backgroundColor: Colors.secondaryLight,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  orderText: {
    fontSize: 11,
    color: Colors.secondary,
    fontWeight: '700',
  },
  progressBg: {
    height: 5,
    backgroundColor: Colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 5,
    backgroundColor: Colors.primary,
    borderRadius: 3,
  },
  cycleText: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 5,
    textAlign: 'right',
  },
});
