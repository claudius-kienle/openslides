import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type DeckDetail } from '../api.ts';

/**
 * Who else can see this deck.
 *
 * Modelled on the sharing dialog every document tool has, for the reason those
 * converged on it: the question a person actually has is "who can see this",
 * and a list of names answers it before the controls do. Invitations to people
 * without accounts sit in the same list, marked pending, because from the
 * owner's side there is no difference — they invited an address either way.
 */
export interface ShareDialogProps {
  deckId: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function ShareDialog({ deckId, open, onOpenChange }: ShareDialogProps) {
  const [detail, setDetail] = useState<DeckDetail | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNote(null);
    void api.getDeck(deckId).then(setDetail).catch(() => setDetail(null));
  }, [deckId, open]);

  const invite = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.share(deckId, email, role);
      setDetail((current) =>
        current ? { ...current, members: result.members, invites: result.invites } : current,
      );
      setNote(
        [
          result.result === 'invited'
            ? `${email} has no account yet — the deck is waiting for them when they sign in.`
            : `${email} now has access.`,
          result.notified ? 'We emailed them a link.' : 'We could not email them, so send them the link yourself.',
        ].join(' '),
      );
      setEmail('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'could not share the deck');
    } finally {
      setBusy(false);
    }
  };

  const isOwner = detail?.role === 'owner';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 w-[min(30rem,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-[#2a3446] bg-[#0f1117] p-5 text-slate-200 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-base font-semibold">Share this deck</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-slate-500">
                {detail ? detail.deck.title : 'Loading…'}
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded p-1 text-slate-500 hover:bg-[#1a2130] hover:text-slate-200">
              <X size={16} />
            </Dialog.Close>
          </div>

          {isOwner && (
            <form onSubmit={invite} className="mt-4 flex gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="colleague@example.com"
                className="min-w-0 flex-1 rounded-md border border-[#2a3446] bg-[#0b0d12] px-2.5 py-1.5 text-sm outline-none placeholder:text-slate-600 focus:border-blue-600"
              />
              <select
                aria-label="Access level"
                value={role}
                onChange={(event) => setRole(event.target.value as 'editor' | 'viewer')}
                className="rounded-md border border-[#2a3446] bg-[#0b0d12] px-2 py-1.5 text-sm"
              >
                <option value="viewer">Can view</option>
                <option value="editor">Can edit</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-blue-50 hover:bg-blue-600 disabled:opacity-50"
              >
                Share
              </button>
            </form>
          )}

          {note && <p className="mt-2 text-xs text-emerald-400">{note}</p>}
          {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}

          <ul className="mt-4 space-y-1">
            {detail?.members.map((member) => (
              <li key={member.userId} className="flex items-center gap-3 rounded px-1 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {member.name || member.email}
                  <span className="ml-2 text-xs text-slate-500">{member.email}</span>
                </span>
                {member.role === 'owner' || !isOwner ? (
                  <span className="text-xs text-slate-500">{ROLE_LABELS[member.role]}</span>
                ) : (
                  <RoleControl
                    value={member.role}
                    onChange={(next) =>
                      api
                        .setRole(deckId, member.userId, next)
                        .then((result) =>
                          setDetail((current) => (current ? { ...current, members: result.members } : current)),
                        )
                    }
                    onRemove={() =>
                      api
                        .unshare(deckId, member.userId)
                        .then((result) =>
                          setDetail((current) => (current ? { ...current, ...result } : current)),
                        )
                    }
                  />
                )}
              </li>
            ))}

            {detail?.invites.map((pending) => (
              <li
                key={pending.email}
                className="flex items-center gap-3 rounded px-1 py-1.5 text-sm text-slate-400"
              >
                <span className="min-w-0 flex-1 truncate">
                  {pending.email}
                  <span className="ml-2 rounded bg-[#1a2130] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-500">
                    invited
                  </span>
                </span>
                {isOwner && (
                  <RoleControl
                    value={pending.role === 'editor' ? 'editor' : 'viewer'}
                    disabled
                    onRemove={() =>
                      api
                        .unshare(deckId, pending.email)
                        .then((result) =>
                          setDetail((current) => (current ? { ...current, ...result } : current)),
                        )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  editor: 'Can edit',
  viewer: 'Can view',
};

function RoleControl({
  value,
  disabled,
  onChange,
  onRemove,
}: {
  value: 'editor' | 'viewer';
  disabled?: boolean;
  onChange?(role: 'editor' | 'viewer'): void;
  onRemove(): void;
}) {
  return (
    <span className="flex items-center gap-1">
      <select
        aria-label="Access level"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange?.(event.target.value as 'editor' | 'viewer')}
        className="rounded border border-[#2a3446] bg-[#0b0d12] px-1.5 py-1 text-xs disabled:opacity-60"
      >
        <option value="viewer">Can view</option>
        <option value="editor">Can edit</option>
      </select>
      <button
        type="button"
        title="Remove access"
        onClick={onRemove}
        className="rounded p-1 text-slate-500 hover:bg-[#1a2130] hover:text-rose-400"
      >
        <X size={14} />
      </button>
    </span>
  );
}
