import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../constants/Colors';

interface WalletBalanceProps {
  balance: number;
  frozenBalance?: number;
  compact?: boolean;
}

export default function WalletBalance({ balance, frozenBalance = 0, compact = false }: WalletBalanceProps) {
  if (compact) {
    return (
      <View style={styles.compact}>
        <Text style={styles.compactLabel}>Solde</Text>
        <Text style={styles.compactAmount}>{balance.toFixed(3)} TND</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.label}>Solde disponible</Text>
      <Text style={styles.amount}>{balance.toFixed(3)} TND</Text>
      {frozenBalance > 0 && (
        <View style={styles.frozenRow}>
          <View style={styles.frozenDot} />
          <Text style={styles.frozenText}>
            {frozenBalance.toFixed(3)} TND bloqués en tontine
          </Text>
        </View>
      )}
      <Text style={styles.totalLabel}>
        Total wallet : {(balance + frozenBalance).toFixed(3)} TND
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.primary,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    shadowColor: Colors.primaryDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  label: {
    color: Colors.primaryLight,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  amount: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
    marginTop: 6,
    letterSpacing: -0.5,
  },
  frozenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  frozenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent,
  },
  frozenText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    fontWeight: '500',
  },
  totalLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 12,
    marginTop: 8,
  },
  compact: {
    alignItems: 'flex-end',
  },
  compactLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  compactAmount: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: '700',
  },
});
