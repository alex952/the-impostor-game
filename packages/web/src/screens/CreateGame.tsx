import { useState, type ChangeEvent, type FormEvent } from 'react';
import { DEFAULT_ENABLED_CATEGORIES } from '@impostor/shared';
import type { CreateSessionResponse, Locale, QuestionCategory } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { CategoryPicker } from '../components/CategoryPicker';
import { Heading } from '../components/Heading';
import { TextInput } from '../components/TextInput';
import { useT, type Translate } from '../i18n';
import { createSession, SessionClientError } from '../lib/sessionClient';

const DISPLAY_NAME_KEY = 'impostor.displayName';
const MAX_NAME_LENGTH = 16;

export interface CreateGameProps {
  onCreated: (response: CreateSessionResponse, name: string) => void;
  locale: Locale;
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

function messageForError(err: unknown, t: Translate): string {
  if (err instanceof SessionClientError) {
    if (err.status === 429) return t('create.error.rate_limited');
    if (err.code === 'network_error') return t('create.error.network');
    return err.message;
  }
  return t('create.error.generic');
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

export function CreateGameScreen({ onCreated, locale }: CreateGameProps): JSX.Element {
  const t = useT();
  const [name, setName] = useState<string>(readStoredName);
  const [categories, setCategories] = useState<QuestionCategory[]>(() => [
    ...DEFAULT_ENABLED_CATEGORIES
  ]);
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
      setError(t('create.error.empty_name'));
      return;
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
      setError(t('create.error.name_too_long', { max: MAX_NAME_LENGTH }));
      return;
    }
    if (categories.length === 0) {
      setError(t('categories.error.empty'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await createSession(trimmed, locale, categories);
      persistName(trimmed);
      onCreated(response, trimmed);
    } catch (caught) {
      setError(messageForError(caught, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="screen-create-game" style={rootStyle}>
      <Card style={cardStyle}>
        <Heading level={1}>{t('create.title')}</Heading>
        <form
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          style={formStyle}
          noValidate
        >
          <TextInput
            label={t('create.name_label')}
            value={name}
            onChange={handleNameChange}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            autoComplete="off"
            disabled={submitting}
          />
          <CategoryPicker value={categories} onChange={setCategories} />
          {error !== null ? (
            <div role="alert" style={errorStyle}>
              {error}
            </div>
          ) : null}
          <Button type="submit" disabled={submitting}>
            {submitting ? t('create.submitting') : t('create.submit')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
