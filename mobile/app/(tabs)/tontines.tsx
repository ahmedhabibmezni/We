import { useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Search, Plus, TrendingUp, Users, Star } from 'lucide-react-native';
import { Colors } from '../../constants/Colors';
import TontineCard from '../../components/TontineCard';
import { useTontineList, TontineListItem, TontineStatus } from '../../hooks/useTontine';

type Tab = 'disponibles' | 'mes' | 'ia';

const STATUS_FILTERS: { label: string; value: TontineStatus | 'all' }[] = [
  { label: 'Toutes', value: 'all' },
  { label: 'Recrutement', value: 'recruiting' },
  { label: 'Actives', value: 'active' },
  { label: 'Terminées', value: 'completed' },
];

export default function Tontines() {
  const router = useRouter();
  const { tontines, myTontines, recommendations, loading, refreshing, refresh } = useTontineList();

  const [activeTab, setActiveTab] = useState<Tab>('disponibles');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TontineStatus | 'all'>('all');

  const filtered = useMemo<TontineListItem[]>(() => {
    const source = activeTab === 'mes' ? myTontines : tontines;
    return source.filter((t) => {
      const matchSearch = t.name.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [activeTab, tontines, myTontines, search, statusFilter]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Tontines</Text>
        <TouchableOpacity style={styles.fab} onPress={() => router.push('/tontine/create')}>
          <Plus size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Rechercher une tontine..."
            placeholderTextColor={Colors.textMuted}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
        </View>
      </View>

      <View style={styles.tabs}>
        <TabBtn
          label="Disponibles"
          icon={<Users size={13} color={activeTab === 'disponibles' ? '#fff' : Colors.textMuted} />}
          active={activeTab === 'disponibles'}
          onPress={() => setActiveTab('disponibles')}
        />
        <TabBtn
          label="Mes tontines"
          icon={<Star size={13} color={activeTab === 'mes' ? '#fff' : Colors.textMuted} />}
          active={activeTab === 'mes'}
          onPress={() => setActiveTab('mes')}
        />
        <TabBtn
          label="IA 🤖"
          icon={<TrendingUp size={13} color={activeTab === 'ia' ? '#fff' : Colors.textMuted} />}
          active={activeTab === 'ia'}
          onPress={() => setActiveTab('ia')}
        />
      </View>

      {activeTab !== 'ia' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_FILTERS.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              style={[styles.filterChip, statusFilter === opt.value && styles.filterChipActive]}
              onPress={() => setStatusFilter(opt.value)}
            >
              <Text style={[styles.filterChipText, statusFilter === opt.value && styles.filterChipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
      ) : activeTab === 'ia' ? (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
        >
          {recommendations.length === 0 ? (
            <EmptyIA onExplorePress={() => setActiveTab('disponibles')} />
          ) : (
            <>
              <View style={styles.iaHeader}>
                <TrendingUp size={16} color={Colors.primary} />
                <Text style={styles.iaTitle}>Recommandées pour vous</Text>
              </View>
              {recommendations.map((rec) => (
                <TontineCard
                  key={rec.id}
                  id={rec.id}
                  name={rec.name}
                  amount={rec.amount_per_cycle}
                  totalMembers={rec.total_members}
                  currentMembers={rec.current_members}
                  status={rec.status}
                  matchScore={rec.match_score}
                  onPress={() => router.push(`/tontine/${rec.id}`)}
                />
              ))}
            </>
          )}
        </ScrollView>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            activeTab === 'mes' ? (
              <EmptyMes onCreatePress={() => router.push('/tontine/create')} />
            ) : (
              <EmptyDisponibles />
            )
          }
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
              onPress={() => router.push(`/tontine/${item.id}`)}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

function TabBtn({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={[styles.tab, active && styles.tabActive]} onPress={onPress} activeOpacity={0.8}>
      {icon}
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function EmptyDisponibles() {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyIcon}>🔍</Text>
      <Text style={styles.emptyTitle}>Aucune tontine trouvée</Text>
      <Text style={styles.emptySubtitle}>Essayez un autre filtre ou revenez plus tard</Text>
    </View>
  );
}

function EmptyMes({ onCreatePress }: { onCreatePress: () => void }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyIcon}>🏦</Text>
      <Text style={styles.emptyTitle}>Pas encore de tontine</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={onCreatePress}>
        <Text style={styles.emptyBtnText}>+ Créer une Jam3ia</Text>
      </TouchableOpacity>
    </View>
  );
}

function EmptyIA({ onExplorePress }: { onExplorePress: () => void }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyIcon}>🤖</Text>
      <Text style={styles.emptyTitle}>Pas encore de recommandations</Text>
      <Text style={styles.emptySubtitle}>Rejoignez une tontine pour que l'IA vous propose des groupes compatibles</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={onExplorePress}>
        <Text style={styles.emptyBtnText}>Explorer les tontines</Text>
      </TouchableOpacity>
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
  },
  title: { fontSize: 24, fontWeight: '800', color: Colors.text },
  fab: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  searchRow: { paddingHorizontal: 20, marginBottom: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: Colors.text },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 10 },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 12, fontWeight: '600', color: Colors.textMuted },
  tabTextActive: { color: '#fff' },
  filterRow: { paddingHorizontal: 20, gap: 8, marginBottom: 12 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  filterChipText: { fontSize: 12, color: Colors.textMuted, fontWeight: '600' },
  filterChipTextActive: { color: Colors.primary },
  list: { paddingHorizontal: 20, paddingBottom: 24, paddingTop: 4 },
  iaHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  iaTitle: { fontSize: 15, fontWeight: '700', color: Colors.text },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 32 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, textAlign: 'center', marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginBottom: 20 },
  emptyBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  emptyBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
