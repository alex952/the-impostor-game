interface PlayerChipProps {
  name: string;
  connected?: boolean;
  isHost?: boolean;
}

const chipStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--space-2)',
  padding: 'var(--space-2) var(--space-3)',
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  borderRadius: 'var(--radius-lg)',
  fontSize: 'var(--font-size-xs)',
  minHeight: 'var(--tap-target-min)'
};

const dotStyle: React.CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: '50%',
  background: 'var(--colour-accent)'
};

export function PlayerChip({
  name,
  connected = true,
  isHost = false
}: PlayerChipProps): JSX.Element {
  return (
    <span data-testid="player-chip" style={{ ...chipStyle, opacity: connected ? 1 : 0.5 }}>
      {isHost ? <span aria-hidden="true" style={dotStyle} /> : null}
      <span>{name}</span>
    </span>
  );
}
