/**
 * Which mailbox an operation targets.
 *
 * Mail adapters use the lowercase form ('personal' | 'university').
 * The database enum uses the uppercase {@link AccountKind} form.
 */
export type Account = 'personal' | 'university';

/** Database-facing account enum (Prisma: PERSONAL | UNIVERSITY). */
export type AccountKind = 'PERSONAL' | 'UNIVERSITY';
