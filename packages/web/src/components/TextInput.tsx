import { useId, type InputHTMLAttributes } from 'react';

interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
}

const wrapperStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-1)'
};

const labelStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text-muted)'
};

const inputStyle: React.CSSProperties = {
  minHeight: 'var(--tap-target-min)',
  padding: '0 var(--space-3)',
  borderRadius: 'var(--radius-md)',
  border: '1px solid var(--colour-text-muted)',
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--font-size-sm)'
};

export function TextInput({ label, id, style, ...rest }: TextInputProps): JSX.Element {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <div style={wrapperStyle}>
      <label htmlFor={inputId} style={labelStyle}>
        {label}
      </label>
      <input id={inputId} type="text" style={{ ...inputStyle, ...style }} {...rest} />
    </div>
  );
}
