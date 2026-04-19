import { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  Easing,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '../../constants/Colors';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../store/authStore';
import api from '../../services/api';
import { startEHouwiyaVerification } from '../../services/ehouwiya';

type State = 'idle' | 'loading' | 'success' | 'error';

interface Certificate {
  ehouwiya_id: string;
  citizen_name: string;
  cin: string;
  issued_at: string;
  expires_at: string;
  authority: string;
  status: string;
}

export default function EhouwiyaVerify() {
  const router = useRouter();
  const { user, updateUser } = useAuthStore();
  const [state, setState] = useState<State>('idle');
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;

  const animateSuccess = () => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.exp),
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 60,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleVerifyPortal = async () => {
    setState('loading');
    setErrorMsg('');
    const result = await startEHouwiyaVerification();
    if (result.kind === 'success') {
      setCertificate(result.data.certificate);
      updateUser({
        ehouwiya_verified: true,
        ehouwiya_id: result.data.ehouwiya_id,
        full_name: result.data.citizen.full_name,
        cin: result.data.citizen.cin,
      } as Parameters<typeof updateUser>[0]);
      setState('success');
      animateSuccess();
    } else if (result.kind === 'cancelled') {
      setState('idle');
    } else if (result.kind === 'denied') {
      setErrorMsg('Vous avez refusé le partage de vos données.');
      setState('error');
    } else {
      setErrorMsg(result.message);
      setState('error');
    }
  };

  const handleVerifyMock = async () => {
    setState('loading');
    setErrorMsg('');
    try {
      const { data } = await api.post('/ehouwiya/mock-verify', {
        full_name: user?.full_name ?? '',
        cin: user?.cin ?? '',
      });
      setCertificate(data.certificate ?? {
        ehouwiya_id: data.ehouwiya_id,
        citizen_name: user?.full_name ?? 'Citoyen Tunisien',
        cin: user?.cin ?? '',
        issued_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 365 * 86400000).toISOString(),
        authority: 'TUNTRUST',
        status: 'VALID',
      });
      updateUser({ ehouwiya_verified: true, ehouwiya_id: data.ehouwiya_id } as Parameters<typeof updateUser>[0]);
      setState('success');
      animateSuccess();
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined;
      setErrorMsg(msg ?? 'Vérification échouée. Réessayez.');
      setState('error');
    }
  };

  const handleContinue = () => {
    router.replace('/(tabs)/home');
  };

  const handleSkip = () => {
    router.replace('/(tabs)/home');
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString('fr-TN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {state !== 'success' ? (
          <>
            <View style={styles.iconWrap}>
              <View style={styles.iconCircle}>
                <Text style={styles.iconText}>🪪</Text>
              </View>
            </View>

            <Text style={styles.title}>Vérifiez votre identité</Text>
            <Text style={styles.subtitle}>
              e-Houwiya est le système d'identité numérique officiel tunisien. La vérification
              garantit la validité juridique de vos contrats Jam3ia.
            </Text>

            <View style={styles.infoCard}>
              <View style={styles.infoRow}>
                <Text style={styles.infoIcon}>🔒</Text>
                <Text style={styles.infoText}>Données chiffrées et protégées</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoIcon}>⚖️</Text>
                <Text style={styles.infoText}>Conforme à la loi n° 2000-83</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoIcon}>✅</Text>
                <Text style={styles.infoText}>Certifié par l'autorité TUNTRUST</Text>
              </View>
            </View>

            {state === 'error' ? (
              <Text style={styles.errorText}>{errorMsg}</Text>
            ) : null}

            <Button
              label="Ouvrir le portail e-Houwiya"
              onPress={handleVerifyPortal}
              loading={state === 'loading'}
              style={styles.verifyBtn}
              textStyle={styles.verifyBtnText}
            />

            <Button
              label="Vérification rapide (démo)"
              onPress={handleVerifyMock}
              variant="secondary"
              style={styles.skipBtn}
            />

            <Button
              label="Plus tard"
              onPress={handleSkip}
              variant="secondary"
              style={styles.skipBtn}
            />

            <Text style={styles.legal}>
              Cette vérification est simulée pour la démo hackathon. En production, elle redirige
              vers le portail officiel e-Houwiya du gouvernement tunisien.
            </Text>
          </>
        ) : (
          <Animated.View
            style={[
              styles.successContainer,
              { opacity: fadeAnim, transform: [{ scale: scaleAnim }] },
            ]}
          >
            <View style={styles.successBadge}>
              <Text style={styles.successCheck}>✓</Text>
            </View>

            <Text style={styles.successTitle}>Identité vérifiée !</Text>
            <Text style={styles.successSubtitle}>
              Votre certificat électronique a été émis par TUNTRUST.
            </Text>

            {certificate && (
              <View style={styles.certCard}>
                <View style={styles.certHeader}>
                  <Text style={styles.certHeaderIcon}>🛡️</Text>
                  <View>
                    <Text style={styles.certHeaderTitle}>Certificat e-Houwiya</Text>
                    <Text style={styles.certHeaderAuthority}>{certificate.authority}</Text>
                  </View>
                </View>

                <View style={styles.certDivider} />

                <View style={styles.certRow}>
                  <Text style={styles.certLabel}>Titulaire</Text>
                  <Text style={styles.certValue}>{certificate.citizen_name}</Text>
                </View>
                <View style={styles.certRow}>
                  <Text style={styles.certLabel}>CIN</Text>
                  <Text style={styles.certValue}>{certificate.cin}</Text>
                </View>
                <View style={styles.certRow}>
                  <Text style={styles.certLabel}>Émis le</Text>
                  <Text style={styles.certValue}>{formatDate(certificate.issued_at)}</Text>
                </View>
                <View style={styles.certRow}>
                  <Text style={styles.certLabel}>Valide jusqu'au</Text>
                  <Text style={styles.certValue}>{formatDate(certificate.expires_at)}</Text>
                </View>
                <View style={styles.certRow}>
                  <Text style={styles.certLabel}>Statut</Text>
                  <View style={styles.statusBadge}>
                    <Text style={styles.statusText}>✓ Certifié TUNTRUST</Text>
                  </View>
                </View>

                <View style={styles.certDivider} />
                <Text style={styles.certId} numberOfLines={1}>
                  ID : {certificate.ehouwiya_id}
                </Text>
              </View>
            )}

            <Button
              label="Accéder à mon espace →"
              onPress={handleContinue}
              style={styles.continueBtn}
            />
          </Animated.View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40 },

  iconWrap: { alignItems: 'center', marginBottom: 28 },
  iconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: Colors.secondaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { fontSize: 48 },

  title: { fontSize: 26, fontWeight: '800', color: Colors.text, textAlign: 'center', marginBottom: 12 },
  subtitle: {
    fontSize: 15,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },

  infoCard: {
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  infoIcon: { fontSize: 18 },
  infoText: { fontSize: 14, color: Colors.text, flex: 1 },

  errorText: {
    fontSize: 13,
    color: Colors.danger,
    textAlign: 'center',
    marginBottom: 12,
  },

  verifyBtn: {
    backgroundColor: Colors.secondary,
    marginBottom: 12,
  },
  verifyBtnText: { color: '#FFFFFF' },
  skipBtn: {},

  legal: {
    marginTop: 20,
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 17,
  },

  successContainer: { alignItems: 'center', gap: 0 },
  successBadge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  successCheck: { fontSize: 40, color: '#FFFFFF', fontWeight: '800' },
  successTitle: { fontSize: 26, fontWeight: '800', color: Colors.text, marginBottom: 8 },
  successSubtitle: {
    fontSize: 15,
    color: Colors.textMuted,
    textAlign: 'center',
    marginBottom: 24,
  },

  certCard: {
    width: '100%',
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1.5,
    borderColor: Colors.secondary,
    marginBottom: 28,
    shadowColor: Colors.secondary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  certHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  certHeaderIcon: { fontSize: 32 },
  certHeaderTitle: { fontSize: 15, fontWeight: '700', color: Colors.secondary },
  certHeaderAuthority: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  certDivider: { height: 1, backgroundColor: Colors.border, marginVertical: 12 },
  certRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  certLabel: { fontSize: 13, color: Colors.textMuted },
  certValue: { fontSize: 13, fontWeight: '600', color: Colors.text, maxWidth: '55%', textAlign: 'right' },
  statusBadge: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 20,
  },
  statusText: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  certId: { fontSize: 10, color: Colors.textMuted, textAlign: 'center' },

  continueBtn: { width: '100%' },
});
