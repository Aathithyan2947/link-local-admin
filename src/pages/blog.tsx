import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Plus } from 'lucide-react';
import { formatDate, formatDateTime } from '@/lib/utils';
import { blogApi, WEBSITE_URL, type BlogPostRow, type BlogStatus } from '@/lib/blog';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { DataTable } from '@/components/ui/data-table';

/** Posts for the website's blog (linklocal.in/blog): drafts and published, newest change first. */
export function BlogListPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<BlogStatus | ''>('');
  const [q, setQ] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['blog-posts', page, status, q],
    queryFn: () => blogApi.list({ page, status: status || undefined, q: q.trim() || undefined }),
  });

  return (
    <div>
      <PageHeader
        title="Blog"
        subtitle={`Posts on ${WEBSITE_URL.replace(/^https?:\/\//, '')}/blog. Drafts stay private until you publish them.`}
        actions={
          <Button onClick={() => navigate({ to: '/blog/new' })}>
            <Plus size={16} className="mr-1.5 inline" />
            New post
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Search by title or tag" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search posts" />
        <Select className="max-w-[180px]" value={status} onChange={(e) => { setStatus(e.target.value as BlogStatus | ''); setPage(1); }} aria-label="Status">
          <option value="">All posts</option>
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
        </Select>
      </div>
      <DataTable<BlogPostRow>
        loading={isLoading}
        rows={data?.data ?? []}
        meta={data?.meta}
        onPageChange={setPage}
        rowKey={(r) => r.id}
        itemLabel="posts"
        emptyMessage={q || status ? 'No posts match.' : 'No posts yet. Write the first one with “New post”.'}
        columns={[
          {
            header: 'Post',
            cell: (r) => (
              <Link to="/blog/$id" params={{ id: String(r.id) }} className="flex items-center gap-3">
                {r.coverImageUrl ? (
                  <img src={r.coverImageUrl} alt="" className="h-10 w-16 shrink-0 rounded-md object-cover" />
                ) : (
                  <span className="h-10 w-16 shrink-0 rounded-md bg-brand-50" />
                )}
                <span>
                  <span className="block font-semibold text-gray-900 hover:text-brand-600">{r.title}</span>
                  <span className="block text-xs text-gray-500">/blog/{r.slug}</span>
                </span>
              </Link>
            ),
          },
          {
            header: 'Status',
            cell: (r) => <Badge tone={r.status === 'published' ? 'success' : 'neutral'}>{r.status === 'published' ? 'Published' : 'Draft'}</Badge>,
          },
          { header: 'Published', cell: (r) => (r.publishedAt ? formatDate(r.publishedAt) : '—') },
          { header: 'Last edited', cell: (r) => formatDateTime(r.updatedAt) },
          { header: 'Author', cell: (r) => r.authorName },
          {
            header: '',
            className: 'text-right',
            cell: (r) =>
              r.status === 'published' ? (
                <a href={`${WEBSITE_URL}/blog/${r.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline">
                  View <ExternalLink size={14} />
                </a>
              ) : null,
          },
        ]}
      />
    </div>
  );
}
