import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '../../constants/Colors';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import api from '../../services/api';

export default function Login() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const formatPhone = (raw: string) => raw.replace(/\D/g, '').slice(0, 8);

  const handleSendOtp = async () => {
    setError('');
    const digits = phone.replace(/\D/g, '');
    if (digits.length !== 8) {
      setError('Entrez un numéro tunisien valide (8 chiffres)');
      return;
    }
    setLoading(true);
    try {
      const fullPhone = `+216${digits}`;
      await api.post('/auth/send-otp', { phone: fullPhone });
      router.push({ pathname: '/(auth)/verify-otp', params: { phone: fullPhone } });
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined;
      setError(msg ?? "Impossible d'envoyer le code. Réessayez.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Text style={styles.logo}>💚 Jam3ia</Text>
            <Text style={styles.title}>Connexion</Text>
            <Text style={styles.subtitle}>
              Entrez votre numéro tunisien pour recevoir un code par SMS.
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.inputLabel}>Numéro de téléphone</Text>
            <View style={styles.phoneRow}>
              <View style={styles.prefix}>
                <Text style={styles.prefixText}>🇹🇳 +216</Text>
              </View>
              <Input
                containerStyle={{ flex: 1, marginBottom: 0 }}
                placeholder="XX XXX XXX"
                keyboardType="number-pad"
                value={phone}
                onChangeText={(t) => {
                  setPhone(formatPhone(t));
                  setError('');
                }}
                maxLength={8}
                error={error || undefined}
              />
            </View>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Button
              label="Envoyer le code"
              onPress={handleSendOtp}
              loading={loading}
              disabled={phone.replace(/\D/g, '').length !== 8}
              style={styles.btn}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Pas encore de compte ? </Text>
            <TouchableOpacity onPress={() => router.push('/(auth)/register')}>
              <Text style={styles.footerLink}>S'inscrire</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 40, paddingBottom: 32 },
  header: { marginBottom: 40 },
  logo: { fontSize: 28, fontWeight: '800', color: Colors.primary, marginBottom: 24 },
  title: { fontSize: 28, fontWeight: '800', color: Colors.text, marginBottom: 8 },
  subtitle: { fontSize: 15, color: Colors.textMuted, lineHeight: 22 },
  form: { gap: 4 },
  inputLabel: { fontSize: 13, fontWeight: '600', color: Colors.text, marginBottom: 8 },
  phoneRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  prefix: {
    height: 50,
    backgroundColor: Colors.card,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  prefixText: { fontSize: 14, fontWeight: '600', color: Colors.text },
  errorText: { fontSize: 12, color: Colors.danger, marginTop: 4 },
  btn: { marginTop: 24 },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 'auto', paddingTop: 32 },
  footerText: { fontSize: 14, color: Colors.textMuted },
  footerLink: { fontSize: 14, color: Colors.primary, fontWeight: '600' },
});
