import React from 'react';

export interface FormSegmentedOption<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon?: React.ComponentType<{ className?: string }>;
  disabled?: boolean;
}

export interface FormSegmentedControlProps<T extends string = string> {
  options: FormSegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  /** Uniform control height matching sibling inputs/selects: 'sm' = h-9, 'md' = h-10. */
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
}

/**
 * Pure-UI In-Form Segmented Control (zero src/services imports).
 * Harmonized with rounded-lg form inputs & selects across Light and Dark Mode:
 * - No blinding solid white pill inside Dark Mode forms (uses elevated dark:bg-slate-800 + theme icon accent).
 * - Use MobileExpandingTabs for top-level page/modal navigation; use FormSegmentedControl inside forms.
 */
export function FormSegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidth = true,
  className = '',
}: FormSegmentedControlProps<T>) {
  const heightClass = size === 'sm' ? 'h-9' : 'h-10';

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center p-1 gap-1 rounded-lg border border-slate-200/90 dark:border-slate-700/80 bg-slate-100/90 dark:bg-slate-900/80 ${heightClass} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const isActive = opt.id === value;
        const mobileText = opt.shortLabel || opt.label;

        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            disabled={opt.disabled}
            onClick={() => {
              if (!opt.disabled && opt.id !== value) {
                onChange(opt.id);
              }
            }}
            className={`inline-flex items-center justify-center gap-1.5 h-full px-2.5 rounded-md border text-xs font-semibold whitespace-nowrap min-w-0 transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              fullWidth ? 'flex-1' : ''
            } ${
              isActive
                ? 'bg-white text-slate-900 border-slate-200/90 shadow-2xs dark:bg-slate-800 dark:text-slate-50 dark:border-slate-600/80 dark:shadow-sm'
                : 'bg-transparent border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {Icon && (
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
            )}
            <span className="sm:hidden truncate">{mobileText}</span>
            <span className="hidden sm:inline truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default FormSegmentedControl;
