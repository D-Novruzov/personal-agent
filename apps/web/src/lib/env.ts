// Typed access to the public Vite env. Only VITE_* values exist in the bundle;
// never read secrets here.

export type ApiMode = 'mock' | 'http';

export const API_MODE: ApiMode =
  import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock';

export const VAPID_PUBLIC_KEY: string =
  import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';
