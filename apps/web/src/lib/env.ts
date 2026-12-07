// Typed access to the public Vite env. Only VITE_* values exist in the bundle;
// never read secrets here. The VAPID public key comes from GET /api/push/public-key.

export type ApiMode = 'mock' | 'http';

export const API_MODE: ApiMode = 'http';
