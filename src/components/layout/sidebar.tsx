import { Link, useRouterState } from '@tanstack/react-router';
import {
  LayoutDashboard,
  SlidersHorizontal,
  Users,
  Briefcase,
  CalendarDays,
  UsersRound,
  BarChart3,
  ScrollText,
  MapPin,
  ShieldCheck,
  BadgePlus,
  Sparkles,
  UserCog,
  Newspaper,
  CreditCard,
  Landmark,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/auth';

interface NavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  superAdminOnly?: boolean;
}

// Grouped like the Figma's sidebar (BUG-109): people and content first, then the masters and
// system pages. Every page stays; the Figma's shorter list leaves some out that are in use.
const sections: { title: string; items: NavItem[] }[] = [
  {
    title: 'Main',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
      { label: 'Members', to: '/members', icon: Users },
      { label: 'Verifications', to: '/verifications', icon: ShieldCheck },
      { label: 'Service Approvals', to: '/service-approvals', icon: BadgePlus },
      { label: 'New Members', to: '/new-members', icon: Sparkles },
      { label: 'Service Providers', to: '/service-providers', icon: Briefcase },
      { label: 'Events', to: '/events', icon: CalendarDays },
      { label: 'Groups', to: '/groups', icon: UsersRound },
      { label: 'Payments', to: '/payments', icon: CreditCard },
      { label: 'Payouts', to: '/payouts', icon: Landmark },
      { label: 'Reports', to: '/reports', icon: BarChart3 },
      { label: 'Blog', to: '/blog', icon: Newspaper },
    ],
  },
  {
    title: 'Controls',
    items: [
      { label: 'Masters & Controls', to: '/masters', icon: SlidersHorizontal, superAdminOnly: true },
      { label: 'Address Master', to: '/masters/addresses', icon: MapPin, superAdminOnly: true },
      { label: 'Activity Logs', to: '/activity-logs', icon: ScrollText },
      { label: 'Admins', to: '/admins', icon: UserCog, superAdminOnly: true },
    ],
  },
];

/** Pages reached from Masters & Controls rather than the sidebar, by their own name. */
const subPages: { to: string; label: string }[] = [
  { to: '/masters/service-categories', label: 'Service Providers Category' },
  { to: '/masters/education-profession', label: 'Education & Profession' },
  { to: '/masters/referral-points', label: 'Referral Points' },
];

function isActive(to: string, pathname: string) {
  // Masters & Controls owns its sub-pages, except Address Master, which has its own entry.
  if (to === '/masters') return pathname === '/masters' || (pathname.startsWith('/masters/') && !pathname.startsWith('/masters/addresses'));
  return pathname.startsWith(to);
}

/** The top bar's title (Figma): the page's own name, else the sidebar entry it belongs to. */
export function pageTitleFor(pathname: string): string {
  const sub = subPages.find((p) => pathname.startsWith(p.to));
  if (sub) return sub.label;
  const items = sections.flatMap((s) => s.items).filter((i) => pathname.startsWith(i.to));
  items.sort((a, b) => b.to.length - a.to.length);
  return items[0]?.label ?? 'Admin';
}

export function Sidebar() {
  const { location } = useRouterState();
  const { admin } = useAuth();
  const isSuper = admin?.role === 'super_admin';

  return (
    <aside className="flex h-screen w-64 flex-col border-r border-gray-100 bg-white">
      <div className="flex h-16 shrink-0 items-center justify-center bg-brand-600">
        <span className="text-xl font-bold text-white">LinkLocal</span>
      </div>

      <nav className="flex-1 overflow-y-auto py-4">
        {sections.map((section) => {
          const items = section.items.filter((item) => !item.superAdminOnly || isSuper);
          if (!items.length) return null;
          return (
            <div key={section.title} className="mb-4">
              <div className="px-6 pb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                {section.title}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active = isActive(item.to, location.pathname);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={cn(
                        'flex items-center gap-3 border-l-4 py-2.5 pl-5 pr-4 text-sm font-medium transition-colors',
                        active
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-transparent text-gray-700 hover:bg-gray-50 hover:text-gray-900',
                      )}
                    >
                      <item.icon className="h-[18px] w-[18px]" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
