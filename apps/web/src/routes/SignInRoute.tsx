import { useState } from 'react';
import { sendSignInLink, useSession } from '../auth-client.ts';
import { Logo } from '../Logo.tsx';
import { nextAfterSignIn } from '../session.ts';

/**
 * Signing in, which is one field.
 *
 * There is no password, so there is no second field, no confirmation step, no
 * "forgot" link and no strength meter — the whole surface is an address and a
 * button, and the same form serves someone who has been here for a year and
 * someone who has never heard of it.
 */
export function SignInRoute() {
  const { data: session, isPending } = useSession();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  if (!isPending && session) {
    window.location.hash = nextAfterSignIn();
    return null;
  }

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setState('sending');
    setError(null);
    try {
      // The link comes back to wherever they were headed — the deck somebody
      // shared with them, most often, rather than a library they have to search.
      await sendSignInLink(email, `/${nextAfterSignIn()}`);
      setState('sent');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'could not send the link');
      setState('idle');
    }
  };

  return (
    <div className="grid h-full place-items-center bg-[#0b0d12] px-4">
      <div className="w-full max-w-sm">
        <h1 className="flex justify-center text-2xl font-semibold text-slate-100">
          <Logo size={32} className="gap-2.5" />
        </h1>
        <p className="mt-2 text-center text-sm text-slate-500">
          Collaborative decks that present with reveal.js.
        </p>

        {state === 'sent' ? (
          <div className="mt-8 rounded-lg border border-[#2a3446] bg-[#0f1117] p-5 text-center">
            <p className="text-sm text-slate-200">Check your inbox.</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              A sign-in link is on its way to {email}. It works once, and expires in ten minutes.
            </p>
            <button
              type="button"
              className="mt-4 text-xs text-slate-400 underline hover:text-slate-200"
              onClick={() => setState('idle')}
            >
              Use a different address
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-3">
            <label className="block text-xs font-medium text-slate-400" htmlFor="email">
              Email address
            </label>
            <input
              id="email"
              type="email"
              required
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-md border border-[#2a3446] bg-[#0f1117] px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={state === 'sending'}
              className="w-full rounded-md bg-blue-700 px-3 py-2 text-sm font-medium text-blue-50 hover:bg-blue-600 disabled:opacity-50"
            >
              {state === 'sending' ? 'Sending…' : 'Send me a sign-in link'}
            </button>
            {error && <p className="text-xs text-rose-400">{error}</p>}
            <p className="pt-2 text-center text-xs leading-relaxed text-slate-600">
              No password. We mail you a link and that is the whole of it.
            </p>
          </form>
        )}

        <p className="mt-8 text-center text-xs text-slate-600">
          <a className="underline hover:text-slate-400" href="#/">
            What is openslides?
          </a>
        </p>
      </div>
    </div>
  );
}
