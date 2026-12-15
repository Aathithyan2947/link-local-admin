import { useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiError } from '@/lib/api';
import { blogApi } from '@/lib/blog';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';

/**
 * The blog post editor: headings, bold/italic/underline/strike, lists, quotes, links, images
 * (uploaded to Cloudinary through the API) and dividers. Gives back HTML; the server cleans it.
 */
export function RichTextEditor({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
      Image,
      Placeholder.configure({ placeholder: 'Write your post… Use the toolbar for headings, lists, links and images.' }),
    ],
    content: value,
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
    editorProps: { attributes: { class: 'll-prose min-h-[420px] px-5 py-4 focus:outline-none', 'aria-label': 'Post content' } },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            h2: e.isActive('heading', { level: 2 }),
            h3: e.isActive('heading', { level: 3 }),
            p: e.isActive('paragraph'),
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            underline: e.isActive('underline'),
            strike: e.isActive('strike'),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            quote: e.isActive('blockquote'),
            link: e.isActive('link'),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [image, setImage] = useState<{ url: string; alt: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editor || !state) return null;
  const chain = () => editor.chain().focus();

  const openLink = () => {
    setLinkUrl((editor.getAttributes('link').href as string | undefined) ?? '');
    setLinkOpen(true);
  };
  const applyLink = () => {
    const href = linkUrl.trim();
    if (!href) chain().extendMarkRange('link').unsetLink().run();
    else chain().extendMarkRange('link').setLink({ href: /^(https?:|mailto:|\/)/.test(href) ? href : `https://${href}` }).run();
    setLinkOpen(false);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      setImage({ url: await blogApi.uploadImage(file), alt: '' });
    } catch (e) {
      setError(apiError(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const tools: { icon: LucideIcon; label: string; active?: boolean; disabled?: boolean; run: () => void }[][] = [
    [
      { icon: Pilcrow, label: 'Paragraph', active: state.p, run: () => chain().setParagraph().run() },
      { icon: Heading2, label: 'Heading', active: state.h2, run: () => chain().toggleHeading({ level: 2 }).run() },
      { icon: Heading3, label: 'Subheading', active: state.h3, run: () => chain().toggleHeading({ level: 3 }).run() },
    ],
    [
      { icon: Bold, label: 'Bold', active: state.bold, run: () => chain().toggleBold().run() },
      { icon: Italic, label: 'Italic', active: state.italic, run: () => chain().toggleItalic().run() },
      { icon: Underline, label: 'Underline', active: state.underline, run: () => chain().toggleUnderline().run() },
      { icon: Strikethrough, label: 'Strikethrough', active: state.strike, run: () => chain().toggleStrike().run() },
    ],
    [
      { icon: List, label: 'Bulleted list', active: state.bullet, run: () => chain().toggleBulletList().run() },
      { icon: ListOrdered, label: 'Numbered list', active: state.ordered, run: () => chain().toggleOrderedList().run() },
      { icon: Quote, label: 'Quote', active: state.quote, run: () => chain().toggleBlockquote().run() },
      { icon: Minus, label: 'Divider', run: () => chain().setHorizontalRule().run() },
    ],
    [
      { icon: Link2, label: 'Link', active: state.link, run: openLink },
      { icon: ImagePlus, label: uploading ? 'Uploading…' : 'Image', disabled: uploading, run: () => fileInput.current?.click() },
    ],
    [
      { icon: Undo2, label: 'Undo', disabled: !state.canUndo, run: () => chain().undo().run() },
      { icon: Redo2, label: 'Redo', disabled: !state.canRedo, run: () => chain().redo().run() },
    ],
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white focus-within:border-brand-400">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 border-b border-gray-100 bg-gray-50 px-2 py-1.5" role="toolbar" aria-label="Formatting">
        {tools.map((group, gi) => (
          <div key={gi} className={cn('flex items-center gap-0.5', gi > 0 && 'border-l border-gray-200 pl-1')}>
            {group.map((t) => (
              <button
                key={t.label}
                type="button"
                title={t.label}
                aria-label={t.label}
                aria-pressed={t.active}
                disabled={t.disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={t.run}
                className={cn(
                  'grid h-8 w-8 place-items-center rounded-md text-gray-600 hover:bg-white hover:text-gray-900 disabled:opacity-40',
                  t.active && 'bg-white text-brand-600 shadow-sm',
                )}
              >
                <t.icon size={16} />
              </button>
            ))}
          </div>
        ))}
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {error && <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}
      <EditorContent editor={editor} />

      <Modal open={linkOpen} title="Link" onClose={() => setLinkOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyLink();
          }}
          className="space-y-4"
        >
          <Field label="Web address">
            <Input autoFocus value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://… (leave empty to remove the link)" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setLinkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{linkUrl.trim() ? 'Apply' : 'Remove link'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!image} title="Add image" onClose={() => setImage(null)}>
        {image && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              chain().setImage({ src: image.url, alt: image.alt.trim() }).run();
              setImage(null);
            }}
            className="space-y-4"
          >
            <img src={image.url} alt="" className="max-h-56 w-full rounded-lg object-contain bg-gray-50" />
            <Field label="Describe the image" required>
              <Input autoFocus value={image.alt} onChange={(e) => setImage({ ...image, alt: e.target.value })} placeholder="e.g. Neighbours at a weekend market in Andheri" />
            </Field>
            <p className="text-xs text-gray-500">Read aloud by screen readers and used by Google Images.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setImage(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!image.alt.trim()}>
                Insert image
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
