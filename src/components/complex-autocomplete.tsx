import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Loader2, MapPin } from 'lucide-react';
import { api, type ApiResponse } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

/** An Address Master row, as the admin list returns it. */
export interface MasterMatch {
  id: number;
  complex: string | null;
  lane1: string | null;
  lane2: string | null;
  area: string | null;
  suburb: string | null;
  city: string;
}

interface PlaceSuggestion {
  placeId: string;
  primaryText: string;
  secondaryText: string | null;
}

/** What `/geo/place` resolves a picked suggestion to. */
export interface PlaceAddress {
  latitude: number;
  longitude: number;
  lane1: string | null;
  area: string | null;
  suburb: string | null;
  pincode: string | null;
}

type Option<T> =
  | { kind: 'master'; key: string; row: T }
  | { kind: 'place'; key: string; place: PlaceSuggestion };

const MIN_CHARS = 3; // the backend's autocomplete minimum

/**
 * The Complex / Building field of the Add/Edit locality form. Typing searches the city's
 * existing Address Master entries (so the admin sees a duplicate before creating it) and
 * Google places. Picking a place hands its name + resolved address to `onPickPlace`;
 * picking an existing entry hands that row to `onPickMaster`. Free typing still works —
 * with no match, or Google unavailable, the field is just a text box.
 */
export function ComplexAutocomplete<T extends MasterMatch>({
  value,
  onChange,
  cityId,
  excludeId,
  maxLength,
  onPickPlace,
  onPickMaster,
}: {
  value: string;
  onChange: (value: string) => void;
  cityId?: number;
  /** The entry being edited, left out of the "already in master" matches. */
  excludeId?: number;
  maxLength: number;
  onPickPlace: (name: string, place: PlaceAddress | null) => void;
  onPickMaster: (row: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [resolving, setResolving] = useState(false);
  const [term, setTerm] = useState('');
  // Groups the keystrokes and the final details call into one billed Google session.
  const session = useRef<string>(crypto.randomUUID());
  const boxRef = useRef<HTMLDivElement>(null);

  // Debounce typing so each keystroke doesn't hit Google.
  useEffect(() => {
    const t = setTimeout(() => setTerm(value.trim()), 300);
    return () => clearTimeout(t);
  }, [value]);

  const enabled = open && !!cityId && term.length >= MIN_CHARS;

  const master = useQuery({
    queryKey: ['complex-master-matches', cityId, term],
    queryFn: async () =>
      (
        await api.get<ApiResponse<T[]>>('/addresses/admin/master', {
          params: { q: term, cityId, pageSize: 5 },
        })
      ).data.data,
    enabled,
    staleTime: 30_000,
  });

  const places = useQuery({
    queryKey: ['complex-place-matches', cityId, term],
    queryFn: async () =>
      (
        await api.get<ApiResponse<PlaceSuggestion[]>>('/geo/autocomplete', {
          params: { q: term, cityId, sessionToken: session.current },
        })
      ).data.data,
    enabled,
    staleTime: 60_000,
  });

  const options: Option<T>[] = enabled
    ? [
        ...(master.data ?? [])
          .filter((r) => r.id !== excludeId)
          .map((row) => ({ kind: 'master' as const, key: `m${row.id}`, row })),
        ...(places.data ?? []).map((place) => ({ kind: 'place' as const, key: `p${place.placeId}`, place })),
      ]
    : [];
  const loading = enabled && (master.isFetching || places.isFetching);

  useEffect(() => setActive(-1), [term, cityId]);

  // Close when clicking anywhere outside the field and its list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function pick(opt: Option<T>) {
    setOpen(false);
    if (opt.kind === 'master') {
      onPickMaster(opt.row);
      return;
    }
    const name = opt.place.primaryText;
    onChange(name);
    setResolving(true);
    try {
      const res = await api.get<ApiResponse<PlaceAddress | null>>('/geo/place', {
        params: { placeId: opt.place.placeId, sessionToken: session.current },
      });
      onPickPlace(name, res.data.data);
    } catch {
      onPickPlace(name, null);
    } finally {
      setResolving(false);
      session.current = crypto.randomUUID(); // the details call closed the session
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || !options.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault(); // pick, don't submit the form
      pick(options[active]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    }
  }

  const masterLabel = (r: MasterMatch) =>
    [r.lane1, r.lane2, r.area, r.suburb, r.city].filter(Boolean).join(', ');
  const showList = enabled && (options.length > 0 || loading || master.isSuccess);
  const firstPlace = options.findIndex((o) => o.kind === 'place');

  return (
    <div ref={boxRef} className="relative">
      <Input
        value={value}
        maxLength={maxLength}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={cityId ? 'Search a complex, or type its name' : 'Select a city first to search'}
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        className={resolving ? 'pr-10' : undefined}
      />
      {resolving && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-gray-400" />}
      {showList && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg"
        >
          {options.map((opt, i) => (
            <div key={opt.key}>
              {i === 0 && opt.kind === 'master' && (
                <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-amber-600">
                  Already in Address Master
                </div>
              )}
              {i === firstPlace && (
                <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Places
                </div>
              )}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()} // keep focus in the input
                onClick={() => pick(opt)}
                className={cn(
                  'flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm',
                  i === active ? 'bg-brand-50' : 'hover:bg-gray-50',
                )}
              >
                {opt.kind === 'master' ? (
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                ) : (
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-medium text-gray-900">
                    {opt.kind === 'master' ? opt.row.complex || masterLabel(opt.row) : opt.place.primaryText}
                  </span>
                  <span className="block truncate text-xs text-gray-500">
                    {opt.kind === 'master'
                      ? `${masterLabel(opt.row)} · open to edit`
                      : opt.place.secondaryText}
                  </span>
                </span>
              </button>
            </div>
          ))}
          {loading && !options.length && (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Searching…
            </div>
          )}
          {!loading && !options.length && (
            <div className="px-3 py-2 text-sm text-gray-500">No matches — keep typing to enter it by hand.</div>
          )}
        </div>
      )}
    </div>
  );
}
