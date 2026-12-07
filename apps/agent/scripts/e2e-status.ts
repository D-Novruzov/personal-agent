/** pnpm e2e:status <action id> — status, Gmail message id and error of one action. */
const API = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';

async function main(): Promise<void> {
  const id = process.argv[2];
  if (!id) throw new Error('usage: pnpm e2e:status <action id>');
  const res = await fetch(`${API}/api/actions/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`GET /api/actions/${id} failed: HTTP ${res.status}`);
  const a = (await res.json()) as {
    status: string;
    sentMessageId?: string | null;
    error?: string | null;
  };
  console.log(`status:          ${a.status}`);
  console.log(`gmail message id: ${a.sentMessageId ?? '-'}`);
  if (a.error) console.log(`error:           ${a.error.split('\n')[0]}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
