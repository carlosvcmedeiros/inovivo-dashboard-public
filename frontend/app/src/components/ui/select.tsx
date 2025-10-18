import * as React from 'react';

type SelectProps = {
  value?: string;
  onValueChange?: (value: string) => void;
  children: React.ReactNode;
};

export function Select({ value, onValueChange, children }: SelectProps) {
  let triggerClassName = '';
  let ariaLabel = 'Select a value';
  let placeholder = '';
  const options: { value: string; label: string }[] = [];

  React.Children.forEach(children, (child) => {
    const childEl = React.isValidElement(child) ? (child as React.ReactElement<any>) : null;
    if (!childEl) return;
    if (childEl.type === SelectTrigger) {
      triggerClassName = childEl.props.className || '';
      ariaLabel = childEl.props['aria-label'] || ariaLabel;
      React.Children.forEach(childEl.props.children, (grand) => {
        const grandEl = React.isValidElement(grand) ? (grand as React.ReactElement<any>) : null;
        if (!grandEl) return;
        if (grandEl.type === SelectValue) {
          placeholder = grandEl.props.placeholder || placeholder;
        }
      });
    }
    if (childEl.type === SelectContent) {
      React.Children.forEach(childEl.props.children, (grand) => {
        const grandEl = React.isValidElement(grand) ? (grand as React.ReactElement<any>) : null;
        if (!grandEl) return;
        if (grandEl.type === SelectItem) {
          const label = typeof grandEl.props.children === 'string' ? grandEl.props.children : String(grandEl.props.value);
          options.push({ value: grandEl.props.value, label });
        }
      });
    }
  });

  return (
    <select
      value={value}
      onChange={(e) => onValueChange?.(e.target.value)}
      className={triggerClassName || 'w-[160px] rounded-lg border bg-white px-3 py-2 text-sm'}
      aria-label={ariaLabel}
    >
      {placeholder && (
        <option value="" disabled hidden>
          {placeholder}
        </option>
      )}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value} className="rounded-lg">
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function SelectTrigger({ className = '', children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  // Only used for metadata; actual rendering happens in <Select/>
  return (
    <div className={className} {...props}>
      {children}
    </div>
  );
}

export function SelectValue({ placeholder }: { placeholder?: string }) {
  return <>{placeholder ?? ''}</>;
}

export function SelectContent({ className = '', children }: React.PropsWithChildren<{ className?: string }>) {
  return <div className={className}>{children}</div>;
}

export function SelectItem({ value, className = '', children }: React.PropsWithChildren<{ value: string; className?: string }>) {
  return (
    <div data-value={value} className={className}>
      {children}
    </div>
  );
}