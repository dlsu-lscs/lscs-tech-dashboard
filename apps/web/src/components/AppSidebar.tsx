'use client';

import type { Me } from '@lscs/shared';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FiFolder,
  FiHome,
  FiLogOut,
  FiMessageCircle,
  FiMoon,
  FiMoreVertical,
  FiRepeat,
  FiSettings,
  FiSun,
  FiUser,
} from 'react-icons/fi';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { isWaitingFor } from '@/features/follow-ups/waiting';
import { followUpsOptions } from '@/lib/queries';

export function AppSidebar({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const { data: followUps } = useQuery(followUpsOptions);
  const waiting = followUps?.filter((f) => isWaitingFor(f, me.id)).length ?? 0;
  const { lead, head, divisionHead, admin } = me.roles;
  const close = () => setOpenMobile(false);

  const links = [
    { href: '/', label: 'Home', icon: FiHome, badge: 0 },
    { href: '/projects', label: 'Projects', icon: FiFolder, badge: 0 },
    { href: '/sprints', label: 'Sprints', icon: FiRepeat, badge: 0 },
    { href: '/me', label: 'Me', icon: FiUser, badge: 0 },
    ...(lead || head || divisionHead || waiting > 0
      ? [{ href: '/follow-ups', label: 'Follow-ups', icon: FiMessageCircle, badge: waiting }]
      : []),
    ...(admin || divisionHead
      ? [{ href: '/admin', label: 'Admin', icon: FiSettings, badge: 0 }]
      : []),
  ];
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/" onClick={close}>
                <Image
                  src="/lscs-logo.png"
                  unoptimized
                  alt=""
                  width={32}
                  height={32}
                  className="size-8 shrink-0"
                />
                <span className="grid leading-tight">
                  <span className="font-semibold">LSCS Tech</span>
                  <span className="text-xs text-muted-foreground">
                    {me.officerYear || 'Dashboard'}
                  </span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Main">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">
                {links.map(({ href, label, icon: Icon, badge }) => {
                  const current = href === '/' ? pathname === '/' : pathname.startsWith(href);
                  return (
                    <SidebarMenuItem key={href}>
                      <SidebarMenuButton
                        asChild
                        isActive={current}
                        tooltip={label}
                        // A full-height bar. The button's rounded corners trim its outer edge, and the inner edge stays
                        // straight. A shadow would curve the inner edge too.
                        className="relative h-10 data-[active=true]:[&>svg]:text-gold-text data-[active=true]:before:absolute data-[active=true]:before:inset-y-0 data-[active=true]:before:left-0 data-[active=true]:before:w-[3px] data-[active=true]:before:bg-brand"
                      >
                        <Link
                          href={href}
                          onClick={close}
                          aria-current={current ? 'page' : undefined}
                        >
                          <Icon aria-hidden />
                          <span>{label}</span>
                          {badge > 0 && <span className="sr-only">, {badge} waiting for you</span>}
                        </Link>
                      </SidebarMenuButton>
                      {badge > 0 && (
                        <SidebarMenuBadge
                          aria-hidden
                          className="top-2.5! bg-brand text-[#1a1500]! peer-hover/menu-button:text-[#1a1500]"
                        >
                          {badge}
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <UserMenu me={me} onSignOut={onSignOut} />
      </SidebarFooter>
    </Sidebar>
  );
}

function roleOf({ divisionHead, head, lead, admin }: Me['roles']) {
  if (divisionHead) return 'Division head';
  if (head) return 'Head';
  if (lead) return 'Project lead';
  return admin ? 'Admin' : 'Member';
}
const initials = (name: string) =>
  name
    .split(' ')
    .flatMap((part) => part[0] ?? [])
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('');

function UserMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const { isMobile } = useSidebar();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme !== 'light';
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg">
              <Avatar className="rounded-lg">
                <AvatarFallback className="rounded-lg bg-primary text-xs font-medium text-primary-foreground">
                  {initials(me.name)}
                </AvatarFallback>
              </Avatar>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate font-medium">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground">{roleOf(me.roles)}</span>
              </span>
              <FiMoreVertical aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" className="min-w-52">
            <DropdownMenuItem onSelect={() => setTheme(isDark ? 'light' : 'dark')}>
              {isDark ? <FiSun aria-hidden /> : <FiMoon aria-hidden />}
              Use {isDark ? 'light' : 'dark'} mode
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onSignOut}>
              <FiLogOut aria-hidden />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
