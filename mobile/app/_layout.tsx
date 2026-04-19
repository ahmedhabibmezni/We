import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { useAuthStore } from '../store/authStore';
import { storage } from '../services/storage';
import api from '../services/api';

function AuthGuard() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);
  const setToken = useAuthStore((s) => s.setToken);
  const setUser = useAuthStore((s) => s.setUser);
  const setHydrated = useAuthStore((s) => s.setHydrated);
  const logout = useAuthStore((s) => s.logout);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    (async () => {
      const stored = await storage.getItem('auth_token');

      if (stored && !token) {
        setToken(stored);
      }

      if (stored && !user) {
        try {
          const { data } = await api.get('/users/me');
          setUser(data);
        } catch {
          await logout();
          setHydrated(true);
          router.replace('/(auth)/welcome');
          return;
        }
      } else {
        setHydrated(true);
      }

      const inAuth = segments[0] === '(auth)';
      if (!stored && !inAuth) {
        router.replace('/(auth)/welcome');
      } else if (stored && inAuth && segments[1] !== 'ehouwiya-callback') {
        router.replace('/(tabs)/home');
      }
    })();
  }, [token, segments, hydrated]);

  return null;
}

export default function RootLayout() {
  return (
    <>
      <AuthGuard />
      <Stack>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="tontine/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="tontine/create" options={{ headerShown: false }} />
        <Stack.Screen name="tontine/join" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}
