import type { Status } from '@lscs/shared';
import { cn } from 'cn';
import type { IconType } from 'react-icons';
import {
  FiAlertCircle,
  FiAlertTriangle,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiEye,
  FiPlay,
  FiSlash,
  FiUserPlus,
} from 'react-icons/fi';

const red = 'text-red-text border-red-500/40';
const gold = 'text-gold-text border-brand/50';
const blue = 'text-blue-text border-[#2173a9]/60';
const grey = 'text-muted-foreground border-border';

// Every status has words and an icon, so color is never the only sign.
// Filled means someone should act soon, and outlined means it's waiting on something.
const STATUS: Record<Status, { label: string; icon: IconType; className: string }> = {
  late: { label: 'Late', icon: FiAlertCircle, className: cn(red, 'bg-red-500/15') },
  blocked: { label: 'Blocked', icon: FiSlash, className: red },
  at_risk: { label: 'At risk', icon: FiAlertTriangle, className: cn(gold, 'bg-brand/15') },
  not_ready: { label: 'Not ready', icon: FiUserPlus, className: gold },
  due_soon: { label: 'Due soon', icon: FiClock, className: cn(blue, 'bg-[#2173a9]/20') },
  ready: { label: 'Ready to check', icon: FiEye, className: blue },
  on_track: { label: 'On track', icon: FiCheck, className: cn(grey, 'bg-muted text-foreground') },
  in_progress: { label: 'In progress', icon: FiPlay, className: grey },
  done: { label: 'Done', icon: FiCheckCircle, className: grey },
};
export const statusLabel = (status: Status) => STATUS[status].label;

export function StatusBadge({ status }: { status: Status }) {
  const { label, icon: Icon, className } = STATUS[status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-sm font-medium whitespace-nowrap',
        className,
      )}
    >
      <Icon aria-hidden className="shrink-0" /> {label}
    </span>
  );
}
