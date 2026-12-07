/**
 * pnpm e2e:send — creates ONE PENDING draft from the PERSONAL account to your
 * own personal address, through the running agent's API. It never approves or
 * sends: approve it yourself in the app (Approvals), then run
 *   pnpm e2e:status <id>
 *
 * Uses the PERSONAL read grant only to look up your address (Gmail profile).
 * Prints the action id and a masked address; never tokens or the body.
 */
import { googleOAuthConfigFromEnv, GoogleTokenService } from '@agent/gmail/tokens';

const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';
const mask = (a: string) => a.replace(/^(.).*(@.*)$/, '$1***$2');

async function main(): Promise<void> {
  const tokens = new GoogleTokenService(googleOAuthConfigFromEnv(process.env));
  const token = await tokens.getAccessToken('PERSONAL', 'read');
  const profile = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!profile.ok) throw new Error(`Gmail profile lookup failed: HTTP ${profile.status}`);
  const { emailAddress } = (await profile.json()) as { emailAddress: string };

  const res = await fetch(`${API}/api/actions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      account: 'PERSONAL',
      payload: {
        to: [emailAddress],
        subject: 'Emzo test ✓ ტესტი',
        body: 'გამარჯობა! ეს არის Emzo-ს სატესტო წერილი.\nHello! This is a test email from Emzo.',
      },
    }),
  });
  if (!res.ok) throw new Error(`POST /api/actions failed: HTTP ${res.status} ${await res.text()}`);
  const action = (await res.json()) as { id: string; status: string };
  console.log(`Draft created: ${action.id} (${action.status}) PERSONAL -> ${mask(emailAddress)}`);
  console.log('Nothing was sent. Approve it in the app (Approvals), then:');
  console.log(`  pnpm e2e:status ${action.id}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
