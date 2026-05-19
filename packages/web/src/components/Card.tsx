import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

const cardStyle: React.CSSProperties = {
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  borderRadius: 'var(--radius-md)',
  padding: 'var(--space-3)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)'
};

export function Card({ children, style, ...rest }: CardProps): JSX.Element {
  return (
    <div data-testid="card" style={{ ...cardStyle, ...style }} {...rest}>
      {children}
    </div>
  );
}
