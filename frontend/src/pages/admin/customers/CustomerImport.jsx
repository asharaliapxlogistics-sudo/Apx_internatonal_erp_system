import { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileUp, Loader2, X, XCircle } from 'lucide-react'
import { commitCustomerImport, downloadCustomerTemplate, previewCustomerImport } from '../../../lib/customers'

const HEADINGS = [
  'Customer Code', 'Type', 'Company Name *', 'Contact Person', 'Phone *', 'Email', 'Address', 'City *', 'Zip Code',
  'Country', 'NTN', 'STRN', 'CNIC', 'Notes',
]

// Read a customer sheet, check its rows, then save the good rows as customer accounts.
export default function CustomerImport({ onImported, onClose }) {
  const inputRef = useRef(null)
  const [preview, setPreview] = useState(null) // { fileName, columns, rows }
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
      setPreview(await previewCustomerImport(file))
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
    setBusy(`Saving ${ready.length} customers…`)
    try {
      setResult(await commitCustomerImport(preview.fileName, ready))
      setPreview(null)
      onImported()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function template() {
    setError('')
    try {
      await downloadCustomerTemplate()
    } catch (err) {
      setError(err.message)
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
          <p className="font-bold text-ink-900">Import customers from Excel</p>
          <p className="text-sm text-slate-500">Nothing is saved until you check the rows and press Import.</p>
        </div>
        <button onClick={onClose} aria-label="Close import" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink-900">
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
          <p className="mt-3 font-semibold text-ink-900">{busy || 'Drop the customer Excel file here'}</p>
          <p className="mt-1 text-xs text-slate-500">.xlsx only · first row = headings</p>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => readFile(e.target.files[0])}
          />
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              onClick={() => inputRef.current?.click()}
              disabled={!!busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-500/25 hover:bg-accent-600 disabled:opacity-50"
            >
              <FileUp size={18} /> Choose file
            </button>
            <button
              onClick={template}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 hover:bg-slate-100"
            >
              <Download size={18} /> Download template
            </button>
          </div>
        </div>
      )}

      {!preview && (
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer font-semibold text-ink-900">Sheet layout</summary>
          <p className="mt-2">Columns are found by their heading, in any order. Fields marked * are required:</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {HEADINGS.map((c) => (
              <span key={c} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-ink-900">
                {c}
              </span>
            ))}
          </div>
          <p className="mt-2">
            Type is Corporate, E-commerce or Walk-in (blank = Corporate); blank country = Pakistan. Each customer gets
            the next account number (APX-…). Customers already in the system are skipped, and so is a customer code
            that is already used.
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
            <CheckCircle2 size={18} /> {result.created.length} customers added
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
              <p className="text-xs text-slate-400">Columns read: {preview.columns.join(', ')}</p>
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
                {busy ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />} Import {ready.length} customers
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-3">Row</th>
                  <th className="px-3 py-3">Code</th>
                  <th className="px-3 py-3">Company</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Phone</th>
                  <th className="px-3 py-3">Email</th>
                  <th className="px-3 py-3">City</th>
                  <th className="px-3 py-3">Country</th>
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
                      <td className="px-3 py-2 whitespace-nowrap">{r.customerCode || <span className="text-slate-400">—</span>}</td>
                      <td className="px-3 py-2">
                        <span className="font-semibold text-ink-900">{r.name}</span>
                        {r.contactPerson && <span className="block text-xs text-slate-500">{r.contactPerson}</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.type || 'Corporate'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.phone}</td>
                      <td className="px-3 py-2">{r.email}</td>
                      <td className="px-3 py-2">{r.city}</td>
                      <td className="px-3 py-2">{r.country || 'Pakistan'}</td>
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
