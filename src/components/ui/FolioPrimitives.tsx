import { memo, type ReactNode } from 'react';

/* ============================================================================
 * Session Zero — Physical Tabletop Folio SVG & Structural Primitives (v1.4.0)
 * Zero third-party dependencies; strictly uses currentColor + --folio-* tokens.
 * ============================================================================ */

export type FolioProficiencyLevel = 'none' | 'half' | 'proficient' | 'expertise';
export type FolioDieKind = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20';

/** Clean architectural shield outline wrapping an Armor Class value */
export const FolioShieldFrame = memo(function FolioShieldFrame({
  value,
  label = 'Armor Class',
  ariaLabel,
  sublabel,
  title,
  badge,
  className = '',
}: {
  value: ReactNode;
  label?: string;
  ariaLabel?: string;
  sublabel?: ReactNode;
  title?: string;
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <div
      title={title}
      aria-label={ariaLabel ?? label}
      className={`relative flex w-full flex-col items-center justify-center ${className}`}
    >
      <span className="font-folio-mono mb-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink-muted)]">
        {label}
      </span>
      <div className="relative flex h-[64px] w-[58px] shrink-0 items-center justify-center">
        <svg
          viewBox="0 0 68 78"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full text-[var(--folio-rule-strong)]"
        >
          <path
            d="M34 3L63 11.5V35.5C63 54.5 50.8 67.8 34 75C17.2 67.8 5 54.5 5 35.5V11.5L34 3Z"
            fill="var(--folio-paper-inset)"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="miter"
          />
          <path
            d="M34 7.5L58.5 14.8V35.2C58.5 51.6 48.2 63.3 34 70C19.8 63.3 9.5 51.6 9.5 35.2V14.8L34 7.5Z"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="0.9"
            strokeLinejoin="miter"
          />
        </svg>
        <span className="font-folio-mono relative z-10 -mt-1 text-2xl font-semibold leading-none tracking-tight text-[var(--folio-ink)]">
          {value}
        </span>
        {badge && <div className="absolute -right-1 -top-1 z-20">{badge}</div>}
      </div>
      {sublabel && (
        <div className="mt-1.5 w-full whitespace-normal break-words text-center text-[11px] leading-snug text-[var(--folio-ink-muted)]">
          {sublabel}
        </div>
      )}
    </div>
  );
});

/** Physical character-sheet ability lockup: oversized modifier above inset bottom score notch */
export const FolioAbilityFrame = memo(function FolioAbilityFrame({
  label,
  modifier,
  score,
  badge,
  footer,
  title,
  className = '',
}: {
  label: string;
  modifier: string;
  score: number | string;
  badge?: ReactNode;
  footer?: ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <div
      title={title}
      className={`print-avoid-break relative flex flex-col items-center border border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] px-2 pt-2 pb-2.5 rounded-[2px] ${className}`}
    >
      <div className="flex w-full items-center justify-center gap-1">
        <span className="font-folio-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--folio-ink-muted)]">
          {label}
        </span>
        {badge}
      </div>

      <div className="font-folio-mono my-1.5 text-[22px] font-semibold leading-none tracking-tight text-[var(--folio-ink)]">
        {modifier}
      </div>

      <div className="folio-pencil-box font-folio-mono flex min-w-[38px] items-center justify-center px-2 py-0.5 text-[11px] font-medium leading-none text-[var(--folio-ink)]">
        {score}
      </div>

      {footer && (
        <div className="mt-2 w-full border-t border-[var(--folio-rule)] pt-1.5">{footer}</div>
      )}
    </div>
  );
});

/** Sharp diamond proficiency pip supporting none, half, proficient, and nested-diamond expertise */
export const FolioProficiencyPip = memo(function FolioProficiencyPip({
  level,
  size = 12,
  title,
  className = '',
}: {
  level: FolioProficiencyLevel;
  size?: number;
  title?: string;
  className?: string;
}) {
  const isFilled = level === 'proficient' || level === 'expertise' || level === 'half';
  return (
    <span
      title={title}
      aria-hidden={!title}
      className={`inline-flex shrink-0 items-center justify-center ${
        isFilled ? 'print-pip-filled print-pip-svg' : 'print-pip-empty'
      } ${className}`}
      style={{ width: size, height: size, backgroundColor: 'transparent', border: 'none' }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 14 14"
        fill="none"
        className="block overflow-visible"
      >
        {level === 'none' && (
          <polygon
            points="7,1.5 12.5,7 7,12.5 1.5,7"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />
        )}
        {level === 'half' && (
          <>
            <polygon
              points="7,1.5 12.5,7 7,12.5 1.5,7"
              stroke="currentColor"
              strokeWidth="1.25"
            />
            <polygon points="7,1.5 7,12.5 1.5,7" fill="currentColor" />
          </>
        )}
        {level === 'proficient' && (
          <polygon
            points="7,1.5 12.5,7 7,12.5 1.5,7"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1.25"
          />
        )}
        {level === 'expertise' && (
          <>
            <polygon
              points="7,1 13,7 7,13 1,7"
              stroke="currentColor"
              strokeWidth="1.25"
            />
            <polygon points="7,3.5 10.5,7 7,10.5 3.5,7" fill="currentColor" />
          </>
        )}
      </svg>
    </span>
  );
});

/** Clickable archival pencil-box slot for spell slots, death saves, and expendable resources */
export const FolioPencilSlot = memo(function FolioPencilSlot({
  checked,
  onToggle,
  disabled = false,
  variant = 'slash',
  shape = 'square',
  size = 'md',
  accent = false,
  title,
  ariaLabel,
  className = '',
}: {
  checked: boolean;
  onToggle?: () => void;
  disabled?: boolean;
  variant?: 'slash' | 'fill';
  shape?: 'square' | 'circle';
  size?: 'sm' | 'md';
  accent?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const dim = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-[1.5px]';
  const activeBorder = accent
    ? 'border-[var(--folio-accent)]'
    : 'border-[var(--folio-rule-strong)]';
  const activeFill = accent
    ? 'bg-[var(--folio-accent)] text-[var(--folio-paper)]'
    : 'bg-[var(--folio-ink)] text-[var(--folio-paper)]';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={checked}
      className={`group relative inline-flex shrink-0 items-center justify-center border transition-colors ${dim} ${radius} ${
        checked
          ? variant === 'fill'
            ? `print-pip-filled ${activeBorder} ${activeFill}`
            : `print-pip-filled print-pip-slash ${activeBorder} bg-[var(--folio-paper-inset)] text-[var(--folio-ink)]`
          : `print-pip-empty border-[var(--folio-rule-strong)] bg-[var(--folio-paper)] text-[var(--folio-ink)] ${
              disabled ? '' : 'hover:bg-[var(--folio-paper-inset)]'
            }`
      } ${disabled ? 'cursor-default opacity-75' : 'cursor-pointer'} ${className}`}
    >
      {checked && variant === 'slash' && (
        <svg viewBox="0 0 12 12" fill="none" aria-hidden="true" className="h-full w-full p-[1px]">
          <path
            d="M2 10L10 2"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="square"
          />
        </svg>
      )}
      {!checked && !disabled && variant === 'slash' && (
        <svg
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="h-full w-full p-[1px] opacity-0 transition-opacity group-hover:opacity-25"
        >
          <path
            d="M2 10L10 2"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="square"
          />
        </svg>
      )}
    </button>
  );
});

/** Print-book section divider sitting on a crisp ink rule with optional right-aligned micro-action */
export const FolioSectionRule = memo(function FolioSectionRule({
  title,
  subtitle,
  rightSlot,
  variant = 'single',
  as = 'h2',
  className = '',
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  rightSlot?: ReactNode;
  variant?: 'single' | 'double';
  as?: 'h2' | 'h3' | 'h4';
  className?: string;
}) {
  const Heading = as;
  const isSectionHeading = as === 'h2';
  return (
    <div className={`${isSectionHeading ? 'print-section-heading ' : ''}${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2">
          <Heading className="font-folio-display text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--folio-ink)]">
            {title}
          </Heading>
          {subtitle && (
            <span className="text-[11px] italic text-[var(--folio-ink-muted)]">{subtitle}</span>
          )}
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
      <div
        className={
          variant === 'double'
            ? 'print-section-rule folio-rule-double'
            : 'print-section-rule h-0 border-t-[1.5px] border-[var(--folio-rule-strong)]'
        }
      />
    </div>
  );
});

/** Minimal geometric vector outlines for polyhedral dice (d4–d20) */
export const FolioDieIcon = memo(function FolioDieIcon({
  die,
  className = 'h-3.5 w-3.5 shrink-0',
}: {
  die: FolioDieKind;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {die === 'd4' && (
        <>
          <polygon points="8,1.8 14.2,13.2 1.8,13.2" />
          <path d="M8 1.8V13.2" strokeOpacity="0.45" strokeWidth="1" />
        </>
      )}
      {die === 'd6' && (
        <>
          <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1.2" />
          <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
        </>
      )}
      {die === 'd8' && (
        <>
          <polygon points="8,1.5 14,8 8,14.5 2,8" />
          <path d="M2 8H14" strokeOpacity="0.45" strokeWidth="1" />
        </>
      )}
      {die === 'd10' && (
        <>
          <polygon points="8,1.5 13.8,6.5 11.8,13.2 8,14.5 4.2,13.2 2.2,6.5" />
          <path d="M8 1.5L11.8 13.2M8 1.5L4.2 13.2M2.2 6.5L8 9.2L13.8 6.5" strokeOpacity="0.45" strokeWidth="0.95" />
        </>
      )}
      {die === 'd12' && (
        <>
          <polygon points="8,1.4 13.5,5.3 11.5,12.2 4.5,12.2 2.5,5.3" />
          <polygon points="8,4.4 10.7,6.4 9.7,9.6 6.3,9.6 5.3,6.4" strokeOpacity="0.5" strokeWidth="0.95" />
        </>
      )}
      {die === 'd20' && (
        <>
          <polygon points="8,1.4 13.8,4.7 13.8,11.3 8,14.6 2.2,11.3 2.2,4.7" />
          <polygon points="8,4.2 11.4,10.2 4.6,10.2" strokeOpacity="0.55" strokeWidth="1" />
          <path d="M8 1.4V4.2M13.8 4.7L11.4 10.2M2.2 4.7L4.6 10.2M8 14.6L11.4 10.2M8 14.6L4.6 10.2" strokeOpacity="0.35" strokeWidth="0.9" />
        </>
      )}
    </svg>
  );
});
