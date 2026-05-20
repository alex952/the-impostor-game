import type { CSSProperties } from 'react';
import type { Player } from '@impostor/shared';
import { useT } from '../i18n';

interface ScoreboardProps {
  players: Player[];
  scores: Record<string, number>;
  selfId?: string;
  highlightLeader?: boolean;
}

interface Row {
  player: Player;
  score: number;
  rank: number;
}

const containerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
  width: '100%'
};

const rowBaseStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'auto 1fr auto',
  alignItems: 'center',
  gap: 'var(--space-3)',
  padding: 'var(--space-2) var(--space-3)',
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  borderRadius: 'var(--radius-md)',
  minHeight: 'var(--tap-target-min)',
  border: '2px solid transparent'
};

const rankStyle: CSSProperties = {
  fontSize: 'var(--font-size-md)',
  fontWeight: 700,
  color: 'var(--colour-text-muted)',
  minWidth: '2ch',
  textAlign: 'right'
};

const nameStyle: CSSProperties = {
  fontSize: 'var(--font-size-md)',
  fontWeight: 600,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
};

const scoreStyle: CSSProperties = {
  fontSize: 'var(--font-size-lg)',
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums'
};

const selfIndicatorStyle: CSSProperties = {
  marginLeft: 'var(--space-2)',
  fontSize: 'var(--font-size-xs)',
  fontWeight: 600,
  color: 'var(--colour-text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em'
};

function buildRows(players: Player[], scores: Record<string, number>): Row[] {
  const withScores = players.map((player) => ({
    player,
    score: scores[player.id] ?? 0
  }));

  withScores.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.player.joinedAt - b.player.joinedAt;
  });

  let lastScore = Number.NaN;
  let lastRank = 0;
  return withScores.map((entry, index) => {
    if (entry.score !== lastScore) {
      lastRank = index + 1;
      lastScore = entry.score;
    }
    return { ...entry, rank: lastRank };
  });
}

export function Scoreboard({
  players,
  scores,
  selfId,
  highlightLeader = false
}: ScoreboardProps): JSX.Element {
  const t = useT();
  const rows = buildRows(players, scores);
  const topScore = rows.length > 0 ? rows[0]?.score : undefined;

  return (
    <ol
      data-testid="scoreboard"
      style={{ ...containerStyle, listStyle: 'none', margin: 0, padding: 0 }}
    >
      {rows.map((row) => {
        const isLeader = highlightLeader && topScore !== undefined && row.score === topScore;
        const isSelf = selfId !== undefined && row.player.id === selfId;
        const rowStyle: CSSProperties = {
          ...rowBaseStyle,
          borderColor: isLeader ? 'var(--colour-accent)' : 'transparent',
          background: isSelf ? 'var(--colour-background)' : 'var(--colour-surface)'
        };
        return (
          <li
            key={row.player.id}
            data-testid="scoreboard-row"
            data-player-id={row.player.id}
            data-leader={isLeader ? 'true' : 'false'}
            data-self={isSelf ? 'true' : 'false'}
            style={rowStyle}
          >
            <span style={rankStyle} aria-label={t('common.rank_label', { rank: row.rank })}>
              {row.rank}
            </span>
            <span style={nameStyle}>
              {row.player.name}
              {isSelf ? (
                <span data-testid="scoreboard-self-indicator" style={selfIndicatorStyle}>
                  {t('common.scoreboard.self')}
                </span>
              ) : null}
            </span>
            <span style={scoreStyle} aria-label={t('common.points_label', { score: row.score })}>
              {row.score}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export type { ScoreboardProps };
