import {
  createContext,
  useContext,
  type ChangeEventHandler,
  type ComponentPropsWithoutRef,
  type ElementType,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type PointerEventHandler,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from "react";
import { sileo } from "sileo";

type ButtonVariant = "primary" | "secondary" | "tertiary" | "telegram" | "danger" | "danger-subtle";
type ButtonSize = "md" | "sm" | "icon";

export type ButtonProps = Omit<ComponentPropsWithoutRef<"button">, "className"> & {
  className?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
};

export function Button({
  className,
  variant = "primary",
  size = "md",
  fullWidth = false,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={[
        "ui-button",
        `ui-button-${variant}`,
        `ui-button-${size}`,
        fullWidth ? "ui-button-full" : "",
        className ?? ""
      ]
        .filter(Boolean)
        .join(" ")}
    />
  );
}

type FieldProps = {
  label?: ReactNode;
  error?: boolean;
  className?: string;
};

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className"> &
  FieldProps;

export function Input({ label, error = false, className, ...props }: InputProps) {
  const input = (
    <input
      {...props}
      className={["input", error ? "input-error" : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
      aria-invalid={error || undefined}
    />
  );

  return label ? <label className="ui-field">{label && <span>{label}</span>}{input}</label> : input;
}

export type TextAreaProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "className"
> & FieldProps;

export function TextArea({ label, error = false, className, ...props }: TextAreaProps) {
  const textarea = (
    <textarea
      {...props}
      className={["textarea", error ? "textarea-error" : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
      aria-invalid={error || undefined}
    />
  );

  return label ? (
    <label className="ui-field">
      {label && <span>{label}</span>}
      {textarea}
    </label>
  ) : (
    textarea
  );
}

export type SelectOption = { value: string; label: string };

export type SelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  "className" | "onChange" | "value"
> & {
  className?: string;
  value?: string;
  placeholder?: ReactNode;
  options: SelectOption[];
  onChange?: (value: string) => void;
};

export function Select({
  className,
  value,
  placeholder,
  options,
  onChange,
  ...props
}: SelectProps) {
  const handleChange: ChangeEventHandler<HTMLSelectElement> = (event) => {
    onChange?.(event.target.value);
  };

  return (
    <select
      {...props}
      value={value ?? ""}
      onChange={handleChange}
      className={["select", className ?? ""].filter(Boolean).join(" ")}
    >
      {placeholder ? (
        <option value="" disabled>
          {placeholder}
        </option>
      ) : null}
      {options.map((option) => (
        <option value={option.value} key={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export type TypographyProps = Omit<HTMLAttributes<HTMLElement>, "className"> & {
  as?: ElementType;
  variant?: string;
  level?: number;
  className?: string;
  children?: ReactNode;
};

export function Typography({
  as: Component = "span",
  variant = "body",
  level,
  className,
  children,
  ...props
}: TypographyProps) {
  return (
    <Component
      {...props}
      className={[
        "ui-typography",
        `ui-typography-${variant}`,
        level ? `ui-typography-level-${level}` : "",
        className ?? ""
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </Component>
  );
}

export function TopBar({
  className,
  title,
  startAdornment,
  endAdornment
}: {
  className?: string;
  title?: ReactNode;
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
}) {
  return (
    <header className={["ui-topbar", className ?? ""].filter(Boolean).join(" ")}>
      <div className="ui-topbar-start">{startAdornment}</div>
      {title ? <div className="ui-topbar-title">{title}</div> : <span />}
      <div className="ui-topbar-end">{endAdornment}</div>
    </header>
  );
}

type TabsContextValue = {
  value?: string;
  onValueChange?: (value: string) => void;
};

const TabsContext = createContext<TabsContextValue | null>(null);

export function Tabs({
  value,
  onValueChange,
  children
}: {
  value?: string;
  onValueChange?: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <TabsContext.Provider value={{ value, onValueChange }}>
      <div className="ui-tabs">{children}</div>
    </TabsContext.Provider>
  );
}

export function TabItem({
  value,
  icon,
  label,
  className,
  onPointerDown,
  children,
  ...props
}: ComponentPropsWithoutRef<"button"> & {
  value: string;
  icon?: ReactNode;
  label?: ReactNode;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
}) {
  const tabs = useContext(TabsContext);
  const active = tabs?.value === value;

  return (
    <button
      {...props}
      type="button"
      className={className}
      data-state={active ? "on" : "off"}
      aria-selected={active}
      onPointerDown={onPointerDown}
      onClick={() => tabs?.onValueChange?.(value)}
    >
      {icon}
      {label ?? children}
    </button>
  );
}

export function ListItem({
  label,
  description,
  startAdornment,
  endAdornment,
  className,
  onClick,
  ...props
}: ComponentPropsWithoutRef<"button"> & {
  label: ReactNode;
  description?: ReactNode;
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
}) {
  return (
    <button
      {...props}
      type="button"
      className={["ui-list-item", className ?? ""].filter(Boolean).join(" ")}
      onClick={onClick}
    >
      {startAdornment ? <span className="ui-list-item-start">{startAdornment}</span> : null}
      <span className="ui-list-item-copy">
        <span className="ui-list-item-label">{label}</span>
        {description ? <span className="ui-list-item-description">{description}</span> : null}
      </span>
      {endAdornment ? <span className="ui-list-item-end">{endAdornment}</span> : null}
    </button>
  );
}

export type ToastTone = "success" | "error" | "warning" | "info";
type ToastItem = { title: string; description?: string };
type ToastController = Record<ToastTone, (input: ToastItem) => string>;

const toastController: ToastController = {
  success: (input) => sileo.success(input),
  error: (input) => sileo.error(input),
  warning: (input) => sileo.warning(input),
  info: (input) => sileo.info(input)
};

export function useToast() {
  return { toast: toastController };
}

/**
 * Shared family capacity indicator:
 * occupied seats render green on the left, empty seats render grey on the right.
 */
export function CapacityDots({ total, free }: { total: number; free: number }) {
  const capacity = Math.max(0, total);
  const safeFree = Math.min(capacity, Math.max(0, free));
  const capacityLabel = `Свободно ${safeFree} из ${capacity} мест`;
  return (
    <span className="sm-capacity" role="img" aria-label={capacityLabel} title={capacityLabel}>
      {capacity > 8 ? (
        <small>{safeFree}/{capacity}</small>
      ) : (
        Array.from({ length: capacity }, (_, index) => {
          const isOccupied = index < capacity - safeFree;
          return (
            <svg
              key={index}
              width="8"
              height="8"
              viewBox="0 0 8 8"
              className={`sm-capacity-dot ${isOccupied ? "is-occupied" : "is-free"}`}
              aria-hidden="true"
            >
              <circle
                cx="4"
                cy="4"
                r="4"
                fill={isOccupied ? "var(--app-success, #30d158)" : "var(--app-muted, #8e8e93)"}
                opacity={isOccupied ? 1 : 0.35}
              />
            </svg>
          );
        })
      )}
    </span>
  );
}
