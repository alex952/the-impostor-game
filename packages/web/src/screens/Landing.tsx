import type { Locale } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { LanguagePicker } from '../components/LanguagePicker';
import { useT } from '../i18n';

const DISPLAY_NAME_KEY = 'impostor.displayName';

interface LandingProps {
  onStart: () => void;
  onJoin: () => void;
  locale: Locale;
  onLocaleChange: (next: Locale) => void;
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
  padding: 'var(--space-4)',
  alignItems: 'center',
  textAlign: 'center'
};

const taglineStyle: React.CSSProperties = {
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--font-size-md)',
  color: 'var(--colour-text-muted)',
  margin: 0
};

const actionRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  gap: 'var(--space-4)',
  width: '100%',
  justifyContent: 'center',
  flexWrap: 'wrap'
};

const actionButtonStyle: React.CSSProperties = {
  flex: '1 1 0',
  minWidth: '220px',
  minHeight: '96px',
  fontSize: 'var(--font-size-md)',
  padding: 'var(--space-3) var(--space-4)'
};

function readStoredDisplayName(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(DISPLAY_NAME_KEY);
  } catch {
    return null;
  }
}

export function Landing({ onStart, onJoin, locale, onLocaleChange }: LandingProps): JSX.Element {
  const t = useT();
  const storedDisplayName = readStoredDisplayName();

  return (
    <div data-testid="screen-landing" style={rootStyle}>
      <Card style={cardStyle} data-stored-display-name={storedDisplayName ?? ''}>
        <Heading level={1}>{t('landing.title')}</Heading>
        <p style={taglineStyle}>{t('landing.tagline')}</p>
        <div style={actionRowStyle}>
          <Button
            variant="primary"
            onClick={onStart}
            style={actionButtonStyle}
            data-testid="landing-start"
          >
            {t('landing.start')}
          </Button>
          <Button
            variant="secondary"
            onClick={onJoin}
            style={actionButtonStyle}
            data-testid="landing-join"
          >
            {t('landing.join')}
          </Button>
        </div>
        <LanguagePicker value={locale} onChange={onLocaleChange} />
      </Card>
    </div>
  );
}
