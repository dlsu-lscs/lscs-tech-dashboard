import { cn } from 'cn';
import Link from 'next/link';
import type { IconType } from 'react-icons';
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export interface Stat {
  label: string;
  value: string;
  hint: string;
  icon: IconType;
  /** Stands out in gold when it needs someone to act. */
  highlight?: boolean;
  href?: string;
}

/** Laid out like the number cards in LSCS OMS. */
export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <ul
      className={cn(
        'grid grid-cols-2 gap-3 @xl/main:gap-4',
        stats.length === 3 ? '@xl/main:grid-cols-3' : '@4xl/main:grid-cols-4',
      )}
    >
      {stats.map(({ label, value, hint, icon: Icon, highlight, href }) => (
        <li key={label} className="last:odd:col-span-2 @xl/main:last:odd:col-span-1">
          <Card
            className={cn(
              '@container/card relative h-full gap-3 py-4 shadow-xs',
              highlight && 'border-brand/50',
              href && 'transition-colors hover:bg-accent/50',
            )}
          >
            <CardHeader className="gap-1 px-4">
              <CardDescription>
                {href ? (
                  // The link covers the whole card.
                  <Link href={href} className="after:absolute after:inset-0 after:rounded-xl">
                    {label}
                  </Link>
                ) : (
                  label
                )}
              </CardDescription>
              <CardTitle
                className={cn(
                  'text-2xl font-semibold tabular-nums @[250px]/card:text-3xl',
                  highlight && 'text-gold-text',
                )}
              >
                {value}
              </CardTitle>
              <CardAction>
                <Icon
                  aria-hidden
                  className={cn('size-4 text-muted-foreground', highlight && 'text-gold-text')}
                />
              </CardAction>
            </CardHeader>
            <CardFooter className="mt-auto px-4 text-sm text-muted-foreground">{hint}</CardFooter>
          </Card>
        </li>
      ))}
    </ul>
  );
}
