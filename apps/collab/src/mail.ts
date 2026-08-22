import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import nodemailer from 'nodemailer';

/**
 * Sending mail, behind a port — the same move as `DeckStore` and
 * `PresentationEngine`, for the same reason: the sign-in flow should not know
 * whether a message left the building.
 *
 * There are two adapters. SMTP is the real one. The development one writes the
 * message to a file and logs it, which is how `pnpm dev` works with no mail
 * server at all and how the browser tests read their own inbox — a magic link
 * is useless to a test it cannot see.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
  /** Shown at startup, so an operator can tell which adapter they are running. */
  readonly description: string;
}

export interface SmtpOptions {
  host: string;
  /** 465 with `secure`, or 587 for STARTTLS. Hetzner offers both. */
  port: number;
  secure: boolean;
  user: string;
  password: string;
}

export interface MailerOptions {
  smtp: SmtpOptions | undefined;
  from: string;
  /** Where the development adapter drops messages it did not really send. */
  spoolDirectory: string;
  /** Force the development adapter even when SMTP is configured. */
  devMailer: boolean;
}

export function createMailer(options: MailerOptions): Mailer {
  if (options.devMailer || !options.smtp) return developmentMailer(options);
  return smtpMailer(options);
}

function smtpMailer({ smtp, from }: MailerOptions): Mailer {
  const { host, port, secure, user, password } = smtp as SmtpOptions;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass: password },
  });

  return {
    description: `SMTP as ${user} via ${host}:${port}`,
    async send({ to, subject, text }) {
      await transport.sendMail({ from, to, subject, text });
    },
  };
}

/**
 * Discrete variables rather than a connection URL, because the two things most
 * likely to appear in a mailbox password — `@` and `[` — both have to be
 * percent-encoded inside one, and a mis-encoded URL fails as an authentication
 * error, which is the least informative way to learn you mistyped a bracket.
 */
export function smtpFromEnv(env: Record<string, string | undefined>): SmtpOptions | undefined {
  const host = env.SMTP_HOST;
  const user = env.SMTP_USER;
  const password = env.SMTP_PASSWORD;
  if (!host || !user || !password) return undefined;

  const port = Number(env.SMTP_PORT ?? 465);
  return { host, port, secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465, user, password };
}

/**
 * One file per recipient rather than one file overall: two people signing in at
 * the same moment — which is exactly what the accounts test does — would
 * otherwise race for the same filename and one of them would read the other's
 * link.
 */
function developmentMailer({ spoolDirectory }: MailerOptions): Mailer {
  return {
    description: `development — messages are written to ${spoolDirectory}, not sent`,
    async send({ to, subject, text }) {
      mkdirSync(spoolDirectory, { recursive: true });
      writeFileSync(
        join(spoolDirectory, `${spoolName(to)}.json`),
        JSON.stringify({ to, subject, text, at: Date.now() }, null, 2),
      );
      console.log(`[mail] ${to}: ${subject}\n${text}`);
    },
  };
}

export interface ShareMailInput {
  deckTitle: string;
  /** Display name of the person doing the sharing, and their address. */
  sharedBy: string;
  sharedByEmail: string;
  role: 'editor' | 'viewer';
  /** Absolute link to the deck. */
  url: string;
  /** Whether the recipient already has an account here. */
  hasAccount: boolean;
}

/**
 * The message somebody gets when a deck is shared with them.
 *
 * Composed as a pure function so what it says can be tested without a mail
 * server, and so the two cases stay one message with one difference: a person
 * without an account is told, in one sentence, what will happen when they
 * follow the link. They are not sent a sign-in token — an invitation may be
 * read days later, and a link that signs in whoever opens it is a heavier thing
 * to put in somebody's mailbox than a link to a page that asks who they are.
 */
export function shareMail(input: ShareMailInput): { subject: string; text: string } {
  const access = input.role === 'editor' ? 'edit' : 'view';

  return {
    subject: `${input.sharedBy} shared "${input.deckTitle}" with you`,
    text: [
      `${input.sharedBy} (${input.sharedByEmail}) shared a deck with you on openslides.`,
      '',
      `    ${input.deckTitle} — you can ${access} it`,
      `    ${input.url}`,
      '',
      input.hasAccount
        ? 'It is in your decks the next time you sign in.'
        : 'You do not have an account yet. Open the link, enter this address, and the deck will be waiting for you.',
    ].join('\n'),
  };
}

/** An address is not a filename; anything outside this set becomes an underscore. */
export function spoolName(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}
