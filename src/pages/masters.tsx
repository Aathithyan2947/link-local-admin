import { Link } from '@tanstack/react-router';
import {
  MapPin,
  Briefcase,
  GraduationCap,
  TicketPercent,
  FileCheck2,
  Tags,
  Share2,
  ShieldCheck,
  Building2,
  ChevronRight,
  Coins,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/layout/app-layout';

interface MasterCard {
  title: string;
  description: string;
  to: string;
  icon: typeof MapPin;
}

// The Figma's nine cards, in its order (BUG-109), plus Referral Points after Referral Source.
// Education, schools, colleges and professions share one card that opens them as tabs.
const cards: MasterCard[] = [
  {
    title: 'Address Master',
    description: 'Curated localities, the approval queue and the per-city address form format.',
    to: '/masters/addresses',
    icon: MapPin,
  },
  {
    title: 'Service Providers Category',
    description: 'Manage categories and profile fields for service providers.',
    to: '/masters/service-categories',
    icon: Briefcase,
  },
  {
    title: 'Documents Verification',
    description: 'Manage documents required for address and profile verification.',
    to: '/masters/doc-types',
    icon: FileCheck2,
  },
  {
    title: 'Education & Profession',
    description: 'Manage education, school, college and profession master data.',
    to: '/masters/education-profession',
    icon: GraduationCap,
  },
  {
    title: 'Referral Source',
    description: 'Manage referral sources and user referrals.',
    to: '/masters/referral-sources',
    icon: Share2,
  },
  {
    title: 'Referral Points',
    description: 'Set the points a referral earns, for all cities or per city.',
    to: '/masters/referral-points',
    icon: Coins,
  },
  {
    title: 'Coupon Codes',
    description: 'Manage coupon codes.',
    to: '/masters/coupons',
    icon: TicketPercent,
  },
  {
    title: 'Permissions',
    description: 'Manage permissions for residents and service providers.',
    to: '/masters/permissions',
    icon: ShieldCheck,
  },
  {
    title: 'Whitelisted Cities',
    description: 'Whitelisted cities where our services are active.',
    to: '/masters/cities',
    icon: Building2,
  },
  {
    title: 'Profile Tags Master',
    description: 'Manage tags that can be assigned to service providers.',
    to: '/masters/profile-tags',
    icon: Tags,
  },
];

export function MastersPage() {
  return (
    <div>
      <PageHeader
        breadcrumb="Admin › Masters & Controls"
        title="Masters & Controls"
        subtitle="Manage all master data and system control"
      />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.to} to={c.to} className="group">
            <Card className="flex h-full flex-col p-5 transition-shadow group-hover:shadow-md">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                <c.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-3 font-semibold text-gray-900">{c.title}</h3>
              <p className="mt-1 flex-1 text-sm text-gray-500">{c.description}</p>
              <div className="mt-4 flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-800">
                Manage
                <ChevronRight className="h-4 w-4 text-gray-500 transition-transform group-hover:translate-x-0.5" />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
