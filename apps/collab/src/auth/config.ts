import type { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { magicLink } from 'better-auth/plugins/magic-link';
import { claimInvites } from '../decks.ts';
import type { Mailer } from '../mail.ts';

/**
 * Accounts.
 *
 * Sign-in is a magic link and nothing else. There is no password to hash, leak,
 * reset or support, and — the reason it was chosen over the alternatives —
 * inviting someone who has never heard of this server is the *same* flow as
 * signing them in: one address, one mail, one link.
 *
 * Better Auth owns the session cookie, the token lifetime and the rate limit.
 * What is ours is the two hooks below: how a message is sent, and what happens
 * the first time an account exists.
 */
export interface AuthOptions {
  db: DatabaseSync;
  mailer: Mailer;
  secret: string;
  /** Where the *application* is served — the link has to open in the browser. */
  baseURL: string;
  /**
   * Origins allowed to call the API and to be redirected to. `baseURL` is
   * always one; the rest exist because a laptop serving to a phone is reached
   * by two names at once — `localhost` and its address on the network.
   */
  extraOrigins?: string[];
  /** `invite-only` refuses accounts that were not invited to a deck. */
  signup: 'open' | 'invite-only';
  /**
   * Whether `x-forwarded-for` may be believed. Off by default: the header is
   * trivially forged, and a forged one turns a per-client rate limit into no
   * rate limit at all. Turn it on only when a reverse proxy in front of this
   * server *overwrites* it.
   */
  trustProxy: boolean;
  /**
   * Off only where the caller is not the public — a browser test suite signing
   * in a dozen times a minute shares one bucket with everybody else when no
   * client IP can be resolved, and is indistinguishable from an attack.
   */
  rateLimit?: boolean;
}

/** Long enough to switch to a mail client, short enough to be worthless later. */
const LINK_TTL_SECONDS = 600;

export function createAuth({
  db,
  mailer,
  secret,
  baseURL,
  signup,
  trustProxy,
  rateLimit = true,
  extraOrigins = [],
}: AuthOptions) {
  return betterAuth({
    database: db,
    secret,
    baseURL,
    // The app and the API share an origin in every supported deployment; this
    // is the escape hatch for a split one, and for a development machine
    // answering to more than one name.
    trustedOrigins: [baseURL, ...extraOrigins],
    rateLimit: { enabled: rateLimit },
    // Without a trusted header every caller shares one bucket, which is coarse
    // but never wrong in the dangerous direction.
    ...(trustProxy ? { advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } } } : {}),

    databaseHooks: {
      user: {
        create: {
          /**
           * A magic link carries an address and nothing else, so an account
           * would otherwise be created with an empty name — and presence would
           * show a coloured dot belonging to nobody. The local part of the
           * address is a decent first guess and the person can change it.
           */
          before: async (user) => ({
            data: { ...user, name: user.name?.trim() || user.email.split('@')[0] },
          }),
          after: async (user) => {
            // An invitation is addressed to an email, so it can only become a
            // membership once that email has an account behind it.
            const claimed = claimInvites(db, { id: user.id, email: user.email });
            if (claimed > 0) console.log(`[auth] ${user.email} joined ${claimed} shared deck(s)`);
          },
        },
      },
    },

    plugins: [
      magicLink({
        expiresIn: LINK_TTL_SECONDS,
        disableSignUp: signup === 'invite-only',
        sendMagicLink: async ({ email, url }) => {
          await mailer.send({
            to: email,
            subject: 'Sign in to openslides',
            text: [
              'Open this link to sign in:',
              '',
              url,
              '',
              `The link works once and expires in ${LINK_TTL_SECONDS / 60} minutes.`,
              'If you did not ask to sign in, nothing has happened — ignore this message.',
            ].join('\n'),
          });
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
