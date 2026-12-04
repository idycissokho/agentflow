import { useRef, useState, type ChangeEvent } from 'react'

import { ApiError } from '@/api/client'
import { useUploadWorkbook, useWorkbooks } from '@/api/queries'
import { Icons } from '@/lib/icons'

const size = (bytes: number) =>
  bytes < 1024 ? `${String(bytes)} o` : `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} Ko`

type Notice = { kind: 'ok' | 'error'; text: string } | null

/** Workbooks of the Excel block's folder, and upload of a new one from the computer. */
export function WorkbookUploader({ root }: { root: string }) {
  const workbooks = useWorkbooks(root)
  const upload = useUploadWorkbook()
  const input = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState<Notice>(null)

  const send = async (file: File, overwrite: boolean): Promise<void> => {
    try {
      const saved = await upload.mutateAsync({ root, file, overwrite })
      setNotice({
        kind: 'ok',
        text: `${saved.nom} ${saved.remplace ? 'remplacé' : 'ajouté'} : l'agent peut l'utiliser.`,
      })
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && !overwrite) {
        if (window.confirm(`${e.message}\n\nRemplacer le classeur existant ?`)) {
          await send(file, true)
        }
        return
      }
      setNotice({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void send(file, false)
  }

  const files = workbooks.data?.classeurs ?? []

  return (
    <section
      aria-label="Classeurs du dossier"
      className="space-y-2 rounded-md border border-mist-200 p-3"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-700">Classeurs du dossier « {root} »</h3>
        <span className="text-[11px] text-slate-500">{files.length}</span>
      </div>
      {workbooks.isError ? (
        <p className="text-xs text-rose-600">{workbooks.error.message}</p>
      ) : files.length === 0 ? (
        <p className="text-xs text-slate-500">Aucun classeur pour l'instant : téléversez-en un.</p>
      ) : (
        <ul className="max-h-36 space-y-1 overflow-y-auto">
          {files.map((f) => (
            <li key={f.nom} className="flex items-center gap-2 text-xs">
              <Icons.sheet size={14} className="shrink-0 text-leaf-600" />
              <span className="min-w-0 flex-1 truncate font-mono text-slate-800" title={f.nom}>
                {f.nom}
              </span>
              <span className="shrink-0 text-slate-500">{size(f.taille)}</span>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={upload.isPending || workbooks.isError}
        className="af-btn w-full justify-center"
      >
        {upload.isPending ? (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-leaf-200 border-t-leaf-600" />
        ) : (
          <Icons.upload size={15} />
        )}
        Téléverser un classeur (.xlsx)
      </button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        aria-label="Classeur Excel à téléverser"
        onChange={onPick}
      />
      {notice ? (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs ${notice.kind === 'error' ? 'text-rose-600' : 'text-leaf-700'}`}
        >
          {notice.text}
        </p>
      ) : null}
    </section>
  )
}
