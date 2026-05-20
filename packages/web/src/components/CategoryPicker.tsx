import { useMemo, type CSSProperties } from 'react';
import { ADULT_CATEGORIES, FAMILY_FRIENDLY_CATEGORIES } from '@impostor/shared';
import type { QuestionCategory } from '@impostor/shared';
import { useT, type Translate } from '../i18n';

export interface CategoryPickerProps {
  value: QuestionCategory[];
  onChange: (next: QuestionCategory[]) => void;
}

const wrapperStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-3)',
  textAlign: 'left'
};

const sectionStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)'
};

const sectionHeaderStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: 'var(--space-2)'
};

const sectionTitleStyle: CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  margin: 0
};

const headingStyle: CSSProperties = {
  fontSize: 'var(--font-size-sm)',
  color: 'var(--colour-text)',
  fontWeight: 600,
  margin: 0
};

const optionGroupStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  flexWrap: 'wrap',
  gap: 'var(--space-2)'
};

const optionBaseStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--space-2)',
  minHeight: 'var(--tap-target-min)',
  padding: '0 var(--space-3)',
  borderRadius: 'var(--radius-md)',
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--colour-text-muted)',
  background: 'var(--colour-surface)',
  color: 'var(--colour-text)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 600,
  cursor: 'pointer'
};

const optionActiveStyle: CSSProperties = {
  background: 'var(--colour-accent)',
  color: 'var(--colour-background)',
  borderColor: 'var(--colour-accent)'
};

const adultBadgeStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 var(--space-2)',
  borderRadius: 'var(--radius-sm)',
  background: 'var(--colour-danger)',
  color: 'var(--colour-text)',
  fontSize: 'var(--font-size-xs)',
  fontWeight: 700,
  letterSpacing: '0.05em'
};

const errorStyle: CSSProperties = {
  color: 'var(--colour-danger)',
  fontSize: 'var(--font-size-xs)',
  margin: 0
};

interface CategorySectionProps {
  testId: string;
  heading: string;
  categories: readonly QuestionCategory[];
  selected: Set<QuestionCategory>;
  isAdult: boolean;
  onToggle: (id: QuestionCategory) => void;
  t: Translate;
}

function CategorySection({
  testId,
  heading,
  categories,
  selected,
  isAdult,
  onToggle,
  t
}: CategorySectionProps): JSX.Element {
  return (
    <div data-testid={testId} style={sectionStyle}>
      <div style={sectionHeaderStyle}>
        <h3 style={isAdult ? headingStyle : sectionTitleStyle}>{heading}</h3>
        {isAdult ? (
          <span data-testid="category-adult-badge" aria-hidden="true" style={adultBadgeStyle}>
            {t('categories.badge.adult')}
          </span>
        ) : null}
      </div>
      <div role="group" aria-label={heading} style={optionGroupStyle}>
        {categories.map((id) => {
          const active = selected.has(id);
          const style: CSSProperties = {
            ...optionBaseStyle,
            ...(active ? optionActiveStyle : {})
          };
          return (
            <button
              key={id}
              type="button"
              role="checkbox"
              aria-checked={active}
              data-testid={`category-option-${id}`}
              data-selected={active ? 'true' : 'false'}
              onClick={() => onToggle(id)}
              style={style}
            >
              <span>{t(`category.name.${id}`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CategoryPicker({ value, onChange }: CategoryPickerProps): JSX.Element {
  const t = useT();
  const selected = useMemo(() => new Set<QuestionCategory>(value), [value]);
  const showEmptyError = value.length === 0;

  const handleToggle = (id: QuestionCategory): void => {
    if (selected.has(id)) {
      if (selected.size <= 1) return;
      onChange(value.filter((c) => c !== id));
      return;
    }
    onChange([...value, id]);
  };

  return (
    <div data-testid="category-picker" style={wrapperStyle}>
      <h2 style={headingStyle}>{t('categories.heading')}</h2>
      <CategorySection
        testId="category-section-family"
        heading={t('categories.section.family')}
        categories={FAMILY_FRIENDLY_CATEGORIES}
        selected={selected}
        isAdult={false}
        onToggle={handleToggle}
        t={t}
      />
      <CategorySection
        testId="category-section-adult"
        heading={t('categories.section.adult')}
        categories={ADULT_CATEGORIES}
        selected={selected}
        isAdult={true}
        onToggle={handleToggle}
        t={t}
      />
      {showEmptyError ? (
        <p data-testid="category-picker-error" role="alert" style={errorStyle}>
          {t('categories.error.empty')}
        </p>
      ) : null}
    </div>
  );
}
