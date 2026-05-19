import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { TextInput } from './TextInput';

function Wrapper(): JSX.Element {
  const [value, setValue] = useState('');
  return <TextInput label="Your name" value={value} onChange={(e) => setValue(e.target.value)} />;
}

describe('TextInput', () => {
  it('renders a labelled input', () => {
    render(<TextInput label="Display name" />);
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
  });

  it('reports its typed value', async () => {
    render(<Wrapper />);
    const input = screen.getByLabelText<HTMLInputElement>('Your name');
    await userEvent.type(input, 'Mia');
    expect(input.value).toBe('Mia');
  });
});
