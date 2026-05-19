import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { CreateSessionResponse } from '@impostor/shared';
import { Button } from '../components/Button';
import { Heading } from '../components/Heading';
import { TextInput } from '../components/TextInput';
import { createSession, SessionClientError } from '../lib/sessionClient';

const DISPLAY_NAME_KEY = 'impostor.displayName';
const MAX_NAME_LENGTH = 16;

export interface CreateGameProps {
  onCreated: (response: CreateSessionResponse, name: string) => void;
}

function readStoredName(): string {
  try {
    const stored = localStorage.getItem(DISPLAY_NAME_KEY);
    return stored ?? '';
  } catch {
    return '';
  }
}

function persistName(name: string): void {
  try {
    localStorage.setItem(DISPLAY_NAME_KEY, name);
  } catch {
    // Local storage is best-effort; ignore quota or access failures.
  }
}

function messageForError(err: unknown): string {
  if (err instanceof SessionClientError) {
    if (err.status === 429) {
      return 'The server is busy. Please wait a moment and try again.';
    }
    if (err.code === 'network_error') {
      return 'Could not reach the server. Check your connection and try again.';
    }
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-3)',
  maxWidth: '24rem'
};

const errorStyle: React.CSSProperties = {
  color: 'var(--colour-danger)',
  fontSize: 'var(--font-size-sm)'
};

export function CreateGameScreen({ onCreated }: CreateGameProps): JSX.Element {
  const [name, setName] = useState<string>(readStoredName);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setName(event.target.value);
    if (error !== null) setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') {
      setError('Please enter a name.');
      return;
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
      setError(`Name must be ${String(MAX_NAME_LENGTH)} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await createSession(trimmed);
      persistName(trimmed);
      onCreated(response, trimmed);
    } catch (caught) {
      setError(messageForError(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section data-testid="screen-create-game">
      <Heading level={1}>Create a game</Heading>
      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        style={formStyle}
        noValidate
      >
        <TextInput
          label="Your name"
          value={name}
          onChange={handleNameChange}
          maxLength={MAX_NAME_LENGTH}
          autoFocus
          autoComplete="off"
          disabled={submitting}
        />
        {error !== null ? (
          <div role="alert" style={errorStyle}>
            {error}
          </div>
        ) : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Creating...' : 'Create'}
        </Button>
      </form>
    </section>
  );
}
