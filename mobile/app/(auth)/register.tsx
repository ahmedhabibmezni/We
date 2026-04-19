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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '../../constants/Colors';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../store/authStore';
import api from '../../services/api';

export default function Register() {
  const router = useRouter();
  const { phone, token: tempToken } = useLocalSearchParams<{ phone: string; token: string }>();
  const { login } = useAuthStore();

  const [fullName, setFullName] = useState('');
  const [cin, setCin] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ fullName?: string; cin?: string; general?: string }>({});

  const validate = () => {
    const next: typeof errors = {};
    if (!fullName.trim() || fullName.trim().length < 3) {
      next.fullName = 'Nom complet requis (min. 3 caractères)';
    }
    const cinDigits = cin.replace(/\D/g, '');
    if (cinDigits.length !== 8) {
      next.cin = 'Le CIN doit contenir exactement 8 chiffres';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleRegister = async () => {
    if (!validate()) return;
    setLoading(true);
    try {
      const { data } = await api.post('/auth/register', {
        phone,
        full_name: fullName.trim(),
        cin: cin.replace(/\D/g, ''),
        temp_token: tempToken,
      });
      await login(data.access_token, data.refresh_token, data.user);
      router.replace('/(auth)/ehouwiya-verify');
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined;
      setErrors({ general: msg ?? "Erreur lors de l'inscription. Réessayez." });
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
          <TouchableOpacity style={styles.back} onPress={() => router.back()}>
            <Text style={styles.backText}>← Retour</Text>
          </TouchableOpacity>

          <View style={styles.header}>
            <Text style={styles.title}>Créer un compte</Text>
            <Text style={styles.subtitle}>
              Numéro vérifié :{' '}
              <Text style={styles.phone}>{phone}</Text>
            </Text>
          </View>

          <View style={styles.form}>
            <Input
              label="Nom complet"
              placeholder="Ex : Fatma Ben Ali"
              value={fullName}
              onChangeText={(t) => {
                setFullName(t);
                setErrors((e) => ({ ...e, fullName: undefined }));
              }}
              autoCapitalize="words"
              error={errors.fullName}
            />

            <Input
              label="Numéro CIN"
              placeholder="12345678"
              value={cin}
              onChangeText={(t) => {
                setCin(t.replace(/\D/g, '').slice(0, 8));
                setErrors((e) => ({ ...e, cin: undefined }));
              }}
              keyboardType="number-pad"
              maxLength={8}
              error={errors.cin}
              helperText={!errors.cin ? "8 chiffres — Carte d'Identité Nationale" : undefined}
            />

            {errors.general ? (
              <Text style={styles.generalError}>{errors.general}</Text>
            ) : null}

            <Button
              label="Créer mon compte"
              onPress={handleRegister}
              loading={loading}
              style={styles.btn}
            />
          </View>

          <Text style={styles.legal}>
            En vous inscrivant, vous acceptez les conditions d'utilisation conformément à la loi
            tunisienne n° 2000-83 relative aux échanges électroniques.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 32 },
  back: { paddingVertical: 8, marginBottom: 8 },
  backText: { fontSize: 15, color: Colors.primary, fontWeight: '500' },
  header: { marginBottom: 32 },
  title: { fontSize: 28, fontWeight: '800', color: Colors.text, marginBottom: 8 },
  subtitle: { fontSize: 15, color: Colors.textMuted },
  phone: { fontWeight: '600', color: Colors.text },
  form: {},
  generalError: {
    fontSize: 13,
    color: Colors.danger,
    textAlign: 'center',
    marginBottom: 8,
  },
  btn: { marginTop: 8 },
  legal: {
    marginTop: 24,
    fontSize: 12,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 8,
  },
});
