import { api, type ApiResponse } from '@/lib/api';

/** Where published posts appear (the public website). */
export const WEBSITE_URL = import.meta.env.VITE_WEBSITE_URL ?? 'https://linklocal.in';

export type BlogStatus = 'draft' | 'published';

export interface BlogPostRow {
  id: number;
  slug: string;
  title: string;
  status: BlogStatus;
  publishedAt: string | null;
  updatedAt: string;
  authorName: string;
  coverImageUrl: string | null;
  tags: string[];
}

export interface BlogPost extends BlogPostRow {
  /** On publish / unpublish / saving a live post: whether linklocal.in is rebuilding on its own. */
  websiteRebuild?: boolean;
  excerpt: string;
  contentHtml: string;
  coverImageAlt: string | null;
  createdAt: string;
}

export interface BlogPostInput {
  title: string;
  slug?: string;
  excerpt?: string;
  contentHtml?: string;
  coverImageUrl?: string | null;
  coverImageAlt?: string | null;
  tags?: string[];
  authorName?: string;
}

export const blogApi = {
  list: async (params: { page: number; status?: BlogStatus; q?: string }) =>
    (await api.get<ApiResponse<BlogPostRow[]>>('/admin/blog-posts', { params })).data,
  get: async (id: number) => (await api.get<ApiResponse<BlogPost>>(`/admin/blog-posts/${id}`)).data.data,
  create: async (body: BlogPostInput) => (await api.post<ApiResponse<BlogPost>>('/admin/blog-posts', body)).data.data,
  update: async (id: number, body: Partial<BlogPostInput>) =>
    (await api.patch<ApiResponse<BlogPost>>(`/admin/blog-posts/${id}`, body)).data.data,
  publish: async (id: number) => (await api.post<ApiResponse<BlogPost>>(`/admin/blog-posts/${id}/publish`)).data.data,
  unpublish: async (id: number) => (await api.post<ApiResponse<BlogPost>>(`/admin/blog-posts/${id}/unpublish`)).data.data,
  remove: async (id: number) => api.delete(`/admin/blog-posts/${id}`),
  uploadImage: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return (await api.post<ApiResponse<{ url: string }>>('/admin/blog-posts/uploads', form)).data.data.url;
  },
};

/** "Hello, World!" → "hello-world" (the server makes it unique). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150);
}
