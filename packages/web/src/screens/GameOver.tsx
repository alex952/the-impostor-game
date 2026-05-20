import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { FinalStanding, Player } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { Scoreboard } from '../components/Scoreboard';
import { useT, type Translate } from '../i18n';
import { useGameStore } from '../state/store';
import {
  selectFinalStandings,
  selectMyPlayer,
  selectPlayers,
  selectScores,
  selectServerState
} from '../state/selectors';

interface GameOverProps {
  onRematch?: () => void;
  onLeave?: () => void;
}

interface Standing {
  player: Player;
  score: number;
  rank: number;
}

const rootStyle: CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--space-4)',
  background: 'var(--colour-background)',
  color: 'var(--colour-text)'
};

const cardStyle: CSSProperties = {
  width: '100%',
  maxWidth: '1000px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)'
};

const headerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 'var(--space-2)',
  textAlign: 'center'
};

const winnersStyle: CSSProperties = {
  fontSize: 'var(--font-size-lg)',
  fontWeight: 700,
  color: 'var(--colour-accent)',
  margin: 0
};

const podiumRowStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'flex-end',
  justifyContent: 'center',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const podiumBaseStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: 'var(--space-2)',
  padding: 'var(--space-3)',
  background: 'var(--colour-surface)',
  borderRadius: 'var(--radius-md)',
  border: '2px solid transparent',
  minWidth: '160px',
  flex: '0 1 200px'
};

const podiumSizeForRank: Record<1 | 2 | 3, CSSProperties> = {
  1: { minHeight: '220px', borderColor: 'var(--colour-accent)' },
  2: { minHeight: '170px' },
  3: { minHeight: '140px' }
};

const podiumRankLabelStyle: CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  color: 'var(--colour-text-muted)',
  fontWeight: 700
};

const podiumNameStyleForRank: Record<1 | 2 | 3, CSSProperties> = {
  1: { fontSize: 'var(--font-size-lg)', fontWeight: 800, textAlign: 'center', margin: 0 },
  2: { fontSize: 'var(--font-size-md)', fontWeight: 700, textAlign: 'center', margin: 0 },
  3: { fontSize: 'var(--font-size-md)', fontWeight: 700, textAlign: 'center', margin: 0 }
};

const podiumScoreStyle: CSSProperties = {
  fontSize: 'var(--font-size-md)',
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
  margin: 0
};

const scoreboardSectionStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)'
};

const footerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

function buildStandings(
  players: Player[],
  scores: Record<string, number>,
  finalStandings: FinalStanding[]
): Standing[] {
  const playerById = new Map(players.map((p) => [p.id, p]));

  const ordered =
    finalStandings.length > 0
      ? finalStandings
          .map((entry) => {
            const player = playerById.get(entry.playerId);
            if (player === undefined) return null;
            return { player, score: entry.score };
          })
          .filter((entry): entry is { player: Player; score: number } => entry !== null)
      : players
          .map((player) => ({ player, score: scores[player.id] ?? 0 }))
          .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return a.player.joinedAt - b.player.joinedAt;
          });

  let lastScore = Number.NaN;
  let lastRank = 0;
  return ordered.map((entry, index) => {
    if (entry.score !== lastScore) {
      lastRank = index + 1;
      lastScore = entry.score;
    }
    return { ...entry, rank: lastRank };
  });
}

function pickPodium(standings: Standing[]): Standing[] {
  if (standings.length === 0) return [];
  const leaderScore = standings[0]?.score;
  if (leaderScore === undefined) return [];
  const leaders = standings.filter((s) => s.score === leaderScore);
  const desired = Math.max(3, leaders.length + 2);
  return standings.slice(0, Math.min(desired, standings.length));
}

function arrangePodiumForDisplay(podium: Standing[]): Standing[] {
  const byRank = new Map<number, Standing[]>();
  for (const entry of podium) {
    const bucket = byRank.get(entry.rank) ?? [];
    bucket.push(entry);
    byRank.set(entry.rank, bucket);
  }
  const ranks = [...byRank.keys()].sort((a, b) => a - b);
  const out: Standing[] = [];
  const left: Standing[] = [];
  const right: Standing[] = [];
  let toggleLeft = true;
  for (const rank of ranks) {
    const bucket = byRank.get(rank);
    if (bucket === undefined) continue;
    if (rank === 1) {
      out.push(...bucket);
      continue;
    }
    for (const entry of bucket) {
      if (toggleLeft) left.push(entry);
      else right.push(entry);
      toggleLeft = !toggleLeft;
    }
  }
  return [...left.reverse(), ...out, ...right];
}

function joinWinnerNames(winners: Standing[], t: Translate): string {
  const names = winners.map((w) => w.player.name);
  if (names.length === 0) return '';
  if (names.length === 1) return t('gameover.winner_single', { name: names[0] ?? '' });
  const and = t('gameover.tie_and');
  const separator = t('gameover.tie_separator');
  if (names.length === 2) {
    return t('gameover.winner_tie', { names: `${names[0] ?? ''} ${and} ${names[1] ?? ''}` });
  }
  const head = names.slice(0, -1).join(separator);
  const tail = names[names.length - 1] ?? '';
  return t('gameover.winner_tie', { names: `${head} ${and} ${tail}` });
}

function podiumRankStyle(rank: number): CSSProperties {
  const key = (rank >= 1 && rank <= 3 ? rank : 3) as 1 | 2 | 3;
  return { ...podiumBaseStyle, ...podiumSizeForRank[key] };
}

function podiumNameStyle(rank: number): CSSProperties {
  const key = (rank >= 1 && rank <= 3 ? rank : 3) as 1 | 2 | 3;
  return podiumNameStyleForRank[key];
}

function rankLabel(rank: number, t: Translate): string {
  if (rank === 1) return t('gameover.podium.winner');
  if (rank === 2) return t('gameover.podium.second');
  if (rank === 3) return t('gameover.podium.third');
  return t('gameover.podium.rank', { rank });
}

export function GameOverScreen({ onRematch, onLeave }: GameOverProps = {}): JSX.Element {
  const t = useT();
  const players = useGameStore(selectPlayers);
  const scores = useGameStore(selectScores);
  const finalStandings = useGameStore(selectFinalStandings);
  const me = useGameStore(selectMyPlayer);
  const state = useGameStore(selectServerState);

  const standings = useMemo(
    () => buildStandings(players, scores, finalStandings),
    [players, scores, finalStandings]
  );

  const winners = useMemo(() => standings.filter((s) => s.rank === 1), [standings]);
  const podium = useMemo(() => pickPodium(standings), [standings]);
  const arrangedPodium = useMemo(() => arrangePodiumForDisplay(podium), [podium]);

  const hostPlayerId = state?.hostPlayerId ?? '';
  const selfId = me?.id ?? '';
  const isHost = selfId !== '' && selfId === hostPlayerId;

  const winnersLine = joinWinnerNames(winners, t);

  return (
    <div data-testid="screen-game-over" style={rootStyle}>
      <Card style={cardStyle}>
        <div style={headerStyle}>
          <Heading level={1}>{t('gameover.title')}</Heading>
          {winnersLine !== '' ? (
            <p data-testid="game-over-winners" style={winnersStyle}>
              {winnersLine}
            </p>
          ) : null}
        </div>

        {arrangedPodium.length > 0 ? (
          <div data-testid="game-over-podium" style={podiumRowStyle}>
            {arrangedPodium.map((entry) => (
              <div
                key={entry.player.id}
                data-testid="game-over-podium-slot"
                data-player-id={entry.player.id}
                data-rank={entry.rank}
                style={podiumRankStyle(entry.rank)}
              >
                <span style={podiumRankLabelStyle}>{rankLabel(entry.rank, t)}</span>
                <p style={podiumNameStyle(entry.rank)}>{entry.player.name}</p>
                <p style={podiumScoreStyle}>
                  {entry.score === 1
                    ? t('gameover.points_one', { score: entry.score })
                    : t('gameover.points_other', { score: entry.score })}
                </p>
              </div>
            ))}
          </div>
        ) : null}

        <div style={scoreboardSectionStyle}>
          <Heading level={3}>{t('gameover.final_standings')}</Heading>
          <Scoreboard
            players={players}
            scores={scores}
            selfId={selfId === '' ? undefined : selfId}
            highlightLeader
          />
        </div>

        <div style={footerStyle}>
          <Button
            variant="secondary"
            onClick={() => onLeave?.()}
            data-testid="game-over-leave-button"
          >
            {t('gameover.leave')}
          </Button>
          {isHost ? (
            <Button onClick={() => onRematch?.()} data-testid="game-over-rematch-button">
              {t('gameover.rematch')}
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

export type { GameOverProps };
