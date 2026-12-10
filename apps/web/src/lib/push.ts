import type { ApiClient } from '../api';
import { pushSubscriptionSchema } from '@agent/contracts';
import { urlBase64ToUint8Array } from './vapid';

export type PushEnableResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'error'; detail?: string };

/** Human text for a failed enable. */
export function pushFailureText(r: Extract<PushEnableResult, { ok: false }>): string {
  switch (r.reason) {
    case 'unsupported':
      return 'This browser cannot receive push. On iPhone: Share → Add to Home Screen, then open the app from the Home Screen. Push also needs HTTPS (or localhost).';
    case 'denied':
      return 'Notifications are blocked for this site. Allow them in the browser/system settings and try again.';
    default:
      return `Could not enable notifications: ${r.detail ?? 'unknown error'}`;
  }
}

/**
 * Ask for permission, subscribe through the service worker with the server's
 * VAPID public key (GET /api/push/public-key) and store the subscription.
 * Re-subscribes when the server's key changed.
 */
export async function enablePush(api: ApiClient): Promise<PushEnableResult> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.isSecureContext) {
    return { ok: false, reason: 'unsupported' };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'denied' };

  try {
    const key = urlBase64ToUint8Array(await api.getPushPublicKey());
    const reg = await navigator.serviceWorker.ready;
    let subscription = await reg.pushManager.getSubscription();
    const current = subscription?.options.applicationServerKey;
    if (subscription && current && !sameKey(new Uint8Array(current), key)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    await api.subscribePush(pushSubscriptionSchema.parse(subscription.toJSON()));
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'error', detail: String(err) };
  }
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
