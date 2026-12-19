import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Users, Briefcase, CalendarDays, UsersRound, FileText, Clock, HandHelping } from 'lucide-react';
import { api, type ApiResponse } from '@/lib/api';
import { Card, Spinner } from '@/components/ui/card';
import { PageHeader } from '@/components/layout/app-layout';

interface Dashboard {
  members: { residents: number; serviceProviders: number; offerServicesLater: number; total: number };
  events: number;
  groups: number;
  posts: number;
  pending: { addressDocs: number; profileVerifications: number };
}

function StatCard({
  icon: Icon,
  label,
  value,
  tint,
  href,
}: {
  icon: typeof Users;
  label: string;
  value: number | string;
  tint: string;
  href?: string;
}) {
  const card = (
    <Card className={`p-5 ${href ? 'transition-shadow hover:shadow-md' : ''}`}>
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm text-gray-500">{label}</div>
          <div className="mt-1 text-3xl font-bold text-gray-900">{value}</div>
        </div>
        <div className={`rounded-xl p-3 ${tint}`}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </Card>
  );
  const navigate = useNavigate();
  if (!href) return card;
  return (
    <a
      href={href}
      className="block"
      // Navigate inside the app: a full page load of a deep path 404s on the host (BUG-113).
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate({ href });
      }}
    >
      {card}
    </a>
  );
}

export function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get<ApiResponse<Dashboard>>('/admin/dashboard')).data.data,
  });

  return (
    <div>
      <PageHeader
        breadcrumb="Admin"
        title="Dashboard"
        subtitle="Overview of your community platform"
      />
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Users}
              label="Residents"
              value={data.members.residents}
              tint="bg-brand-50 text-brand-600"
              href="/members?userType=resident"
            />
            <StatCard
              icon={Briefcase}
              label="Service Providers"
              value={data.members.serviceProviders}
              tint="bg-violet-50 text-violet-600"
              href="/members?userType=service_provider"
            />
            <StatCard
              icon={CalendarDays}
              label="Events"
              value={data.events}
              tint="bg-amber-50 text-amber-600"
              href="/events"
            />
            <StatCard
              icon={UsersRound}
              label="Groups"
              value={data.groups}
              tint="bg-sky-50 text-sky-600"
              href="/groups"
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Residents who said "maybe later" to offering services at sign-up. */}
            <StatCard
              icon={HandHelping}
              label="May offer services later"
              value={data.members.offerServicesLater}
              tint="bg-emerald-50 text-emerald-600"
              href="/members?interest=later"
            />
            <StatCard
              icon={FileText}
              label="Total Posts"
              value={data.posts}
              tint="bg-gray-100 text-gray-600"
              href="/reports"
            />
            <StatCard
              icon={Clock}
              label="Pending Address Docs"
              value={data.pending.addressDocs}
              tint="bg-amber-50 text-amber-600"
              href="/verifications"
            />
            <StatCard
              icon={Clock}
              label="Pending Verifications"
              value={data.pending.profileVerifications}
              tint="bg-red-50 text-red-600"
              href="/verifications"
            />
          </div>
        </>
      )}
    </div>
  );
}
