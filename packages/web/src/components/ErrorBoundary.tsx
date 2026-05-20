import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';
import { Card } from './Card';
import { Heading } from './Heading';
import { useT } from '../i18n';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

const wrapperStyle: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--space-3)',
  background: 'var(--colour-background)',
  color: 'var(--colour-text)'
};

const cardStyle: React.CSSProperties = {
  maxWidth: '480px',
  width: '100%',
  textAlign: 'center'
};

const messageStyle: React.CSSProperties = {
  color: 'var(--colour-text-muted)',
  fontSize: 'var(--font-size-sm)',
  margin: 0
};

const actionsStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'center',
  marginTop: 'var(--space-2)'
};

function handleReload(): void {
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

function ErrorFallback(): JSX.Element {
  const t = useT();
  return (
    <div data-testid="error-boundary-fallback" role="alert" style={wrapperStyle}>
      <Card style={cardStyle}>
        <Heading level={1}>{t('common.something_broke')}</Heading>
        <p style={messageStyle}>{t('common.something_broke_body')}</p>
        <div style={actionsStyle}>
          <Button onClick={handleReload}>{t('common.reload')}</Button>
        </div>
      </Card>
    </div>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_error: unknown): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error({
      scope: 'ErrorBoundary',
      message: error.message,
      stack: error.stack,
      componentStack: info.componentStack
    });
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return <ErrorFallback />;
    }

    return this.props.children;
  }
}
