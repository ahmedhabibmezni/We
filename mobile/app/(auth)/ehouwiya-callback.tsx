import { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Colors } from '../../constants/Colors';

/**
 * Fallback route for the deep link `tontine://ehouwiya/callback`.
 * In normal flow `WebBrowser.openAuthSessionAsync` captures the redirect itself,
 * so this screen is only hit when the OS opens the URL while the browser tab
 * is already gone — we just bounce back to the verify screen.
 */
export default function EhouwiyaCallback() {
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => router.replace('/(auth)/ehouwiya-verify'), 800);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <View style={styles.root}>
      <ActivityIndicator color={Colors.primary} />
      <Text style={styles.text}>Retour depuis e-Houwiya…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: Colors.background,
  },
  text: { color: Colors.textMuted, fontSize: 14 },
});
