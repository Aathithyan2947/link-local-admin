import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ExternalLink, Eye, ImagePlus, PenLine, X } from 'lucide-react';
import { apiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { blogApi, slugify, WEBSITE_URL, type BlogPost, type BlogPostInput } from '@/lib/blog';
import { Badge, Card, Spinner } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { RichTextEditor } from '@/components/rich-text-editor';

interface Form {
  title: string;
  slug: string;
  excerpt: string;
  contentHtml: string;
  coverImageUrl: string | null;
  coverImageAlt: string;
  tags: string;
  authorName: string;
}

const EMPTY: Form = { title: '', slug: '', excerpt: '', contentHtml: '', coverImageUrl: null, coverImageAlt: '', tags: '', authorName: '' };
const EXCERPT_MAX = 320;

const toForm = (p: BlogPost): Form => ({
  title: p.title,
  slug: p.slug,
  excerpt: p.excerpt,
  contentHtml: p.contentHtml,
  coverImageUrl: p.coverImageUrl,
  coverImageAlt: p.coverImageAlt ?? '',
  tags: p.tags.join(', '),
  authorName: p.authorName,
});

const toInput = (f: Form): BlogPostInput => ({
  title: f.title.trim(),
  slug: f.slug.trim() || undefined,
  excerpt: f.excerpt.trim(),
  contentHtml: f.contentHtml,
  coverImageUrl: f.coverImageUrl,
  coverImageAlt: f.coverImageAlt.trim() || null,
  tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
  authorName: f.authorName.trim() || undefined,
});

const textLength = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().length;

/** Write or edit a blog post (/blog/new, /blog/:id). */
export function BlogEditorPage() {
  const { id: idParam } = useParams({ strict: false }) as { id?: string };
  const id = idParam ? Number(idParam) : undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: post, isLoading } = useQuery({ queryKey: ['blog-post', id], queryFn: () => blogApi.get(id!), enabled: !!id });
  const [form, setForm] = useState<Form>(EMPTY);
  const [saved, setSaved] = useState<Form>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (post) {
      setForm(toForm(post));
      setSaved(toForm(post));
      setSlugTouched(true);
    }
  }, [post]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setTitle = (title: string) => setForm((f) => ({ ...f, title, slug: slugTouched ? f.slug : slugify(title) }));

  const checks = [
    { ok: form.title.trim().length >= 3, label: 'Title' },
    { ok: form.excerpt.trim().length >= 20, label: 'Summary (20+ characters)' },
    { ok: textLength(form.contentHtml) >= 50, label: 'Content (50+ characters)' },
    { ok: !!form.coverImageUrl, label: 'Cover image (recommended)', optional: true },
  ];
  const ready = checks.every((c) => c.ok || c.optional);
  const published = post?.status === 'published';

  /** Saves the form (creating the post the first time) and returns it. */
  const save = async (): Promise<BlogPost> => {
    const input = toInput(form);
    const next = id ? await blogApi.update(id, input) : await blogApi.create(input);
    setForm(toForm(next));
    setSaved(toForm(next));
    qc.setQueryData(['blog-post', next.id], next);
    qc.invalidateQueries({ queryKey: ['blog-posts'] });
    if (!id) navigate({ to: '/blog/$id', params: { id: String(next.id) }, replace: true });
    return next;
  };

  const run = useMutation({
    mutationFn: async (action: 'save' | 'publish' | 'unpublish') => {
      if (action === 'unpublish') return blogApi.unpublish(id!);
      const p = await save();
      return action === 'publish' && p.status !== 'published' ? blogApi.publish(p.id) : p;
    },
    onMutate: () => {
      setError(null);
      setNotice(null);
    },
    onSuccess: (p, action) => {
      qc.setQueryData(['blog-post', p.id], p);
      qc.invalidateQueries({ queryKey: ['blog-posts'] });
      // The backend says whether it asked linklocal.in to rebuild (about 2 minutes).
      const when = p.websiteRebuild ? 'in about 2 minutes' : 'with the next website deploy';
      setNotice(
        action === 'publish'
          ? published
            ? `Changes saved. The live post updates ${when}.`
            : `Published. The post appears on linklocal.in ${when}.`
          : action === 'unpublish'
            ? `Moved back to drafts. It leaves linklocal.in ${when}.`
            : 'Draft saved.',
      );
    },
    onError: (e) => setError(apiError(e)),
  });

  const remove = useMutation({
    mutationFn: () => blogApi.remove(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['blog-posts'] });
      setSaved(form); // nothing left to warn about
      navigate({ to: '/blog' });
    },
  });

  const uploadCover = async (file: File | undefined) => {
    if (!file) return;
    setCoverUploading(true);
    setError(null);
    try {
      set('coverImageUrl', await blogApi.uploadImage(file));
    } catch (e) {
      setError(apiError(e));
    } finally {
      setCoverUploading(false);
      if (coverInput.current) coverInput.current.value = '';
    }
  };

  if (id && isLoading) return <Spinner />;

  return (
    <div className="pb-16">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/blog" className="mb-1 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-600">
            <ArrowLeft size={14} /> All posts
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{id ? 'Edit post' : 'New post'}</h1>
            {post && <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</Badge>}
            {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setPreview((v) => !v)}>
            {preview ? <PenLine size={15} className="mr-1.5 inline" /> : <Eye size={15} className="mr-1.5 inline" />}
            {preview ? 'Edit' : 'Preview'}
          </Button>
          {published && (
            <a href={`${WEBSITE_URL}/blog/${post!.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1 px-3 text-sm text-brand-600 hover:underline">
              View on site <ExternalLink size={14} />
            </a>
          )}
          {!published && (
            <Button variant="outline" size="sm" loading={run.isPending && run.variables === 'save'} disabled={run.isPending || form.title.trim().length < 3} onClick={() => run.mutate('save')}>
              Save draft
            </Button>
          )}
          <Button size="sm" loading={run.isPending && run.variables === 'publish'} disabled={run.isPending || !ready || (published && !dirty)} onClick={() => run.mutate('publish')}>
            {published ? 'Update post' : 'Publish'}
          </Button>
        </div>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
      {notice && <p className="mb-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-700">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          {preview ? (
            <Card className="p-8">
              {form.coverImageUrl && <img src={form.coverImageUrl} alt={form.coverImageAlt} className="mb-6 aspect-[1200/630] w-full rounded-xl object-cover" />}
              <h1 className="text-3xl font-bold text-[#0b3d2b]">{form.title || 'Untitled post'}</h1>
              <p className="mt-2 text-sm text-gray-500">{form.authorName || 'You'}</p>
              <div className="ll-prose mt-6" dangerouslySetInnerHTML={{ __html: form.contentHtml || '<p><em>No content yet.</em></p>' }} />
            </Card>
          ) : (
            <>
              <input
                value={form.title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Post title"
                aria-label="Post title"
                maxLength={200}
                className="w-full rounded-xl border border-gray-200 bg-white px-5 py-4 text-2xl font-bold text-gray-900 placeholder:text-gray-300 focus:border-brand-400 focus:outline-none"
              />
              <RichTextEditor key={post?.id ?? 'new'} value={form.contentHtml} onChange={(html) => set('contentHtml', html)} />
            </>
          )}
        </div>

        <aside className="space-y-4">
          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-bold text-gray-900">Before publishing</h2>
            <ul className="space-y-1.5 text-sm">
              {checks.map((c) => (
                <li key={c.label} className={c.ok ? 'text-brand-700' : c.optional ? 'text-gray-400' : 'text-gray-500'}>
                  {c.ok ? <Check size={14} className="mr-1.5 inline" /> : <X size={14} className="mr-1.5 inline" />}
                  {c.label}
                </li>
              ))}
            </ul>
            {post?.publishedAt && <p className="text-xs text-gray-500">First published {formatDateTime(post.publishedAt)}</p>}
            {published && (
              <Button variant="ghost" size="sm" className="w-full" disabled={run.isPending} onClick={() => run.mutate('unpublish')}>
                Move back to drafts
              </Button>
            )}
          </Card>

          <Card className="space-y-4 p-5">
            <Field label="Summary" required>
              <textarea
                value={form.excerpt}
                onChange={(e) => set('excerpt', e.target.value.slice(0, EXCERPT_MAX))}
                rows={4}
                placeholder="One or two sentences. Shown on the blog page and in Google results."
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-brand-400 focus:outline-none"
              />
              <span className="mt-1 block text-right text-xs text-gray-400">
                {form.excerpt.length}/{EXCERPT_MAX}
              </span>
            </Field>

            <div>
              <span className="mb-1.5 block text-sm font-semibold text-gray-700">Cover image</span>
              {form.coverImageUrl ? (
                <div className="space-y-2">
                  <img src={form.coverImageUrl} alt="" className="aspect-[1200/630] w-full rounded-lg object-cover" />
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" type="button" loading={coverUploading} onClick={() => coverInput.current?.click()}>
                      Replace
                    </Button>
                    <Button variant="ghost" size="sm" type="button" onClick={() => set('coverImageUrl', null)}>
                      Remove
                    </Button>
                  </div>
                  <Field label="Describe the cover image">
                    <Input value={form.coverImageAlt} maxLength={200} onChange={(e) => set('coverImageAlt', e.target.value)} placeholder="e.g. Neighbours at a weekend market" />
                  </Field>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => coverInput.current?.click()}
                  disabled={coverUploading}
                  className="flex aspect-[1200/630] w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-200 text-sm text-gray-500 hover:border-brand-300 hover:text-brand-600"
                >
                  <ImagePlus size={22} />
                  {coverUploading ? 'Uploading…' : 'Add a cover image (1200 × 630 works best)'}
                </button>
              )}
              <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => uploadCover(e.target.files?.[0])} />
            </div>

            <Field label="Tags">
              <Input value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder="Community, Tips, News (comma-separated)" />
            </Field>

            <Field label="Link">
              <div className="flex items-center rounded-lg border border-gray-200 focus-within:border-brand-400">
                <span className="pl-3 text-xs text-gray-400">/blog/</span>
                <input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                  }}
                  onBlur={() => set('slug', slugify(form.slug))}
                  className="h-10 w-full rounded-lg px-1 text-sm focus:outline-none"
                  aria-label="Link"
                />
              </div>
              {published && saved.slug !== form.slug && <span className="mt-1 block text-xs text-amber-600">Changing the link breaks links already shared.</span>}
            </Field>

            <Field label="Author name">
              <Input value={form.authorName} onChange={(e) => set('authorName', e.target.value)} placeholder="Defaults to your admin name" maxLength={120} />
            </Field>
          </Card>

          {id && (
            <Button variant="ghost" size="sm" className="w-full text-red-600 hover:bg-red-50" onClick={() => setConfirmDelete(true)}>
              Delete post
            </Button>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this post?"
        message={published ? 'It is live on the website. Deleting removes it for good; to hide it instead, move it back to drafts.' : 'This draft is removed for good.'}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        error={remove.error ? apiError(remove.error) : null}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
