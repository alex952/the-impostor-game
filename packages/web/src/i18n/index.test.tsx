import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Locale } from '@impostor/shared';
import {
  LOCALE_STORAGE_KEY,
  LocaleProvider,
  persistLocale,
  pickInitialLocale,
  useT
} from './index';

function TPair({ k }: { k: string }): JSX.Element {
  const t = useT();
  return <span data-testid="value">{t(k)}</span>;
}

function TWithVars(): JSX.Element {
  const t = useT();
  return <span data-testid="value">{t('answer.round', { round: 3, total: 10 })}</span>;
}

describe('i18n', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('returns the English string by default', () => {
    render(
      <LocaleProvider locale="en-GB">
        <TPair k="landing.start" />
      </LocaleProvider>
    );
    expect(screen.getByTestId('value')).toHaveTextContent('Start a game');
  });

  it('returns the Spanish string when the locale is es-ES', () => {
    render(
      <LocaleProvider locale="es-ES">
        <TPair k="landing.start" />
      </LocaleProvider>
    );
    expect(screen.getByTestId('value')).toHaveTextContent('Crear partida');
  });

  it('substitutes named placeholders', () => {
    render(
      <LocaleProvider locale="en-GB">
        <TWithVars />
      </LocaleProvider>
    );
    expect(screen.getByTestId('value')).toHaveTextContent('Round 3 of 10');
  });

  it('substitutes the same placeholder in Spanish', () => {
    render(
      <LocaleProvider locale="es-ES">
        <TWithVars />
      </LocaleProvider>
    );
    expect(screen.getByTestId('value')).toHaveTextContent('Ronda 3 de 10');
  });

  it('falls back to the key itself when missing in both locales', () => {
    render(
      <LocaleProvider locale="en-GB">
        <TPair k="not.a.real.key" />
      </LocaleProvider>
    );
    expect(screen.getByTestId('value')).toHaveTextContent('not.a.real.key');
  });

  it('re-renders subscribed children when the provider locale changes', async () => {
    function Harness(): JSX.Element {
      const [locale, setLocale] = useState<Locale>('en-GB');
      return (
        <LocaleProvider locale={locale}>
          <TPair k="landing.start" />
          <button type="button" onClick={() => setLocale('es-ES')}>
            switch
          </button>
        </LocaleProvider>
      );
    }
    render(<Harness />);
    expect(screen.getByTestId('value')).toHaveTextContent('Start a game');
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.getByTestId('value')).toHaveTextContent('Crear partida');
  });

  describe('pickInitialLocale', () => {
    it('returns the stored locale when valid', () => {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, 'es-ES');
      expect(pickInitialLocale()).toBe('es-ES');
    });

    it('ignores an invalid stored value', () => {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, 'fr-FR');
      vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] });
      expect(pickInitialLocale()).toBe('en-GB');
    });

    it('derives es-ES from a Spanish browser language', () => {
      vi.stubGlobal('navigator', { language: 'es-MX', languages: ['es-MX', 'en'] });
      expect(pickInitialLocale()).toBe('es-ES');
    });

    it('derives es-ES from the bare "es" tag', () => {
      vi.stubGlobal('navigator', { language: 'es', languages: ['es'] });
      expect(pickInitialLocale()).toBe('es-ES');
    });

    it('derives en-GB from any English variant', () => {
      vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] });
      expect(pickInitialLocale()).toBe('en-GB');
    });

    it('falls back to en-GB for unrelated languages', () => {
      vi.stubGlobal('navigator', { language: 'fr-FR', languages: ['fr-FR'] });
      expect(pickInitialLocale()).toBe('en-GB');
    });
  });

  describe('persistLocale', () => {
    it('writes the locale to localStorage', () => {
      persistLocale('es-ES');
      expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('es-ES');
    });

    it('does not throw when storage is unavailable', () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      expect(() => persistLocale('en-GB')).not.toThrow();
      setItem.mockRestore();
    });
  });
});
