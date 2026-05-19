import { useEffect, useState } from 'react';

interface CountdownProps {
  endsAt: number;
  now?: () => number;
}

function remainingSeconds(endsAt: number, now: number): number {
  const diff = endsAt - now;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 1000);
}

export function Countdown({ endsAt, now = Date.now }: CountdownProps): JSX.Element {
  const [seconds, setSeconds] = useState<number>(() => remainingSeconds(endsAt, now()));

  useEffect(() => {
    setSeconds(remainingSeconds(endsAt, now()));
    const id = setInterval(() => {
      setSeconds(remainingSeconds(endsAt, now()));
    }, 250);
    return () => clearInterval(id);
  }, [endsAt, now]);

  return (
    <span data-testid="countdown" style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700 }}>
      {seconds}
    </span>
  );
}
