import { useEffect, useMemo, useState } from 'react';
import { ADULT_CATEGORIES, MIN_PLAYERS } from '@impostor/shared';
import type { Player, QuestionCategory } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { PlayerChip } from '../components/PlayerChip';
import { useT, type Translate } from '../i18n';
import { generateQrSvg } from '../lib/qrcode';
import { useGameStore } from '../state/store';
import { selectServerState } from '../state/selectors';

const WAITING_HINT_DELAY_MS = 30_000;

interface LobbyProps {
  /**
   * Explicit join URL. When omitted, the Lobby derives one from
   * `window.location.origin` and the session code so every player (not just
   * the host) can show the QR to anyone nearby.
   */
  joinUrl?: string;
  onStartGame?: () => void;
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
  maxWidth: '900px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)'
};

const headerRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const bodyRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  gap: 'var(--space-4)',
  flexWrap: 'wrap',
  alignItems: 'flex-start'
};

const qrColumnStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 'var(--space-2)'
};

const rosterColumnStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
  flex: '1 1 240px',
  minWidth: '200px'
};

const rosterStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  flexWrap: 'wrap',
  gap: 'var(--space-2)'
};

const codeStyle: React.CSSProperties = {
  fontFamily: 'var(--font-mono, monospace)',
  fontSize: 'var(--font-size-xl)',
  fontWeight: 700,
  letterSpacing: '0.15em'
};

const codeLargeStyle: React.CSSProperties = {
  ...codeStyle,
  fontSize: 'calc(var(--font-size-xl) * 1.5)'
};

const qrButtonStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  padding: 0,
  cursor: 'pointer'
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0, 0, 0, 0.85)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 'var(--space-3)',
  padding: 'var(--space-4)',
  zIndex: 1000
};

const overlayInnerStyle: React.CSSProperties = {
  background: 'var(--colour-background)',
  padding: 'var(--space-3)',
  borderRadius: 'var(--radius-md)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 'var(--space-3)',
  maxWidth: '100%',
  maxHeight: '100%'
};

const overlayQrWrapperStyle: React.CSSProperties = {
  width: 'min(70vh, 70vw)',
  aspectRatio: '1 / 1',
  display: 'flex'
};

const hintStyle: React.CSSProperties = {
  color: 'var(--colour-text-muted)',
  fontStyle: 'italic',
  margin: 0
};

const categoriesRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-1)'
};

const categoriesLabelStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em'
};

const categoriesPillsStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  flexWrap: 'wrap',
  gap: 'var(--space-2)'
};

const categoryPillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--space-1)',
  padding: 'var(--space-1) var(--space-2)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--colour-surface)',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--colour-text-muted)',
  color: 'var(--colour-text)',
  fontSize: 'var(--font-size-xs)'
};

const categoryAdultPillStyle: React.CSSProperties = {
  ...categoryPillStyle,
  borderColor: 'var(--colour-danger)'
};

const categoryAdultBadgeStyle: React.CSSProperties = {
  padding: '0 var(--space-1)',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--colour-danger)',
  color: 'var(--colour-text)',
  fontSize: 'var(--font-size-xs)',
  fontWeight: 700
};

function QrSvg({ svg, size }: { svg: string | null; size: number | 'fluid' }): JSX.Element {
  const dimensions: React.CSSProperties =
    size === 'fluid' ? { width: '100%', height: '100%' } : { width: size, height: size };
  if (svg === null) {
    return (
      <div
        data-testid="qr-placeholder"
        style={{ ...dimensions, background: 'var(--colour-surface)' }}
      />
    );
  }
  return (
    <div
      data-testid="qr-svg"
      style={{ ...dimensions, display: 'flex' }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function useQrSvg(joinUrl: string | undefined, size: number): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    if (joinUrl === undefined || joinUrl === '') {
      setSvg(null);
      return;
    }
    let cancelled = false;
    generateQrSvg(joinUrl, { size })
      .then((markup) => {
        if (!cancelled) setSvg(markup);
      })
      .catch(() => {
        if (!cancelled) setSvg(null);
      });
    return () => {
      cancelled = true;
    };
  }, [joinUrl, size]);
  return svg;
}

function useWaitingHint(): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const handle = setTimeout(() => setShow(true), WAITING_HINT_DELAY_MS);
    return () => clearTimeout(handle);
  }, []);
  return show;
}

function Roster({
  players,
  hostPlayerId
}: {
  players: Player[];
  hostPlayerId: string;
}): JSX.Element {
  return (
    <div data-testid="lobby-roster" style={rosterStyle}>
      {players.map((p) => (
        <PlayerChip
          key={p.id}
          name={p.name}
          connected={p.connected}
          isHost={p.id === hostPlayerId}
        />
      ))}
    </div>
  );
}

const ADULT_CATEGORY_SET: ReadonlySet<QuestionCategory> = new Set(ADULT_CATEGORIES);

function CategoriesRow({
  categories,
  t
}: {
  categories: QuestionCategory[];
  t: Translate;
}): JSX.Element | null {
  if (categories.length === 0) return null;
  return (
    <div data-testid="lobby-categories" style={categoriesRowStyle}>
      <span style={categoriesLabelStyle}>{t('lobby.categories_label')}</span>
      <div style={categoriesPillsStyle}>
        {categories.map((id) => {
          const adult = ADULT_CATEGORY_SET.has(id);
          return (
            <span
              key={id}
              data-testid={`lobby-category-${id}`}
              data-adult={adult ? 'true' : 'false'}
              style={adult ? categoryAdultPillStyle : categoryPillStyle}
            >
              <span>{t(`category.name.${id}`)}</span>
              {adult ? (
                <span aria-hidden="true" style={categoryAdultBadgeStyle}>
                  {t('categories.badge.adult')}
                </span>
              ) : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function LobbyScreen({ joinUrl, onStartGame }: LobbyProps = {}): JSX.Element {
  const t = useT();
  const state = useGameStore(selectServerState);
  const [qrExpanded, setQrExpanded] = useState(false);

  const code = state?.code ?? '';
  const players = useMemo(() => state?.players ?? [], [state]);
  const enabledCategories = useMemo<QuestionCategory[]>(
    () => state?.enabledCategories ?? [],
    [state]
  );
  const hostPlayerId = state?.hostPlayerId ?? '';
  const selfId = state?.selfId ?? '';
  const isHost = selfId !== '' && selfId === hostPlayerId;

  const effectiveJoinUrl = useMemo<string | undefined>(() => {
    if (joinUrl !== undefined && joinUrl !== '') return joinUrl;
    if (typeof window === 'undefined' || code === '') return undefined;
    return `${window.location.origin}/?code=${code}`;
  }, [joinUrl, code]);

  const smallQr = useQrSvg(effectiveJoinUrl, 256);
  const largeQr = useQrSvg(qrExpanded ? effectiveJoinUrl : undefined, 512);

  const canStart = players.length >= MIN_PLAYERS;
  const showWaitingHint = useWaitingHint();

  const handleStart = (): void => {
    onStartGame?.();
  };

  return (
    <div data-testid="screen-lobby" style={rootStyle}>
      <Card style={cardStyle}>
        <div style={headerRowStyle}>
          <Heading level={1}>{t('lobby.title')}</Heading>
          <div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--colour-text-muted)' }}>
              {t('lobby.code_label')}
            </div>
            <div data-testid="lobby-code" style={codeStyle}>
              {code}
            </div>
          </div>
        </div>

        <CategoriesRow categories={enabledCategories} t={t} />

        <div style={bodyRowStyle}>
          {effectiveJoinUrl !== undefined ? (
            <div style={qrColumnStyle}>
              <button
                type="button"
                aria-label={t('lobby.qr_enlarge')}
                onClick={() => setQrExpanded(true)}
                style={qrButtonStyle}
                data-testid="lobby-qr-button"
              >
                <QrSvg svg={smallQr} size={256} />
              </button>
            </div>
          ) : null}

          <div style={rosterColumnStyle}>
            <Heading level={3}>{t('lobby.players_label', { count: players.length })}</Heading>
            <Roster players={players} hostPlayerId={hostPlayerId} />
          </div>
        </div>

        {isHost ? (
          <Button onClick={handleStart} disabled={!canStart} data-testid="lobby-start-button">
            {t('lobby.start')}
          </Button>
        ) : showWaitingHint ? (
          <p data-testid="lobby-waiting-hint" style={hintStyle}>
            {t('lobby.waiting')}
          </p>
        ) : null}
      </Card>

      {qrExpanded && effectiveJoinUrl !== undefined ? (
        <div
          data-testid="lobby-qr-overlay"
          style={overlayStyle}
          role="dialog"
          aria-label={t('lobby.qr_dialog_label')}
          onClick={() => setQrExpanded(false)}
        >
          <div style={overlayInnerStyle} onClick={(e) => e.stopPropagation()}>
            <div style={overlayQrWrapperStyle}>
              <QrSvg svg={largeQr} size="fluid" />
            </div>
            <div data-testid="lobby-code-large" style={codeLargeStyle}>
              {code}
            </div>
            <Button variant="secondary" onClick={() => setQrExpanded(false)}>
              {t('lobby.qr_close')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
