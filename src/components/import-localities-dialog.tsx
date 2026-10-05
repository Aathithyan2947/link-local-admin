import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { api, apiError, type ApiResponse } from '@/lib/api';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';

interface ImportFormat {
  columns: { header: string; required: boolean; note: string; aliases: string[] }[];
  sampleRows: Record<string, string | number>[];
}

interface ImportResult {
  created: number;
  skipped: number;
  /** One line per skipped row ("Row 4: Unknown city …"), capped by the backend. */
  errors: string[];
}

/**
 * "Upload Excel Sheet": shows the columns the importer reads with sample rows, offers the
 * sample as an .xlsx to fill in, then uploads the chosen file and reports what was
 * imported and why any row was skipped.
 */
export function ImportLocalitiesDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const { data: format } = useQuery({
    queryKey: ['address-import-format'],
    queryFn: async () => (await api.get<ApiResponse<ImportFormat>>('/addresses/admin/import/format')).data.data,
    enabled: open,
    staleTime: Infinity,
  });

  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return api.post<ApiResponse<ImportResult>>('/addresses/admin/import', body);
    },
    onMutate: () => {
      setResult(null);
      setError(null);
    },
    onSuccess: (res) => {
      setResult(res.data.data);
      if (res.data.data.created) onImported();
    },
    onError: (err) => setError(apiError(err)),
  });

  async function downloadSample() {
    setDownloading(true);
    setError(null);
    try {
      const res = await api.get<Blob>('/addresses/admin/import/template', { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'address-master-sample.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setDownloading(false);
    }
  }

  function close() {
    setResult(null);
    setError(null);
    onClose();
  }

  const headers = format?.columns.map((c) => c.header) ?? [];
  const hiddenErrors = result ? result.skipped - result.errors.length : 0;

  return (
    <Modal open={open} onClose={close} title="Upload Excel Sheet" className="max-w-4xl">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload.mutate(file);
          e.target.value = '';
        }}
      />
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Upload an .xlsx, .xls or .csv file. The first sheet is read and its first row must be these column
          headers. Each row becomes an approved locality.
        </p>

        {format && (
          <>
            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    {format.columns.map((c) => (
                      <th key={c.header} className="whitespace-nowrap px-3 py-2 font-semibold">
                        {c.header}
                        {c.required && <span className="text-red-500"> *</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {format.sampleRows.map((row, i) => (
                    <tr key={i} className="border-t border-gray-100 text-gray-700">
                      {headers.map((h) => (
                        <td key={h} className="whitespace-nowrap px-3 py-2">
                          {row[h] === '' || row[h] == null ? <span className="text-gray-300">—</span> : row[h]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-gray-500">
              {format.columns
                .filter((c) => c.note)
                .map((c) => (
                  <li key={c.header}>
                    <span className="font-semibold text-gray-700">{c.header}:</span> {c.note}
                  </li>
                ))}
              <li>Rows already in the Address Master, or repeated in the sheet, are skipped.</li>
            </ul>
          </>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</div>
        )}

        {result && (
          <div className="rounded-xl border border-gray-200 px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-semibold text-gray-900">
              <FileSpreadsheet className="h-4 w-4 text-brand-600" />
              Imported {result.created} {result.created === 1 ? 'locality' : 'localities'}
              {result.skipped > 0 && `, skipped ${result.skipped}`}.
            </p>
            {result.errors.length > 0 && (
              <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-xs text-red-600">
                {result.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
                {hiddenErrors > 0 && <li className="text-gray-500">…and {hiddenErrors} more skipped rows.</li>}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="outline" onClick={downloadSample} loading={downloading}>
            <Download className="h-4 w-4" /> Download sample (.xlsx)
          </Button>
          <Button onClick={() => fileRef.current?.click()} loading={upload.isPending}>
            <Upload className="h-4 w-4" /> {result ? 'Upload another file' : 'Choose file'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
