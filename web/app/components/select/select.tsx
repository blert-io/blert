import { forwardRef, SelectHTMLAttributes } from 'react';

import styles from './style.module.scss';

export type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'size'
> & {
  /** Renders with tighter padding and smaller font. */
  compact?: boolean;
  /** Expands to fill the parent's width. */
  fluid?: boolean;
  /** Optional class applied directly to the inner `<select>` element. */
  selectClassName?: string;
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      children,
      className,
      compact = false,
      disabled = false,
      fluid = false,
      selectClassName,
      ...rest
    },
    ref,
  ) {
    let wrapperClass = styles.wrapper;
    if (compact) {
      wrapperClass += ` ${styles.compact}`;
    }
    if (fluid) {
      wrapperClass += ` ${styles.fluid}`;
    }
    if (disabled) {
      wrapperClass += ` ${styles.disabled}`;
    }
    if (className) {
      wrapperClass += ` ${className}`;
    }

    const innerClass = selectClassName
      ? `${styles.select} ${selectClassName}`
      : styles.select;

    return (
      <div className={wrapperClass}>
        <select ref={ref} className={innerClass} disabled={disabled} {...rest}>
          {children}
        </select>
        <i
          className={`fas fa-chevron-down ${styles.caret}`}
          aria-hidden="true"
        />
      </div>
    );
  },
);
