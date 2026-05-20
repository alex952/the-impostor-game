import type { CSSProperties } from 'react';
import { SUPPORTED_LOCALES } from '@impostor/shared';
import type { Locale } from '@impostor/shared';
import { useT } from '../i18n';

interface LanguagePickerProps {
  value: Locale;
  onChange: (next: Locale) => void;
}

const wrapperStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
  alignItems: 'center'
};

const labelStyle: CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em'
};

const groupStyle: CSSProperties = {
  display: 'inline-flex',
  flexDirection: 'row',
  gap: 'var(--space-2)',
  flexWrap: 'wrap',
  justifyContent: 'center'
};

const buttonBaseStyle: CSSProperties = {
  minHeight: 'var(--tap-target-min)',
  padding: '0 var(--space-3)',
  borderRadius: 'var(--radius-md)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 600,
  border: '1px solid var(--colour-text-muted)',
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  cursor: 'pointer'
};

const activeStyle: CSSProperties = {
  background: 'var(--colour-accent)',
  color: 'var(--colour-background)',
  borderColor: 'var(--colour-accent)'
};

export function LanguagePicker({ value, onChange }: LanguagePickerProps): JSX.Element {
  const t = useT();
  return (
    <div data-testid="language-picker" style={wrapperStyle}>
      <span style={labelStyle}>{t('landing.language_label')}</span>
      <div role="group" aria-label={t('landing.language_label')} style={groupStyle}>
        {SUPPORTED_LOCALES.map((locale) => {
          const selected = locale === value;
          const style: CSSProperties = {
            ...buttonBaseStyle,
            ...(selected ? activeStyle : {})
          };
          return (
            <button
              key={locale}
              type="button"
              data-testid={`language-option-${locale}`}
              data-selected={selected ? 'true' : 'false'}
              aria-pressed={selected}
              onClick={() => {
                if (!selected) onChange(locale);
              }}
              style={style}
            >
              {t(`landing.language.${locale}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type { LanguagePickerProps };
