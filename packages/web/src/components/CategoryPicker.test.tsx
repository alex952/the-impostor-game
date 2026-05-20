import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ADULT_CATEGORIES,
  DEFAULT_ENABLED_CATEGORIES,
  FAMILY_FRIENDLY_CATEGORIES
} from '@impostor/shared';
import type { QuestionCategory } from '@impostor/shared';
import { LocaleProvider } from '../i18n';
import { CategoryPicker } from './CategoryPicker';

interface HarnessProps {
  initial?: QuestionCategory[];
  onChangeSpy?: (next: QuestionCategory[]) => void;
}

function Harness({ initial, onChangeSpy }: HarnessProps): JSX.Element {
  const [value, setValue] = useState<QuestionCategory[]>(
    initial ?? [...DEFAULT_ENABLED_CATEGORIES]
  );
  return (
    <LocaleProvider locale="en-GB">
      <CategoryPicker
        value={value}
        onChange={(next) => {
          onChangeSpy?.(next);
          setValue(next);
        }}
      />
    </LocaleProvider>
  );
}

describe('CategoryPicker', () => {
  it('renders both sections with all categories', () => {
    render(<Harness />);
    expect(screen.getByTestId('category-section-family')).toBeInTheDocument();
    expect(screen.getByTestId('category-section-adult')).toBeInTheDocument();
    for (const id of FAMILY_FRIENDLY_CATEGORIES) {
      expect(screen.getByTestId(`category-option-${id}`)).toBeInTheDocument();
    }
    for (const id of ADULT_CATEGORIES) {
      expect(screen.getByTestId(`category-option-${id}`)).toBeInTheDocument();
    }
  });

  it('flags the adult section with an 18+ badge', () => {
    render(<Harness />);
    expect(screen.getByTestId('category-adult-badge')).toHaveTextContent('18+');
  });

  it('reflects the value prop in aria-checked / data-selected', () => {
    render(<Harness initial={['food']} />);
    expect(screen.getByTestId('category-option-food')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('category-option-food')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('category-option-travel')).toHaveAttribute('data-selected', 'false');
    expect(screen.getByTestId('category-option-travel')).toHaveAttribute('aria-checked', 'false');
  });

  it('adds a category on click when not selected', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['food']} onChangeSpy={onChange} />);
    await userEvent.click(screen.getByTestId('category-option-adult'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(['food', 'adult']);
  });

  it('removes a category on click when already selected', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['food', 'travel']} onChangeSpy={onChange} />);
    await userEvent.click(screen.getByTestId('category-option-food'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(['travel']);
  });

  it('blocks deselecting the last selected category', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['food']} onChangeSpy={onChange} />);
    await userEvent.click(screen.getByTestId('category-option-food'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('category-option-food')).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the empty error message when value is empty', () => {
    render(
      <LocaleProvider locale="en-GB">
        <CategoryPicker value={[]} onChange={() => undefined} />
      </LocaleProvider>
    );
    expect(screen.getByTestId('category-picker-error')).toHaveTextContent(/at least one category/i);
  });

  it('does not render the empty error message when value is non-empty', () => {
    render(<Harness initial={['food']} />);
    expect(screen.queryByTestId('category-picker-error')).not.toBeInTheDocument();
  });

  it('toggles via keyboard space activation', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['food']} onChangeSpy={onChange} />);
    const button = screen.getByTestId('category-option-adult');
    button.focus();
    await userEvent.keyboard(' ');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(['food', 'adult']);
  });
});
