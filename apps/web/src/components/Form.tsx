'use client';

import { useId, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, messageFor } from '@/lib/api';
import { useAction } from '@/lib/queries';

export type Values = Record<string, string>;

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const fields = error instanceof ApiError ? Object.values(error.fields) : [];
  return (
    <div role="alert" className="text-sm font-medium text-destructive">
      <p>{messageFor(error)}</p>
      {fields.length > 0 && <p>{[...new Set(fields)].join('. ')}</p>}
    </div>
  );
}

/** A short form that sends its fields to the API, and shows a message if that fails. */
export function Form({
  children,
  submit,
  onSubmit,
  onDone,
  variant,
}: {
  children?: ReactNode;
  submit: string;
  onSubmit: (values: Values) => Promise<unknown>;
  onDone?: () => void;
  variant?: ComponentProps<typeof Button>['variant'];
}) {
  const action = useAction(onSubmit, onDone);
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const entries = [...new FormData(event.currentTarget)];
    action.mutate(Object.fromEntries(entries.map(([key, value]) => [key, String(value)])));
  };
  return (
    <form onSubmit={send} className="grid max-w-2xl gap-3">
      {children}
      <FormError error={action.error} />
      <div>
        <Button type="submit" variant={variant} disabled={action.isPending}>
          {action.isPending ? 'Saving…' : submit}
        </Button>
      </div>
      {action.isSuccess && (
        <p role="status" className="text-sm text-muted-foreground">
          Saved.
        </p>
      )}
    </form>
  );
}

interface FieldProps {
  label: string;
  hint?: string | undefined;
}
function Field({
  label,
  hint,
  children,
}: FieldProps & { children: (ids: { id: string; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, ...(hint && { 'aria-describedby': `${id}-hint` }) })}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
export const TextField = ({ label, hint, ...props }: FieldProps & ComponentProps<typeof Input>) => (
  <Field label={label} hint={hint}>
    {(ids) => <Input {...ids} {...props} />}
  </Field>
);
export const LongField = ({
  label,
  hint,
  ...props
}: FieldProps & ComponentProps<typeof Textarea>) => (
  <Field label={label} hint={hint}>
    {(ids) => <Textarea {...ids} {...props} />}
  </Field>
);
export const SelectField = ({
  label,
  hint,
  options,
  placeholder,
  ...props
}: FieldProps &
  Omit<ComponentProps<'select'>, 'size'> & {
    options: { value: string; label: string }[];
    placeholder?: string;
  }) => (
  <Field label={label} hint={hint}>
    {(ids) => (
      <NativeSelect {...ids} {...props} defaultValue={props.defaultValue ?? ''}>
        <option value="" disabled>
          {placeholder ?? 'Choose one'}
        </option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    )}
  </Field>
);

/** An action that stays folded away until someone needs it. */
export function Fold({
  title,
  children,
  open,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open} className="group/fold min-w-0 rounded-lg border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 font-medium hover:bg-accent/50 [&::-webkit-details-marker]:hidden">
        {title}
        <FiChevronDown
          aria-hidden
          className="shrink-0 text-muted-foreground transition-transform group-open/fold:rotate-180"
        />
      </summary>
      <div className="border-t px-4 py-4">{children}</div>
    </details>
  );
}
