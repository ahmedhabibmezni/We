import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import api from './api';

WebBrowser.maybeCompleteAuthSession();

export interface EHouwiyaCertificate {
  ehouwiya_id: string;
  citizen_name: string;
  cin: string;
  issued_at: string;
  expires_at: string;
  authority: string;
  status: string;
  certificate_serial: string;
  verification_level: string;
  legal_reference: string;
}

export interface EHouwiyaCitizen {
  full_name: string;
  cin: string;
  phone: string;
  operator: string;
}

export interface EHouwiyaResult {
  success: boolean;
  ehouwiya_id: string;
  citizen: EHouwiyaCitizen;
  certificate: EHouwiyaCertificate;
}

export type EHouwiyaFlowOutcome =
  | { kind: 'success'; data: EHouwiyaResult }
  | { kind: 'cancelled' }
  | { kind: 'denied' }
  | { kind: 'error'; message: string };

/**
 * Drives the full OAuth dance against the mock e-Houwiya portal:
 * 1) ask backend for an `authorize_url` (returns state)
 * 2) open WebBrowser auth session pointed at the portal
 * 3) backend portal redirects to `tontine://ehouwiya/callback?code=...`
 * 4) exchange the `code` against the backend → user becomes verified
 */
export async function startEHouwiyaVerification(): Promise<EHouwiyaFlowOutcome> {
  try {
    const redirectUri = Linking.createURL('/ehouwiya/callback');

    const { data: authz } = await api.get<{ authorize_url: string; state: string }>(
      '/ehouwiya/authorize',
      { params: { redirect_uri: redirectUri } },
    );

    const result = await WebBrowser.openAuthSessionAsync(authz.authorize_url, redirectUri, {
      showInRecents: false,
    });

    if (result.type === 'cancel' || result.type === 'dismiss') {
      return { kind: 'cancelled' };
    }
    if (result.type !== 'success' || !result.url) {
      return { kind: 'error', message: 'Flux interrompu' };
    }

    const parsed = Linking.parse(result.url);
    const params = (parsed.queryParams ?? {}) as Record<string, string | string[] | undefined>;
    const get = (k: string): string | undefined => {
      const v = params[k];
      return Array.isArray(v) ? v[0] : v;
    };

    if (get('error')) return { kind: 'denied' };

    const code = get('code');
    const state = get('state');
    if (!code) return { kind: 'error', message: 'Code OAuth manquant dans le retour' };

    const { data } = await api.post<EHouwiyaResult>('/ehouwiya/callback', { code, state });
    return { kind: 'success', data };
  } catch (err) {
    const message =
      err && typeof err === 'object' && 'response' in err
        ? ((err as { response?: { data?: { error?: string } } }).response?.data?.error ??
          'Vérification échouée')
        : (err as Error)?.message ?? 'Vérification échouée';
    return { kind: 'error', message };
  }
}
