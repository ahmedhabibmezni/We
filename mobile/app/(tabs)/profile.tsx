import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Colors } from '../../constants/Colors';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../store/authStore';
import api from '../../services/api';

interface ScoreInfo {
  reliability_score: number;
  total_cycles_completed: number;
  total_cycles_defaulted: number;
}

export default function Profile() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [score, setScore] = useState<ScoreInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get<ScoreInfo>('/users/me/score');
        if (!cancelled) setScore(data);
      } catch {
        // ignore — score optional
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = () => {
    Alert.alert('Déconnexion', 'Voulez-vous vraiment vous déconnecter ?', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Se déconnecter',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.post('/auth/logout', {});
          } catch {
            // logout backend is best-effort
          }
          await logout();
          router.replace('/(auth)/welcome');
        },
      },
    ]);
  };

  const initials = (user?.full_name ?? '?')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const reliabilityScore = score?.reliability_score ?? user?.reliability_score ?? 50;
  const cyclesCompleted = score?.total_cycles_completed ?? user?.total_cycles_completed ?? 0;
  const cyclesDefaulted = score?.total_cycles_defaulted ?? user?.total_cycles_defaulted ?? 0;

  const tier =
    reliabilityScore >= 80 ? 'A' : reliabilityScore >= 65 ? 'B' : reliabilityScore >= 50 ? 'C' : 'D';

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials || '?'}</Text>
          </View>
          <Text style={styles.name}>{user?.full_name ?? 'Utilisateur'}</Text>
          <Text style={styles.phone}>{user?.phone ?? ''}</Text>

          {user?.ehouwiya_verified ? (
            <View style={[styles.badge, { backgroundColor: Colors.primaryLight }]}>
              <Text style={[styles.badgeText, { color: Colors.primary }]}>
                ✓ Identité vérifiée e-Houwiya
              </Text>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => router.push('/(auth)/ehouwiya-verify')}
              style={[styles.badge, { backgroundColor: '#FFF7E6' }]}
            >
              <Text style={[styles.badgeText, { color: Colors.accent }]}>
                ⚠ Vérifier mon identité
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.scoreCard}>
          <View style={styles.scoreHead}>
            <Text style={styles.scoreLabel}>Score de fiabilité IA</Text>
            <View style={styles.tierBadge}>
              <Text style={styles.tierText}>{tier}</Text>
            </View>
          </View>
          <Text style={styles.scoreValue}>{reliabilityScore}/100</Text>
          {loading ? (
            <Text style={styles.scoreHint}>Chargement…</Text>
          ) : (
            <Text style={styles.scoreHint}>
              {reliabilityScore >= 65
                ? 'Bon profil — éligible aux tontines premium'
                : 'Complétez vos premiers cycles pour augmenter votre score'}
            </Text>
          )}
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{cyclesCompleted}</Text>
            <Text style={styles.statLabel}>Cycles complétés</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statValue, { color: Colors.danger }]}>{cyclesDefaulted}</Text>
            <Text style={styles.statLabel}>Défauts</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Informations</Text>
          <Row label="CIN" value={user?.cin ?? '—'} />
          <Row label="Rôle" value={user?.role ?? 'member'} />
          <Row
            label="Statut"
            value={user?.is_active ? 'Compte actif' : 'Inactif'}
          />
        </View>

        <Button
          label="Se déconnecter"
          variant="danger"
          onPress={handleLogout}
          style={{ marginTop: 24 }}
        />

        <Text style={styles.legal}>
          Vos données sont protégées conformément à la loi tunisienne n° 2004-63.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: 20, paddingBottom: 48 },
  header: { alignItems: 'center', marginBottom: 24 },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  name: { fontSize: 22, fontWeight: '800', color: Colors.text },
  phone: { fontSize: 14, color: Colors.textMuted, marginTop: 4 },
  badge: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  badgeText: { fontSize: 12, fontWeight: '700' },
  scoreCard: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  scoreHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreLabel: { fontSize: 13, color: Colors.textMuted, fontWeight: '600' },
  tierBadge: {
    backgroundColor: Colors.primaryLight,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierText: { fontWeight: '800', color: Colors.primary, fontSize: 13 },
  scoreValue: {
    fontSize: 32,
    fontWeight: '800',
    color: Colors.primary,
    marginTop: 8,
  },
  scoreHint: { fontSize: 12, color: Colors.textMuted, marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  statBox: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statValue: { fontSize: 22, fontWeight: '800', color: Colors.text },
  statLabel: { fontSize: 11, color: Colors.textMuted, marginTop: 4 },
  section: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textMuted,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  rowLabel: { fontSize: 14, color: Colors.textMuted },
  rowValue: { fontSize: 14, color: Colors.text, fontWeight: '600' },
  legal: {
    marginTop: 20,
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
  },
});
