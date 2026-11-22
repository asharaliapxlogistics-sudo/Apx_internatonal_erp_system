import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Inbox,
  Loader2,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import LoadState from '../../../components/LoadState'
import { useCustomerFilter } from '../../../context/CustomerFilter'
import { useDialog } from '../../../context/Dialog'
import { useApi } from '../../../hooks/useApi'
import { IMPORT_FIRST_DAY, commitImport, deleteImported, exportImported, listImported, previewImport } from '../../../lib/awb'

const COLUMNS = ['Date', 'Tracking no.', 'Shipper', 'Weight (kg)', 'Country', 'Consignee', 'Nature (WPX/DOX)', 'Service']
const field =
  'rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:ring-4 focus:ring-brand-100 focus:outline-none'

// Local date as YYYY-MM-DD (the value format of <input type="date">).
const localDay = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const shortDay = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' })

// Read a sheet, check its rows, then save the good rows as AWBs.
function Uploader({ onImported, onClose }) {
  const inputRef = useRef(null)
  const [preview, setPreview] = useState(null) // { fileName, rows }
  const [result, setResult] = useState(null) // { created, skipped }
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  async function readFile(file) {
    if (!file) return
    setError('')
    setResult(null)
    setPreview(null)
    setBusy('Reading file…')
    try {
      setPreview(await previewImport(file))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function save() {
    const ready = preview.rows.filter((r) => r.errors.length === 0)
    setError('')
    setBusy(`Saving ${ready.length} AWBs…`)
    try {
      setResult(await commitImport(preview.fileName, ready))
      setPreview(null)
      onImported(ready[0]?.date, preview.fileName)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const rows = preview?.rows ?? []
  const ready = rows.filter((r) => r.errors.length === 0)
  const withErrors = rows.length - ready.length
  const withWarnings = ready.filter((r) => r.warnings.length).length
  const manySheets = new Set(rows.map((r) => r.sheet)).size > 1

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-ink-900">Upload Excel</p>
          <p className="text-sm text-slate-500">Nothing is saved until you check the rows and press Import.</p>
        </div>
        <button onClick={onClose} aria-label="Close upload" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink-900">
          <X size={18} />
        </button>
      </div>

      {!preview && (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            readFile(e.dataTransfer.files[0])
          }}
          className={`flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300'
          }`}
        >
          {busy ? <Loader2 size={32} className="animate-spin text-brand-500" /> : <FileSpreadsheet size={32} className="text-slate-300" />}
          <p className="mt-3 font-semibold text-ink-900">{busy || 'Drop the Excel file here'}</p>
          <p className="mt-1 text-xs text-slate-500">.xlsx only · dates from July 2026</p>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => readFile(e.target.files[0])}
          />
          <button
            onClick={() => inputRef.current?.click()}
            disabled={!!busy}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-500/25 hover:bg-accent-600 disabled:opacity-50"
          >
            <FileUp size={18} /> Choose file
          </button>
        </div>
      )}

      {!preview && (
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer font-semibold text-ink-900">Sheet layout</summary>
          <p className="mt-2">Columns A to H, in this order (a heading row is optional):</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {COLUMNS.map((c, i) => (
              <span key={c} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-ink-900">
                {String.fromCharCode(65 + i)}: {c}
              </span>
            ))}
          </div>
          <p className="mt-2">
            The shipper is matched to a customer account by name. Format the tracking column as <b>Text</b> in Excel
            before typing: longer numbers stored as numbers are rounded (they show as 9.20559E+21) and cannot be recovered.
          </p>
        </details>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-accent-600">
          {error}
        </p>
      )}

      {result && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-emerald-800">
            <CheckCircle2 size={18} /> {result.created.length} AWBs created
            {result.created.length > 0 && ` (${result.created[0]} to ${result.created[result.created.length - 1]})`}
          </p>
          {result.skipped.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-6 text-accent-600">
              {result.skipped.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {preview && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p className="font-semibold text-ink-900">{preview.fileName}</p>
              <p className="text-slate-500">
                {rows.length} rows: <span className="font-semibold text-emerald-700">{ready.length} ready</span>
                {withWarnings > 0 && <span className="text-amber-700">, {withWarnings} with notes</span>}
                {withErrors > 0 && <span className="text-accent-600">, {withErrors} will be skipped</span>}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setPreview(null)}
                disabled={!!busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 hover:bg-slate-100"
              >
                <X size={16} /> Cancel
              </button>
              <button
                onClick={save}
                disabled={!!busy || ready.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-500/25 hover:bg-accent-600 disabled:opacity-50"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />} Import {ready.length} AWBs
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-3">Row</th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Tracking</th>
                  <th className="px-3 py-3">Shipper</th>
                  <th className="px-3 py-3 text-right">Kg</th>
                  <th className="px-3 py-3">Country</th>
                  <th className="px-3 py-3">Consignee</th>
                  <th className="px-3 py-3">Nature</th>
                  <th className="px-3 py-3">Service</th>
                  <th className="px-3 py-3">Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const bad = r.errors.length > 0
                  return (
                    <tr key={`${r.sheet}-${r.row}`} className={bad ? 'bg-red-50/60' : r.warnings.length ? 'bg-amber-50/50' : ''}>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-400">
                        {manySheets ? `${r.sheet} ` : ''}
                        {r.row}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{shortDay(new Date(`${r.date}T00:00:00`))}</td>
                      <td className="px-3 py-2 font-mono text-xs">{r.tracking || <span className="text-slate-400">—</span>}</td>
                      <td className="px-3 py-2">
                        {r.shipper}
                        {r.customerId && <span className="block text-xs text-emerald-700">Account matched</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.weight ?? '—'}</td>
                      <td className="px-3 py-2">{r.country}</td>
                      <td className="px-3 py-2 font-semibold text-ink-900">{r.consignee}</td>
                      <td className="px-3 py-2">{r.nature}</td>
                      <td className="px-3 py-2">{r.service}</td>
                      <td className="min-w-56 px-3 py-2 text-xs">
                        {r.errors.map((m) => (
                          <p key={m} className="flex gap-1 text-accent-600">
                            <XCircle size={14} className="mt-px shrink-0" /> {m}
                          </p>
                        ))}
                        {r.warnings.map((m) => (
                          <p key={m} className="flex gap-1 text-amber-700">
                            <AlertTriangle size={14} className="mt-px shrink-0" /> {m}
                          </p>
                        ))}
                        {!bad && !r.warnings.length && (
                          <p className="flex gap-1 text-emerald-700">
                            <CheckCircle2 size={14} className="mt-px shrink-0" /> Ready
                          </p>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

const kgOf = (awbs) => Number(awbs.reduce((sum, a) => sum + (Number(a.actualWeight) || 0), 0).toFixed(3))

// Download name for a sheet: the name it was imported under.
const xlsxName = (file) => (/\.xlsx$/i.test(file) ? file : `${file.replace(/\.xlsm$/i, '')}.xlsx`)

// One imported sheet: its file name, totals and shipments. Rows found by the search are highlighted.
function SheetCard({ file, awbs, hits, focused, onExport, exporting, onDelete, deleting }) {
  const ref = useRef(null)
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [focused])

  const action = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold disabled:opacity-50'
  return (
    <div
      ref={ref}
      className={`scroll-mt-24 overflow-hidden rounded-2xl border bg-white ${
        focused ? 'border-brand-500 ring-4 ring-brand-100' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 bg-slate-50 px-4 py-3">
        <p className="flex min-w-0 items-center gap-2 font-bold text-ink-900">
          <FileSpreadsheet size={18} className="shrink-0 text-emerald-600" />
          <span className="truncate">{file}</span>
        </p>
        <p className="text-sm text-slate-500">
          <b className="text-ink-900">{awbs.length}</b> {awbs.length === 1 ? 'shipment' : 'shipments'} ·{' '}
          <b className="text-ink-900">{kgOf(awbs)}</b> kg
        </p>
        <div className="ml-auto flex gap-1">
          <button onClick={onExport} disabled={exporting} className={`${action} text-ink-900 hover:bg-slate-200/60`}>
            {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Export
          </button>
          <button onClick={onDelete} disabled={deleting} className={`${action} text-accent-600 hover:bg-red-50`}>
            {deleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />} Delete
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs font-semibold text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2.5">#</th>
              <th className="px-4 py-2.5">AWB #</th>
              <th className="px-4 py-2.5">Tracking</th>
              <th className="px-4 py-2.5">Shipper</th>
              <th className="px-4 py-2.5">Consignee</th>
              <th className="px-4 py-2.5">Country</th>
              <th className="px-4 py-2.5">Nature</th>
              <th className="px-4 py-2.5">Service</th>
              <th className="px-4 py-2.5 text-right">Kg</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {awbs.map((a, i) => (
              <tr
                key={a.number}
                className={`${hits.has(a.number) ? 'bg-amber-100 hover:bg-amber-200/70' : 'hover:bg-slate-50'} ${
                  a.status === 'Void' ? 'opacity-50' : ''
                }`}
              >
                <td className="px-4 py-2.5 text-slate-400">{i + 1}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <Link to={`/admin/awb/${a.number}`} className="font-bold text-brand-500 hover:text-accent-500">
                    {a.number}
                  </Link>
                  {a.status === 'Void' && <span className="ml-1.5 text-xs font-semibold text-accent-600">Void</span>}
                </td>
                <td className="px-4 py-2.5 font-mono text-xs">{a.carrierTracking || <span className="text-slate-400">—</span>}</td>
                <td className="px-4 py-2.5">{a.shipper.name}</td>
                <td className="px-4 py-2.5 font-semibold text-ink-900">{a.consignee.name}</td>
                <td className="px-4 py-2.5">{a.consignee.country}</td>
                <td className="px-4 py-2.5">{a.nature}</td>
                <td className="px-4 py-2.5">{a.service || <span className="text-slate-400">—</span>}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{a.actualWeight}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const noHits = () => Promise.resolve(null)

// Pick a date to see every sheet imported for it. A search finds the sheet and opens it on its date.
export default function AwbImport() {
  const { customerId } = useCustomerFilter()
  const [today] = useState(() => localDay(new Date()))
  const [day, setDay] = useState(today)
  const [focus, setFocusState] = useState(null) // { day, file } of the sheet the search opened
  const [showAll, setShowAll] = useState(false) // while searching: every sheet of the date, not just the selected one
  const setFocus = (f) => {
    setFocusState(f)
    setShowAll(false)
  }
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('') // search sent to the server, a moment after typing stops
  const [uploading, setUploading] = useState(false)
  const [exportingFile, setExportingFile] = useState(null) // file name, or '' for the whole day
  const [actionError, setActionError] = useState('')
  const [deletingFile, setDeletingFile] = useState('')
  const { confirm } = useDialog()

  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])

  const { data, error, loading, reload } = useApi(() => listImported({ from: day, to: day, customerId }), [day, customerId])
  const hitsApi = useApi(() => (q ? listImported({ q, customerId }) : noHits()), [q, customerId])
  const hitList = q ? (hitsApi.data ?? null) : null

  // Where the search found matches: one entry per sheet and date, newest first.
  const found = []
  for (const a of hitList ?? []) {
    const d = localDay(new Date(a.createdAt))
    let f = found.find((x) => x.day === d && x.file === a.importFile)
    if (!f) found.push((f = { day: d, file: a.importFile, count: 0 }))
    f.count += 1
  }
  const hits = new Set((hitList ?? []).map((a) => a.number))

  // A new search result opens its newest sheet on that sheet's date.
  useEffect(() => {
    if (!hitsApi.data?.length) return
    const a = hitsApi.data[0]
    const d = localDay(new Date(a.createdAt))
    setDay(d)
    setFocus({ day: d, file: a.importFile })
  }, [hitsApi.data])

  function openFound(f) {
    setDay(f.day)
    setFocus({ day: f.day, file: f.file })
  }

  const list = data ?? []
  // Sheets in the order they were imported (oldest first), rows in sheet order.
  const sheets = []
  for (const a of [...list].reverse()) {
    let sheet = sheets.find((s) => s.file === a.importFile)
    if (!sheet) sheets.push((sheet = { file: a.importFile, awbs: [] }))
    sheet.awbs.push(a)
  }
  // While searching, the sheet the search opened is "selected": shown on its own with Export / Delete.
  const selected = q && focus && focus.day === day ? (sheets.find((s) => s.file === focus.file) ?? null) : null
  const visibleSheets = selected && !showAll ? [selected] : sheets
  const dayLabel = new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  // `file` = one sheet, saved under its imported name; none = the whole day (one tab per sheet).
  async function handleExport(file) {
    setExportingFile(file ?? '')
    setActionError('')
    try {
      const only = file ?? (sheets.length === 1 ? sheets[0].file : null)
      await exportImported(
        { from: day, to: day, customerId, file: file ?? undefined },
        only ? xlsxName(only) : `imported-shipments-${day}.xlsx`,
      )
    } catch (err) {
      setActionError(err.message)
    } finally {
      setExportingFile(null)
    }
  }

  async function handleDelete(sheet) {
    const ok = await confirm({
      title: `Delete sheet "${sheet.file}"?`,
      message: `${sheet.awbs.length} imported AWBs (${sheet.awbs[0].number} to ${sheet.awbs[sheet.awbs.length - 1].number}) and their tracking history will be removed permanently. This cannot be undone.`,
      confirmText: 'Delete',
      danger: true,
    })
    if (!ok) return
    setActionError('')
    setDeletingFile(sheet.file)
    try {
      await deleteImported(sheet.awbs.map((a) => a.number))
      setFocus(null)
      await reload()
      if (q) hitsApi.reload()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setDeletingFile('')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-ink-900">Import Files</h1>
          <p className="mt-1 text-sm text-slate-500">Shipments imported from Excel. Each row is saved as an Air Waybill.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleExport()}
            disabled={exportingFile !== null || list.length === 0}
            title={list.length === 0 ? 'Nothing to export for this date' : 'Download every sheet of this date as Excel'}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 hover:bg-slate-100 disabled:opacity-40"
          >
            {exportingFile === '' ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />} Export Excel
          </button>
          {!uploading && (
            <button
              onClick={() => setUploading(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-500/25 hover:bg-accent-600"
            >
              <FileUp size={18} /> Upload Excel
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-accent-600">
          {actionError}
        </p>
      )}

      {uploading && (
        <Uploader
          onImported={(sheetDay, fileName) => {
            // Open the imported sheet on its date so it shows below.
            setQuery('')
            setFocus(sheetDay ? { day: sheetDay, file: fileName } : null)
            if (sheetDay && sheetDay !== day) setDay(sheetDay)
            else reload()
          }}
          onClose={() => setUploading(false)}
        />
      )}

      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="text-xs font-semibold text-slate-500">
            Date
            <input
              type="date"
              value={day}
              min={IMPORT_FIRST_DAY}
              max={today}
              onChange={(e) => {
                if (!e.target.value) return
                setDay(e.target.value < IMPORT_FIRST_DAY ? IMPORT_FIRST_DAY : e.target.value)
                setFocus(null)
              }}
              className={`${field} mt-1 block`}
            />
          </label>
          <label className="relative min-w-0 flex-1 sm:max-w-md">
            <span className="sr-only">Search</span>
            <Search size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tracking, AWB, shipper, consignee, file…"
              className={`${field} w-full pr-10 pl-11`}
            />
            {query && (
              <button
                onClick={() => {
                  setQuery('')
                  setFocus(null)
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-ink-900"
              >
                <X size={16} />
              </button>
            )}
          </label>
        </div>

        {q && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {hitsApi.loading && !hitList ? (
              <span className="flex items-center gap-1.5 text-slate-500">
                <Loader2 size={15} className="animate-spin" /> Searching…
              </span>
            ) : hitsApi.error ? (
              <span className="text-accent-600">{hitsApi.error.message}</span>
            ) : found.length === 0 ? (
              <span className="text-slate-500">
                No imported shipment matches <b className="text-ink-900">{q}</b>.
              </span>
            ) : (
              <>
                <span className="text-slate-500">
                  <b className="text-ink-900">{q}</b> found in:
                </span>
                {found.map((f) => {
                  const active = !!focus && focus.day === f.day && focus.file === f.file && day === f.day
                  return (
                    <button
                      key={`${f.day}|${f.file}`}
                      onClick={() => openFound(f)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
                        active
                          ? 'border-brand-500 bg-brand-50 text-brand-600'
                          : 'border-slate-300 bg-white text-ink-900 hover:bg-slate-100'
                      }`}
                    >
                      <FileSpreadsheet size={14} /> {f.file} · {shortDay(new Date(`${f.day}T00:00:00`))}
                      <span className="rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800">{f.count}</span>
                    </button>
                  )
                })}
              </>
            )}
          </div>
        )}

        {selected && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-500 bg-brand-50 px-4 py-3">
            <FileSpreadsheet size={22} className="shrink-0 text-emerald-600" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-brand-600 uppercase">Selected sheet</p>
              <p className="truncate font-bold text-ink-900">{selected.file}</p>
              <p className="text-sm text-slate-600">
                {shortDay(new Date(`${day}T00:00:00`))} · {selected.awbs.length}{' '}
                {selected.awbs.length === 1 ? 'shipment' : 'shipments'} · {kgOf(selected.awbs)} kg
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleExport(selected.file)}
                disabled={exportingFile === selected.file}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-ink-900 hover:bg-slate-100 disabled:opacity-50"
              >
                {exportingFile === selected.file ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Export
              </button>
              <button
                onClick={() => handleDelete(selected)}
                disabled={deletingFile === selected.file}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent-600 disabled:opacity-50"
              >
                {deletingFile === selected.file ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Delete sheet
              </button>
            </div>
          </div>
        )}
      </div>

      {data === undefined ? (
        <LoadState error={error} onRetry={reload} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
            <span className="font-semibold text-ink-900">{dayLabel}</span>
            <span>
              <b className="text-ink-900">{sheets.length}</b> {sheets.length === 1 ? 'sheet' : 'sheets'}
            </span>
            <span>
              <b className="text-ink-900">{list.length}</b> {list.length === 1 ? 'shipment' : 'shipments'}
            </span>
            <span>
              <b className="text-ink-900">{kgOf(list)}</b> kg
            </span>
            {loading && <Loader2 size={15} className="animate-spin" />}
            {error && <span className="text-accent-600">{error.message}</span>}
          </div>

          {sheets.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
              <Inbox size={36} className="text-slate-300" />
              <p className="mt-4 font-semibold text-ink-900">No sheets imported for this date</p>
              {!uploading && (
                <button onClick={() => setUploading(true)} className="mt-2 text-sm font-semibold text-brand-500 hover:text-accent-500">
                  Upload an Excel file
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {selected && sheets.length > 1 && (
                <button
                  onClick={() => setShowAll((v) => !v)}
                  className="text-sm font-semibold text-brand-500 hover:text-accent-500"
                >
                  {showAll ? 'Show only the selected sheet' : `Show all ${sheets.length} sheets of this date`}
                </button>
              )}
              {visibleSheets.map((s) => (
                <SheetCard
                  key={s.file}
                  file={s.file}
                  awbs={s.awbs}
                  hits={hits}
                  focused={!!focus && focus.day === day && focus.file === s.file}
                  exporting={exportingFile === s.file}
                  onExport={() => handleExport(s.file)}
                  deleting={deletingFile === s.file}
                  onDelete={() => handleDelete(s)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
