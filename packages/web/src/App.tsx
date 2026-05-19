import { useEffect, useState } from 'react';
import './styles/global.css';
import { useGameStore } from './state/store';
import { Landing } from './screens/Landing';
import { CreateGameScreen } from './screens/CreateGame';
import { JoinGameScreen } from './screens/JoinGame';
import { SessionEndedScreen } from './screens/SessionEnded';
import { PhaseRouter } from './PhaseRouter';
import { RotateOverlay } from './components/RotateOverlay';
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
  const phase = useGameStore((s) => s.lastServerState?.phase ?? null);

  const initialCode = readInitialCode();
  const [preScreen, setPreScreen] = useState<PreScreen>(initialCode ? 'join' : 'landing');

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

  if (!session) {
    return (
      <div data-testid="app-root">
        <RotateOverlay />
        {preScreen === 'landing' && (
          <Landing onStart={() => setPreScreen('create')} onJoin={() => setPreScreen('join')} />
        )}
        {preScreen === 'create' && (
          <CreateGameScreen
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
      </div>
    );
  }

  if (sessionEnded || kicked) {
    return (
      <div data-testid="app-root">
        <RotateOverlay />
        <SessionEndedScreen onLeave={handleLeave} />
      </div>
    );
  }

  if (phase === 'cancelled') {
    return (
      <div data-testid="app-root">
        <RotateOverlay />
        <PhaseRouter onLeave={handleLeave} />
      </div>
    );
  }

  return (
    <div data-testid="app-root">
      <RotateOverlay />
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
    </div>
  );
}
