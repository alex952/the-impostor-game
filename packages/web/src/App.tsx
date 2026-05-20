import { useEffect, useMemo, useState } from 'react';
import type { Locale } from '@impostor/shared';
import './styles/global.css';
import { useGameStore } from './state/store';
import { Landing } from './screens/Landing';
import { CreateGameScreen } from './screens/CreateGame';
import { JoinGameScreen } from './screens/JoinGame';
import { SessionEndedScreen } from './screens/SessionEnded';
import { PhaseRouter } from './PhaseRouter';
import { DisconnectBanner } from './components/DisconnectBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RotateOverlay } from './components/RotateOverlay';
import { LocaleProvider, persistLocale, pickInitialLocale } from './i18n';
import { closeSession, openSession, send } from './lib/session';

type PreScreen = 'landing' | 'create' | 'join';

function readInitialCode(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  return code && code.length > 0 ? code.toUpperCase() : undefined;
}

export function App(): JSX.Element {
  const session = useGameStore((s) => s.session);
  const sessionEnded = useGameStore((s) => s.sessionEnded);
  const kicked = useGameStore((s) => s.kicked);
  const serverState = useGameStore((s) => s.lastServerState);
  const phase = serverState?.phase ?? null;

  const initialCode = readInitialCode();
  const [preScreen, setPreScreen] = useState<PreScreen>(initialCode ? 'join' : 'landing');
  const [userLocale, setUserLocale] = useState<Locale>(() => pickInitialLocale());

  const currentLocale: Locale = useMemo(() => {
    if (session !== null && serverState !== null) return serverState.language;
    return userLocale;
  }, [session, serverState, userLocale]);

  const handleLocaleChange = (next: Locale): void => {
    setUserLocale(next);
    persistLocale(next);
  };

  useEffect(() => {
    return () => {
      closeSession();
    };
  }, []);

  const handleLeave = (): void => {
    closeSession();
    setPreScreen('landing');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('code');
      window.history.replaceState(null, '', url.toString());
    }
  };

  let body: JSX.Element;
  if (!session) {
    body = (
      <>
        {preScreen === 'landing' && (
          <Landing
            onStart={() => setPreScreen('create')}
            onJoin={() => setPreScreen('join')}
            locale={userLocale}
            onLocaleChange={handleLocaleChange}
          />
        )}
        {preScreen === 'create' && (
          <CreateGameScreen
            locale={userLocale}
            onCreated={(response) => {
              openSession({
                code: response.code,
                playerId: response.hostPlayerId,
                token: response.hostToken,
                joinUrl: response.joinUrl
              });
            }}
          />
        )}
        {preScreen === 'join' && (
          <JoinGameScreen
            initialCode={initialCode}
            onJoined={(response, code) => {
              openSession({
                code,
                playerId: response.playerId,
                token: response.token
              });
            }}
          />
        )}
      </>
    );
  } else if (sessionEnded || kicked) {
    body = <SessionEndedScreen onLeave={handleLeave} />;
  } else if (phase === 'cancelled') {
    body = <PhaseRouter onLeave={handleLeave} />;
  } else {
    body = (
      <PhaseRouter
        joinUrl={session.joinUrl}
        onStartGame={() => send({ type: 'start_game', payload: {} })}
        onSubmitAnswer={(answer) => send({ type: 'submit_answer', payload: { answer } })}
        onReadyForVote={() => send({ type: 'ready_for_vote', payload: {} })}
        onCastVote={(suspectId) => send({ type: 'cast_vote', payload: { suspectId } })}
        onLockVote={() => send({ type: 'lock_vote', payload: {} })}
        onSkipReveal={() => undefined}
        onRematch={() => send({ type: 'request_rematch', payload: {} })}
        onLeave={handleLeave}
      />
    );
  }

  return (
    <LocaleProvider locale={currentLocale}>
      <ErrorBoundary>
        <div data-testid="app-root">
          <DisconnectBanner />
          <RotateOverlay />
          {body}
        </div>
      </ErrorBoundary>
    </LocaleProvider>
  );
}
