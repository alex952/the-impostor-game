import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

const baseStyle: React.CSSProperties = {
  minWidth: 'var(--tap-target-min)',
  minHeight: 'var(--tap-target-min)',
  padding: '0 var(--space-3)',
  borderRadius: 'var(--radius-md)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 600,
  border: '1px solid transparent',
  cursor: 'pointer'
};

const variantStyle: Record<ButtonVariant, React.CSSProperties> = {
  primary: { background: 'var(--colour-accent)', color: 'var(--colour-background)' },
  secondary: {
    background: 'var(--colour-surface)',
    color: 'var(--colour-text)',
    borderColor: 'var(--colour-text-muted)'
  },
  danger: { background: 'var(--colour-danger)', color: 'var(--colour-text)' }
};

export function Button({
  variant = 'primary',
  children,
  style,
  disabled,
  ...rest
}: ButtonProps): JSX.Element {
  const merged: React.CSSProperties = {
    ...baseStyle,
    ...variantStyle[variant],
    opacity: disabled === true ? 0.5 : 1,
    cursor: disabled === true ? 'not-allowed' : 'pointer',
    ...style
  };

  return (
    <button type="button" disabled={disabled} style={merged} {...rest}>
      {children}
    </button>
  );
}
