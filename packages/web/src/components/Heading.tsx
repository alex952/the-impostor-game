import type { ReactNode } from 'react';

export type HeadingLevel = 1 | 2 | 3;

interface HeadingProps {
  level?: HeadingLevel;
  children: ReactNode;
}

const sizeFor: Record<HeadingLevel, string> = {
  1: 'var(--font-size-xl)',
  2: 'var(--font-size-lg)',
  3: 'var(--font-size-md)'
};

export function Heading({ level = 1, children }: HeadingProps): JSX.Element {
  const Tag = `h${String(level)}` as 'h1' | 'h2' | 'h3';
  return (
    <Tag style={{ fontSize: sizeFor[level], fontWeight: 700, lineHeight: 1.1 }}>{children}</Tag>
  );
}
