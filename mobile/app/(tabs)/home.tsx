import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ShieldCheck, Bell, TrendingUp, ArrowUpRight, ArrowDownLeft, ChevronRight } from 'lucide-react-native';
import { Colors } from '../../constants/Colors';
import { useAuthStore } from '../../store/authStore';
import { useWallet } from '../../hooks/useWallet';
import WalletBalance from '../../components/WalletBalance';
import TontineCard from '../../components/TontineCard';
import api from '../../services/api';

interface AiRecommendation {
  tontine_id: string;
  tontine_name: string;
  match_score: number;
  amount_per_cycle: number;
  current_members: number;
  total_members: number;
  status: 'recruiting' | 'active' | 'completed' | 'cancelled' | 'suspended';
  suggested_pass_order: number;
  reasons: string[];
}

interface ActiveTontine {
  id: string;
  name: string;
  amount_per_cycle: number;
  current_members: number;
  total_members: number;
  current_cycle: number;
  status: 'recruiting' | 'active' | 'completed' | 'cancelled' | 'suspended';
  pass_order: number;
}

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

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

export default function Home() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { wallet, transactions, loading: walletLoading, refresh: refreshWallet } = useWallet();

  const [activeTontines, setActiveTontines] = useState<ActiveTontine[]>([]);
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);

  const firstName = user?.full_name?.split(' ')[0] ?? 'là';

  const fetchData = useCallback(async () => {
    try {
      const [tontinesRes, notifRes] = await Promise.allSettled([
        api.get<{ tontines: ActiveTontine[] }>('/tontines?status=active,recruiting&my=true'),
        api.get<{ notifications: Notification[] }>('/users/me/notifications?limit=5'),
      ]);

      if (tontinesRes.status === 'fulfilled') {
        setActiveTontines(tontinesRes.value.data.tontines ?? []);
      }
      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value.data.notifications ?? []);
      }

      // AI recommendations via tontines endpoint
      try {
        const recRes = await api.get<{ recommendations: AiRecommendation[] }>(
          '/tontines/recommendations',
        );
        setRecommendations(recRes.data.recommendations ?? []);
      } catch {
        // AI service may be offline — show nothing
      }
    } finally {
      setDataLoading(false);
    }
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshWallet(), fetchData()]);
    setRefreshing(false);
  }, [refreshWallet, fetchData]);

  useEffect(() => {
    fetchData();
  }, []);

  const recentTx = transactions.slice(0, 5);
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Bonjour, {firstName} 👋</Text>
            {user?.ehouwiya_verified && (
              <View style={styles.verifiedBadge}>
                <ShieldCheck size={12} color={Colors.primary} />
                <Text style={styles.verifiedText}>e-Houwiya vérifié</Text>
              </View>
            )}
          </View>
          <TouchableOpacity
            style={styles.bellBtn}
            onPress={() => router.push('/(tabs)/profile')}
          >
            <Bell size={20} color={Colors.text} />
            {unreadCount > 0 && (
              <View style={styles.bellDot}>
                <Text style={styles.bellDotText}>{unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Notification banner */}
        {notifications.filter((n) => !n.is_read).length > 0 && (
          <TouchableOpacity style={styles.notifBanner}>
            <Bell size={14} color={Colors.accent} />
            <Text style={styles.notifBannerText} numberOfLines={1}>
              {notifications.find((n) => !n.is_read)?.title}
            </Text>
            <ChevronRight size={14} color={Colors.accent} />
          </TouchableOpacity>
        )}

        {/* Wallet balance card */}
        <View style={styles.section}>
          {walletLoading && !wallet ? (
            <View style={styles.balanceSkeleton} />
          ) : (
            <TouchableOpacity onPress={() => router.push('/(tabs)/wallet')} activeOpacity={0.9}>
              <WalletBalance
                balance={wallet?.balance ?? 0}
                frozenBalance={wallet?.frozen_balance ?? 0}
              />
            </TouchableOpacity>
          )}
        </View>

        {/* Tontines actives */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Mes tontines actives</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/tontines')}>
            <Text style={styles.seeAll}>Voir tout</Text>
          </TouchableOpacity>
        </View>

        {dataLoading ? (
          <ActivityIndicator color={Colors.primary} style={{ marginVertical: 16 }} />
        ) : activeTontines.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyCard}
            onPress={() => router.push('/tontine/create')}
          >
            <Text style={styles.emptyIcon}>🏦</Text>
            <Text style={styles.emptyTitle}>Aucune tontine active</Text>
            <Text style={styles.emptySubtitle}>Créer ou rejoindre une Jam3ia →</Text>
          </TouchableOpacity>
        ) : (
          <FlatList
            data={activeTontines}
            keyExtractor={(item) => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
            renderItem={({ item }) => (
              <TontineCard
                id={item.id}
                name={item.name}
                amount={item.amount_per_cycle}
                totalMembers={item.total_members}
                currentMembers={item.current_members}
                status={item.status}
                passOrder={item.pass_order}
                currentCycle={item.current_cycle}
                horizontal
                onPress={() => router.push(`/tontine/${item.id}`)}
              />
            )}
          />
        )}

        {/* AI Recommendations */}
        {recommendations.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <View style={styles.aiTitleRow}>
                <TrendingUp size={16} color={Colors.primary} />
                <Text style={styles.sectionTitle}>Recommandées par l'IA</Text>
              </View>
            </View>
            {recommendations.slice(0, 3).map((rec) => (
              <TontineCard
                key={rec.tontine_id}
                id={rec.tontine_id}
                name={rec.tontine_name}
                amount={rec.amount_per_cycle}
                totalMembers={rec.total_members}
                currentMembers={rec.current_members}
                status={rec.status}
                passOrder={rec.suggested_pass_order}
                matchScore={rec.match_score}
                onPress={() => router.push(`/tontine/${rec.tontine_id}`)}
              />
            ))}
          </>
        )}

        {/* Last 5 transactions */}
        {recentTx.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Dernières transactions</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/wallet')}>
                <Text style={styles.seeAll}>Voir tout</Text>
              </TouchableOpacity>
            </View>
            {recentTx.map((tx) => (
              <View key={tx.id} style={styles.txRow}>
                <View style={styles.txIcon}>
                  <Text style={styles.txIconText}>{TX_ICONS[tx.type] ?? '💳'}</Text>
                </View>
                <View style={styles.txInfo}>
                  <Text style={styles.txDesc} numberOfLines={1}>
                    {tx.description ?? tx.type.replace(/_/g, ' ')}
                  </Text>
                  <Text style={styles.txDate}>
                    {new Date(tx.created_at).toLocaleDateString('fr-TN', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </Text>
                </View>
                <View style={styles.txAmountRow}>
                  {tx.direction === 'credit' ? (
                    <ArrowDownLeft size={12} color={Colors.success} />
                  ) : (
                    <ArrowUpRight size={12} color={Colors.danger} />
                  )}
                  <Text
                    style={[
                      styles.txAmount,
                      { color: tx.direction === 'credit' ? Colors.success : Colors.danger },
                    ]}
                  >
                    {tx.direction === 'credit' ? '+' : '-'}{tx.amount.toFixed(3)} TND
                  </Text>
                </View>
              </View>
            ))}
          </>
        )}

        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  greeting: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    backgroundColor: Colors.primaryLight,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  verifiedText: {
    fontSize: 11,
    color: Colors.primary,
    fontWeight: '600',
  },
  bellBtn: {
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
  bellDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDotText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '700',
  },
  notifBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF8EC',
    borderLeftWidth: 3,
    borderLeftColor: Colors.accent,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  notifBannerText: {
    flex: 1,
    fontSize: 13,
    color: Colors.text,
    fontWeight: '500',
  },
  section: {
    marginBottom: 20,
  },
  balanceSkeleton: {
    height: 130,
    backgroundColor: Colors.border,
    borderRadius: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  aiTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  seeAll: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '600',
  },
  horizontalList: {
    paddingBottom: 16,
  },
  emptyCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderStyle: 'dashed',
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '600',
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
  txIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txIconText: {
    fontSize: 18,
  },
  txInfo: {
    flex: 1,
  },
  txDesc: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.text,
    textTransform: 'capitalize',
  },
  txDate: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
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
});
