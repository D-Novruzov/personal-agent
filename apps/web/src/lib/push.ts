import type { ApiClient } from '../api';
import { pushSubscriptionSchema } from '@agent/contracts';
import { VAPID_PUBLIC_KEY } from './env';

// VAPID keys are base64url; the PushManager wants an ArrayBuffer-backed view.
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const buf = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return buf;
}

export type PushEnableResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'no-vapid-key' | 'error'; detail?: string };

/**
 * Request notification permission, subscribe via the service worker using the
 * public VAPID key, and send the subscription to the api (mock no-ops it).
 */
export async function enablePush(api: ApiClient): Promise<PushEnableResult> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  if (!VAPID_PUBLIC_KEY) {
    return { ok: false, reason: 'no-vapid-key' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'denied' };

  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    const subscription =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      }));

    // Validate against the shared contract before sending.
    const dto = pushSubscriptionSchema.parse(subscription.toJSON());
    await api.subscribePush(dto);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'error', detail: String(err) };
  }
}
