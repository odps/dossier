import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "accent"
  | "secondary"
  | "text"
  | "danger-text"
  | "danger-outline"
  | "danger";
export type ButtonSize = "lg" | "md" | "sm";

const base =
  "pressable inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-primary font-semibold text-on-primary shadow-cta hover:bg-primary-hover hover:text-on-primary disabled:bg-faint aria-disabled:bg-faint",
  // The screen's one big action, in the accent (New application).
  accent:
    "bg-accent font-semibold text-on-accent shadow-accent hover:bg-accent-hover hover:text-on-accent disabled:bg-faint disabled:shadow-none aria-disabled:bg-faint",
  secondary:
    "border border-line-control bg-input text-ink shadow-control hover:border-line-strong hover:bg-hover disabled:border-line-field disabled:text-muted aria-disabled:text-muted",
  // Text buttons have no horizontal padding so they line up with the text around them.
  text: "px-0! text-muted hover:text-ink disabled:text-faint aria-disabled:text-faint",
  "danger-text": "px-0! font-normal text-danger hover:text-error-strong disabled:text-faint",
  "danger-outline":
    "border border-danger-control bg-input text-error-strong hover:border-error-strong disabled:text-faint",
  danger:
    "bg-danger-fill text-white hover:bg-danger-fill-hover disabled:bg-danger-disabled aria-disabled:bg-danger-disabled",
};

const sizes: Record<ButtonSize, string> = {
  // Taller under a finger (pointer-coarse): 44px, or 40px for the small ones.
  lg: "min-h-10 px-4 py-2 text-field pointer-coarse:min-h-11",
  md: "min-h-[34px] px-3 py-1.5 text-sm pointer-coarse:min-h-11 pointer-coarse:px-4",
  sm: "min-h-[30px] px-3 py-1 text-control pointer-coarse:min-h-10",
};

/** Button styles, for links that look like buttons: `<Link className={buttonClassName()}>`. */
export function buttonClassName(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  className?: string,
): string {
  return cn(base, variants[variant], sizes[size], className);
}

export type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

/**
 * A button in one of the prototype's styles. Defaults to `type="button"`, so
 * it only submits a form when asked to. For a button that should look
 * disabled but still explain why when clicked (PRD NEW-1), use
 * `aria-disabled` instead of `disabled`.
 */
export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName(variant, size, className)}
      {...props}
    />
  );
}
