import { useConnectionStatus, usePeers } from './usePresence.ts';

/**
 * Who else is here, and whether "here" is currently reachable.
 *
 * The connection dot is not decoration. This editor keeps working with the
 * server down, which is the point of local-first — and also means a user has no
 * other way to tell that their collaborator stopped seeing their changes ten
 * minutes ago. One honest indicator is the whole cost of that promise.
 */
const STATUS_LABEL = {
  connected: 'Connected',
  connecting: 'Reconnecting…',
  offline: 'Offline — your changes are saved locally',
} as const;

/** More avatars than this becomes a count, not a row of faces. */
const MAX_AVATARS = 4;

export function Avatars() {
  const peers = usePeers();
  const status = useConnectionStatus();

  const shown = peers.slice(0, MAX_AVATARS);
  const overflow = peers.length - shown.length;

  return (
    <div className="os-presence" data-status={status}>
      {shown.map((peer) => (
        <span
          key={peer.clientId}
          className="os-presence__avatar"
          style={{ background: peer.user.colour }}
          title={peer.user.name}
        >
          {initials(peer.user.name)}
        </span>
      ))}
      {overflow > 0 && <span className="os-presence__avatar os-presence__avatar--more">+{overflow}</span>}
      <span className="os-presence__status" title={STATUS_LABEL[status]} aria-label={STATUS_LABEL[status]} />
    </div>
  );
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}
