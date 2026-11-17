import { useState } from 'react';
import { PageHeader } from '@/components/layout/app-layout';
import { cn } from '@/lib/utils';
import { masterConfigs } from './master-configs';
import { MasterCrudPage } from './master-crud';

const tabs = [
  { key: 'education', label: 'Education (Degrees)' },
  { key: 'schools', label: 'Schools' },
  { key: 'colleges', label: 'Colleges' },
  { key: 'professions', label: 'Professions' },
] as const;

/** The Figma's single "Education & Profession" card (BUG-109): the four catalogs as tabs. */
export function EducationProfessionPage() {
  const [tab, setTab] = useState<(typeof tabs)[number]['key']>('education');
  return (
    <div>
      <PageHeader
        breadcrumb="Admin › Masters & Controls › Education & Profession"
        title="Education & Profession"
        subtitle="Manage education, school, college and profession master data"
      />
      <div className="mb-5 inline-flex rounded-xl bg-gray-100 p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              tab === t.key ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500 hover:text-gray-800',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <MasterCrudPage key={tab} config={masterConfigs[tab]} embedded />
    </div>
  );
}
