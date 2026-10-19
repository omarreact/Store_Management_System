import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const buttonVariants = cva('btn', {
  variants: {
    variant: { default: '', secondary: 'secondary', destructive: 'danger', outline: 'secondary', ghost: 'secondary', link: 'secondary' },
    size: { default: '', sm: 'small', lg: 'large', icon: 'icon-only' }
  },
  defaultVariants: { variant: 'default', size: 'default' }
});
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}
export function Button({ children, className, variant, size, ...props }: ButtonProps) { return <button className={cn(buttonVariants({ variant, size }), className)} {...props}>{children}</button>; }
export function Input(props: InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={cn('input', props.className)} />; }
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) { return <section className={cn('card', className)}>{children}</section>; }
export function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="field"><span>{label}</span>{children}</label>; }
export function PageTitle({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) { return <div className="page-title"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>; }
export function Empty({ text }: { text: string }) { return <div className="empty">{text}</div>; }
