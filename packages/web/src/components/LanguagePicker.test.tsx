import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocaleProvider } from '../i18n';
import { LanguagePicker } from './LanguagePicker';

describe('LanguagePicker', () => {
  it('renders both supported locales as options', () => {
    render(
      <LocaleProvider locale="en-GB">
        <LanguagePicker value="en-GB" onChange={() => undefined} />
      </LocaleProvider>
    );
    expect(screen.getByTestId('language-option-en-GB')).toHaveTextContent('English (UK)');
    expect(screen.getByTestId('language-option-es-ES')).toHaveTextContent('Español (España)');
  });

  it('marks the active locale as selected', () => {
    render(
      <LocaleProvider locale="es-ES">
        <LanguagePicker value="es-ES" onChange={() => undefined} />
      </LocaleProvider>
    );
    expect(screen.getByTestId('language-option-es-ES')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('language-option-en-GB')).toHaveAttribute('data-selected', 'false');
  });

  it('invokes onChange when a different locale is selected', async () => {
    const onChange = vi.fn();
    render(
      <LocaleProvider locale="en-GB">
        <LanguagePicker value="en-GB" onChange={onChange} />
      </LocaleProvider>
    );
    await userEvent.click(screen.getByTestId('language-option-es-ES'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('es-ES');
  });

  it('does not invoke onChange when the active locale is clicked again', async () => {
    const onChange = vi.fn();
    render(
      <LocaleProvider locale="en-GB">
        <LanguagePicker value="en-GB" onChange={onChange} />
      </LocaleProvider>
    );
    await userEvent.click(screen.getByTestId('language-option-en-GB'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders Spanish label text when the active locale is es-ES', () => {
    render(
      <LocaleProvider locale="es-ES">
        <LanguagePicker value="es-ES" onChange={() => undefined} />
      </LocaleProvider>
    );
    expect(screen.getByText('Idioma')).toBeInTheDocument();
  });
});
