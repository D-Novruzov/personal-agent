/**
 * Which mailbox an operation targets. Matches the Prisma `AccountKind` enum
 * and the web contract (`accountSchema`).
 *
 * Each account has TWO Google refresh tokens: one with read scope and one
 * with send scope (see {@link GoogleTokens}).
 */
export type AccountKind = 'PERSONAL' | 'UNIVERSITY';

export const ACCOUNTS: readonly AccountKind[] = ['PERSONAL', 'UNIVERSITY'];
