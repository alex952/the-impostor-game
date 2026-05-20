import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DISPLAY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MIN_LENGTH,
  SHORT_CODE_CHARSET,
  SHORT_CODE_LENGTH,
  type JoinSessionResponse
} from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { TextInput } from '../components/TextInput';
import { joinSession, SessionClientError } from '../lib/sessionClient';

const DISPLAY_NAME_STORAGE_KEY = 'impostor.displayName';

const codeCharsetSet = new Set(SHORT_CODE_CHARSET.split(''));

const codePattern = new RegExp(`^[${SHORT_CODE_CHARSET}]{${String(SHORT_CODE_LENGTH)}}$`, 'u');

const errorMessageByCode: Record<string, string> = {
  session_not_found: 'We could not find that game',
  session_not_joinable: 'That game has already started',
  name_taken: 'Someone in this game is already called that',
  session_full: 'That game is full',
  rate_limited: 'Please wait a moment and try again'
};

function messageForError(error: SessionClientError): string {
  return errorMessageByCode[error.code] ?? 'Something went wrong, please try again';
}

function normaliseCode(value: string): string {
  return value.trim().toUpperCase();
}

function isValidCode(value: string): boolean {
  return codePattern.test(value);
}

function isValidName(value: string): boolean {
  const length = value.trim().length;
  return length >= DISPLAY_NAME_MIN_LENGTH && length <= DISPLAY_NAME_MAX_LENGTH;
}

function readCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('code');
  if (raw === null) return null;
  const candidate = normaliseCode(raw);
  return isValidCode(candidate) ? candidate : null;
}

function readStoredName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(DISPLAY_NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function persistName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISPLAY_NAME_STORAGE_KEY, name);
  } catch {
    // Storage may be unavailable (private mode, quota). Failure here is not fatal.
  }
}

interface JoinGameProps {
  onJoined: (response: JoinSessionResponse, code: string, name: string) => void;
  initialCode?: string;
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
  maxWidth: '28rem',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)',
  alignItems: 'stretch',
  textAlign: 'center'
};

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-3)'
};

const errorStyle: React.CSSProperties = {
  color: 'var(--colour-danger)',
  fontSize: 'var(--font-size-sm)',
  textAlign: 'center'
};

export function JoinGameScreen({ onJoined, initialCode }: JoinGameProps): JSX.Element {
  const prefilledCode = useMemo<string | null>(() => {
    if (typeof initialCode === 'string' && initialCode.length > 0) {
      const candidate = normaliseCode(initialCode);
      return isValidCode(candidate) ? candidate : null;
    }
    return readCodeFromUrl();
  }, [initialCode]);

  const [code, setCode] = useState<string>(prefilledCode ?? '');
  const [name, setName] = useState<string>(readStoredName);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const codeIsPrefilled = prefilledCode !== null;

  useEffect(() => {
    setErrorMessage(null);
  }, [code, name]);

  function handleCodeChange(value: string): void {
    const next = value
      .toUpperCase()
      .split('')
      .filter((char) => codeCharsetSet.has(char))
      .slice(0, SHORT_CODE_LENGTH)
      .join('');
    setCode(next);
  }

  function handleNameChange(value: string): void {
    setName(value.slice(0, DISPLAY_NAME_MAX_LENGTH));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const normalisedCode = normaliseCode(code);

    if (!isValidCode(normalisedCode)) {
      setErrorMessage('Enter a 6-character game code');
      return;
    }
    if (!isValidName(trimmedName)) {
      setErrorMessage('Enter a name between 1 and 16 characters');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await joinSession(normalisedCode, trimmedName);
      persistName(trimmedName);
      onJoined(response, normalisedCode, trimmedName);
    } catch (cause) {
      if (cause instanceof SessionClientError) {
        setErrorMessage(messageForError(cause));
      } else {
        setErrorMessage('Something went wrong, please try again');
      }
      setSubmitting(false);
    }
  }

  const trimmedName = name.trim();
  const canSubmit = !submitting && isValidCode(normaliseCode(code)) && isValidName(trimmedName);

  return (
    <div data-testid="screen-join-game" style={rootStyle}>
      <Card style={cardStyle}>
        <Heading level={1}>Join a game</Heading>
        <form
          style={formStyle}
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          noValidate
        >
          <TextInput
            label="Game code"
            value={code}
            onChange={(event) => {
              handleCodeChange(event.target.value);
            }}
            disabled={codeIsPrefilled}
            readOnly={codeIsPrefilled}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            maxLength={SHORT_CODE_LENGTH}
            placeholder="ABC123"
            aria-invalid={code.length > 0 && !isValidCode(normaliseCode(code))}
          />
          <TextInput
            label="Your name"
            value={name}
            onChange={(event) => {
              handleNameChange(event.target.value);
            }}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            placeholder="Name"
            aria-invalid={name.length > 0 && !isValidName(trimmedName)}
          />
          {errorMessage !== null ? (
            <p role="alert" style={errorStyle}>
              {errorMessage}
            </p>
          ) : null}
          <Button type="submit" disabled={!canSubmit}>
            {submitting ? 'Joining...' : 'Join'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
