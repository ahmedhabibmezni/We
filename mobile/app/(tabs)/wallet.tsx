import { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Smartphone,
  Building2,
  LogOut,
  X,
  CheckCircle,
} from 'lucide-react-native';
import { Colors } from '../../constants/Colors';
import { useWallet, Transaction } from '../../hooks/useWallet';
import WalletBalance from '../../components/WalletBalance';

type TopUpSource = 'D17' | 'BANK' | 'CASH';

const TX_ICONS: Record<string, string> = {
  topup_d17: '📱',
  topup_bank: '🏦',
  topup_cash: '💵',
  topup_mock: '⚡',
  tontine_contribution: '🔄',
  tontine_payout: '🎉',
  late_fee: '⚠️',
  mutual_fund: '🤝',
  withdrawal: '📤',
};

const TX_LABELS: Record<string, string> = {
  topup_d17: 'Recharge D17',
  topup_bank: 'Virement bancaire',
  topup_cash: 'Recharge cash',
  topup_mock: 'Recharge (démo)',
  tontine_contribution: 'Cotisation tontine',
  tontine_payout: 'Versement tontine',
  late_fee: 'Pénalité retard',
  mutual_fund: 'Fonds mutuel',
  withdrawal: 'Retrait',
};

function groupByDate(txs: Transaction[]): { date: string; data: Transaction[] }[] {
  const map = new Map<string, Transaction[]>();
  for (const tx of txs) {
    const d = new Date(tx.created_at).toLocaleDateString('fr-TN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    if (!map.has(d)) map.set(d, []);
    map.get(d)!.push(tx);
  }
  return Array.from(map.entries()).map(([date, data]) => ({ date, data }));
}

type ModalStep = 'input' | 'loading' | 'success';

export default function Wallet() {
  const {
    wallet,
    transactions,
    loading,
    loadingMore,
    error,
    refresh,
    loadMore,
    hasMore,
    topUpMock,
  } = useWallet();

  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalSource, setModalSource] = useState<TopUpSource>('D17');
  const [amount, setAmount] = useState('');
  const [modalStep, setModalStep] = useState<ModalStep>('input');

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const openModal = (source: TopUpSource) => {
    setModalSource(source);
    setAmount('');
    setModalStep('input');
    setModalVisible(true);
  };

  const closeModal = () => {
    if (modalStep === 'loading') return;
    setModalVisible(false);
  };

  const handleTopUp = async () => {
    const val = parseFloat(amount);
    if (!val || val <= 0 || val > 5000) {
      Alert.alert('Montant invalide', 'Entrez un montant entre 1 et 5 000 TND.');
      return;
    }
    setModalStep('loading');
    try {
      await topUpMock(val, modalSource);
      setModalStep('success');
    } catch {
      setModalStep('input');
      Alert.alert('Erreur', 'La recharge a échoué. Réessayez.');
    }
  };

  const grouped = groupByDate(transactions);

  const renderTxItem = ({ item }: { item: Transaction }) => (
    <View style={styles.txRow}>
      <View style={styles.txIconCircle}>
        <Text style={styles.txIconText}>{TX_ICONS[item.type] ?? '💳'}</Text>
      </View>
      <View style={styles.txInfo}>
        <Text style={styles.txLabel}>
          {TX_LABELS[item.type] ?? item.type.replace(/_/g, ' ')}
        </Text>
        {item.description && (
          <Text style={styles.txDesc} numberOfLines={1}>{item.description}</Text>
        )}
        {item.reference && (
          <Text style={styles.txRef}>Réf: {item.reference}</Text>
        )}
      </View>
      <View style={styles.txRight}>
        <View style={styles.txAmountRow}>
          {item.direction === 'credit' ? (
            <ArrowDownLeft size={12} color={Colors.success} />
          ) : (
            <ArrowUpRight size={12} color={Colors.danger} />
          )}
          <Text
            style={[
              styles.txAmount,
              { color: item.direction === 'credit' ? Colors.success : Colors.danger },
            ]}
          >
            {item.direction === 'credit' ? '+' : '-'}{item.amount.toFixed(3)}
          </Text>
        </View>
        <Text style={styles.txBalance}>{item.balance_after?.toFixed(3) ?? '—'} TND</Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.pageTitle}>Mon Wallet</Text>

      {loading && !wallet ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
          }
        >
          {/* Balance */}
          <WalletBalance
            balance={wallet?.balance ?? 0}
            frozenBalance={wallet?.frozen_balance ?? 0}
          />

          {/* Stats row */}
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Déposé total</Text>
              <Text style={styles.statValue}>{(wallet?.total_deposited ?? 0).toFixed(3)}</Text>
              <Text style={styles.statCurrency}>TND</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Retiré total</Text>
              <Text style={styles.statValue}>{(wallet?.total_withdrawn ?? 0).toFixed(3)}</Text>
              <Text style={styles.statCurrency}>TND</Text>
            </View>
          </View>

          {/* Action buttons */}
          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={() => openModal('D17')}>
              <View style={[styles.actionIcon, { backgroundColor: '#FFF3CD' }]}>
                <Smartphone size={20} color={Colors.accent} />
              </View>
              <Text style={styles.actionLabel}>D17</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtn} onPress={() => openModal('BANK')}>
              <View style={[styles.actionIcon, { backgroundColor: Colors.primaryLight }]}>
                <Building2 size={20} color={Colors.primary} />
              </View>
              <Text style={styles.actionLabel}>Virement</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionBtn} onPress={() => openModal('CASH')}>
              <View style={[styles.actionIcon, { backgroundColor: Colors.secondaryLight }]}>
                <LogOut size={20} color={Colors.secondary} />
              </View>
              <Text style={styles.actionLabel}>Retrait</Text>
            </TouchableOpacity>
          </View>

          {/* Transaction history */}
          <Text style={styles.historyTitle}>Historique</Text>

          {error && <Text style={styles.errorText}>{error}</Text>}

          {grouped.map(({ date, data }) => (
            <View key={date}>
              <Text style={styles.dateHeader}>{date}</Text>
              {data.map((tx) => renderTxItem({ item: tx }))}
            </View>
          ))}

          {hasMore && (
            <TouchableOpacity
              style={styles.loadMoreBtn}
              onPress={loadMore}
              disabled={loadingMore}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <Text style={styles.loadMoreText}>Charger plus</Text>
              )}
            </TouchableOpacity>
          )}

          {transactions.length === 0 && !loading && (
            <View style={styles.emptyTx}>
              <Text style={styles.emptyTxIcon}>📭</Text>
              <Text style={styles.emptyTxText}>Aucune transaction pour l'instant</Text>
            </View>
          )}

          <View style={{ height: 32 }} />
        </ScrollView>
      )}

      {/* Top-up modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalSheet}>
            {modalStep !== 'success' && (
              <TouchableOpacity style={styles.modalClose} onPress={closeModal}>
                <X size={20} color={Colors.textMuted} />
              </TouchableOpacity>
            )}

            {modalStep === 'input' && (
              <>
                <Text style={styles.modalTitle}>
                  Recharge via {modalSource}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {modalSource === 'D17' && 'Rechargez via votre compte D17 (simulé)'}
                  {modalSource === 'BANK' && 'Virement depuis votre compte bancaire (simulé)'}
                  {modalSource === 'CASH' && 'Dépôt ou retrait cash (simulé)'}
                </Text>

                <Text style={styles.inputLabel}>Montant (TND)</Text>
                <TextInput
                  style={styles.amountInput}
                  keyboardType="decimal-pad"
                  placeholder="0.000"
                  placeholderTextColor={Colors.border}
                  value={amount}
                  onChangeText={setAmount}
                  autoFocus
                />
                <Text style={styles.inputHint}>Maximum 5 000 TND par opération</Text>

                <TouchableOpacity
                  style={styles.confirmBtn}
                  onPress={handleTopUp}
                  activeOpacity={0.85}
                >
                  <Text style={styles.confirmBtnText}>Confirmer la recharge</Text>
                </TouchableOpacity>
              </>
            )}

            {modalStep === 'loading' && (
              <View style={styles.modalCenter}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.loadingText}>
                  Connexion à {modalSource} en cours…
                </Text>
                <Text style={styles.loadingSubtext}>Cela prend environ 2 secondes</Text>
              </View>
            )}

            {modalStep === 'success' && (
              <View style={styles.modalCenter}>
                <CheckCircle size={64} color={Colors.primary} />
                <Text style={styles.successTitle}>Recharge réussie !</Text>
                <Text style={styles.successSubtitle}>
                  +{parseFloat(amount || '0').toFixed(3)} TND via {modalSource}
                </Text>
                <Text style={styles.newBalance}>
                  Nouveau solde : {(wallet?.balance ?? 0).toFixed(3)} TND
                </Text>
                <TouchableOpacity
                  style={styles.confirmBtn}
                  onPress={() => setModalVisible(false)}
                >
                  <Text style={styles.confirmBtnText}>Fermer</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.text,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    marginBottom: 4,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  statLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text,
    marginTop: 4,
  },
  statCurrency: {
    fontSize: 11,
    color: Colors.textMuted,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    marginVertical: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  actionBtn: {
    alignItems: 'center',
    gap: 8,
  },
  actionIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 12,
  },
  dateHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textMuted,
    textTransform: 'capitalize',
    marginBottom: 8,
    marginTop: 4,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 12,
  },
  txIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txIconText: {
    fontSize: 20,
  },
  txInfo: {
    flex: 1,
  },
  txLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
  },
  txDesc: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 1,
  },
  txRef: {
    fontSize: 10,
    color: Colors.border,
    marginTop: 1,
  },
  txRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  txAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  txAmount: {
    fontSize: 13,
    fontWeight: '700',
  },
  txBalance: {
    fontSize: 10,
    color: Colors.textMuted,
  },
  loadMoreBtn: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  loadMoreText: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '600',
  },
  emptyTx: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  emptyTxIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  emptyTxText: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    marginBottom: 12,
    textAlign: 'center',
  },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
    minHeight: 300,
  },
  modalClose: {
    alignSelf: 'flex-end',
    padding: 4,
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.text,
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: Colors.textMuted,
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textMuted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  amountInput: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 12,
    height: 58,
    paddingHorizontal: 16,
    fontSize: 24,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 6,
  },
  inputHint: {
    fontSize: 11,
    color: Colors.textMuted,
    marginBottom: 24,
  },
  confirmBtn: {
    backgroundColor: Colors.primary,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  modalCenter: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.text,
    marginTop: 8,
  },
  loadingSubtext: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  successTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  successSubtitle: {
    fontSize: 15,
    color: Colors.primary,
    fontWeight: '600',
  },
  newBalance: {
    fontSize: 13,
    color: Colors.textMuted,
    marginBottom: 12,
  },
});
