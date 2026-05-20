import { useState } from 'react';
import type { Player } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { useT } from '../i18n';
import { useGameStore } from '../state/store';
import { selectMyPlayer, selectPlayers, selectServerState } from '../state/selectors';

export interface VoteProps {
  onCastVote?: (suspectId: string | null) => void;
  onLockVote?: () => void;
}

const rootStyle: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--space-4)',
  background: 'var(--colour-background)',
  color: 'var(--colour-text)'
};

const cardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '1000px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)'
};

const pickerStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
  gap: 'var(--space-2)'
};

const baseChipStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  padding: 'var(--space-2) var(--space-3)',
  minHeight: 'var(--tap-target-min)',
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  borderRadius: 'var(--radius-lg)',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 600,
  borderWidth: '2px',
  borderStyle: 'solid',
  borderColor: 'transparent',
  cursor: 'pointer'
};

const selectedChipStyle: React.CSSProperties = {
  background: 'var(--colour-accent)',
  color: 'var(--colour-background)',
  borderColor: 'var(--colour-accent)',
  transform: 'scale(1.04)'
};

const lockedChipStyle: React.CSSProperties = {
  cursor: 'not-allowed',
  opacity: 0.7
};

const footerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const statusStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-sm)',
  color: 'var(--colour-text-muted)',
  margin: 0
};

interface SuspectChipProps {
  player: Player;
  selected: boolean;
  locked: boolean;
  onSelect: (id: string) => void;
}

function SuspectChip({ player, selected, locked, onSelect }: SuspectChipProps): JSX.Element {
  const merged: React.CSSProperties = {
    ...baseChipStyle,
    ...(selected ? selectedChipStyle : {}),
    ...(locked ? lockedChipStyle : {})
  };
  return (
    <button
      type="button"
      data-testid={`vote-chip-${player.id}`}
      data-selected={selected ? 'true' : 'false'}
      aria-pressed={selected}
      disabled={locked}
      onClick={() => onSelect(player.id)}
      style={merged}
    >
      {player.name}
    </button>
  );
}

export function VoteScreen({ onCastVote, onLockVote }: VoteProps = {}): JSX.Element {
  const t = useT();
  const players = useGameStore(selectPlayers);
  const me = useGameStore(selectMyPlayer);
  const state = useGameStore(selectServerState);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);

  const suspects = players.filter((p) => p.id !== me?.id);
  const lockedCount = state?.votesLockedCount ?? 0;
  const totalPlayers = players.length;

  const handleSelect = (id: string): void => {
    if (locked) return;
    setSelectedId(id);
    onCastVote?.(id);
  };

  const handleLock = (): void => {
    if (locked || selectedId === null) return;
    setLocked(true);
    onLockVote?.();
  };

  return (
    <div data-testid="screen-vote" style={rootStyle}>
      <Card style={cardStyle}>
        <Heading level={2}>{t('vote.title')}</Heading>
        <div data-testid="vote-picker" style={pickerStyle}>
          {suspects.map((p) => (
            <SuspectChip
              key={p.id}
              player={p}
              selected={selectedId === p.id}
              locked={locked}
              onSelect={handleSelect}
            />
          ))}
        </div>
        <div style={footerStyle}>
          <p data-testid="vote-status" style={statusStyle}>
            {t('vote.locked_count', { locked: lockedCount, total: totalPlayers })}
          </p>
          <Button
            onClick={handleLock}
            disabled={locked || selectedId === null}
            data-testid="vote-lock-button"
          >
            {locked ? t('vote.locked') : t('vote.lock')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
