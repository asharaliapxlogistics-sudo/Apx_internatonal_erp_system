import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText, Plus, Printer, Search, Trash2, X } from 'lucide-react'
import LoadState from '../../../components/LoadState'
import { useDialog } from '../../../context/Dialog'
import { useApi } from '../../../hooks/useApi'
import { calcWeights, deleteAwb, kg, listAwbs } from '../../../lib/awb'

// Local date as YYYY-MM-DD (the value format of <input type="date">).
const localDay = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const dateCls =
  'mt-1 block rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:ring-4 focus:ring-brand-100 focus:outline-none'

export default function AwbList() {
  const [query, setQuery] = useState('')
  const [today] = useState(() => localDay(new Date()))
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const { data, error: loadError, reload } = useApi(listAwbs, [])
  const [error, setError] = useState('')
  const { confirm } = useDialog()
  const q = query.trim().toLowerCase()
  const qCompact = q.replace(/\s/g, '')

  async function handleDelete(number) {
    const ok = await confirm({
      title: `Delete AWB ${number}?`,
      message: 'This airway bill and its tracking history will be removed permanently. This cannot be undone.',
      confirmText: 'Delete',
      danger: true,
    })
    if (!ok) return
    setError('')
    try {
      await deleteAwb(number)
      reload()
    } catch (err) {
      setError(err.message)
    }
  }

  if (!data) return <LoadState error={loadError} onRetry={reload} />
  const all = data
  const awbs = all.filter((a) => {
    const day = localDay(new Date(a.createdAt))
    if (from && day < from) return false
    if (to && day > to) return false
    if (!q) return true
    // Tracking numbers are matched without spaces, so "9205 5903 8294…" also finds them.
    if (qCompact && String(a.carrierTracking ?? '').replace(/\s/g, '').toLowerCase().includes(qCompact)) return true
    return [a.number, a.carrierTracking, a.accountNo, a.shipper.name, a.consignee.name, a.consignee.city, a.consignee.country, a.service, a.carrier]
      .join(' ')
      .toLowerCase()
      .includes(q)
  })
  const filtered = !!(q || from || to)
  // Totals of the shown list; voided AWBs are not counted.
  const live = awbs.filter((a) => a.status !== 'Void')
  const totalPcs = live.reduce((n, a) => n + a.pieces.length, 0)
  const totalKg = live.reduce((n, a) => n + calcWeights(a.pieces, a.actualWeight).chargeable, 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold text-ink-900">Air Waybills</h1>
          <p className="mt-1 text-sm text-slate-500">Create, print and void airway bills.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/awb/daily"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 hover:bg-slate-100"
          >
            <Printer size={18} /> Daily List
          </Link>
          <Link
            to="/admin/awb/new"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-500/25 hover:bg-accent-600"
          >
            <Plus size={18} /> New Airway Bill
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="relative max-w-md flex-1">
          <Search size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search AWB, tracking no., shipper, consignee, country…"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-11 text-sm focus:border-brand-500 focus:ring-4 focus:ring-brand-100 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500">
            From
            <input
              type="date"
              value={from}
              max={to || today}
              onChange={(e) => setFrom(e.target.value)}
              className={dateCls}
            />
          </label>
          <label className="text-xs font-semibold text-slate-500">
            To
            <input
              type="date"
              value={to}
              min={from || undefined}
              max={today}
              onChange={(e) => setTo(e.target.value)}
              className={dateCls}
            />
          </label>
          {(from || to) && (
            <button
              onClick={() => {
                setFrom('')
                setTo('')
              }}
              className="inline-flex items-center gap-1 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-ink-900"
            >
              <X size={16} /> Clear dates
            </button>
          )}
        </div>
      </div>

      <p className="text-sm text-slate-500">
        <b className="text-ink-900">{awbs.length}</b> {awbs.length === 1 ? 'airway bill' : 'airway bills'}
        {filtered && ` of ${all.length}`} · <b className="text-ink-900">{totalPcs}</b> pcs ·{' '}
        <b className="text-ink-900">{Number(totalKg.toFixed(3))}</b> kg chargeable
      </p>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-accent-600">
          {error}
        </p>
      )}

      {awbs.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <FileText size={36} className="text-slate-300" />
          <p className="mt-4 font-semibold text-ink-900">{filtered ? 'No matching airway bills' : 'No airway bills yet'}</p>
          {!filtered && (
            <Link to="/admin/awb/new" className="mt-2 text-sm font-semibold text-brand-500 hover:text-accent-500">
              Create the first one
            </Link>
          )}
        </div>
      ) : (
        <div className="relative overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">AWB #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Shipper</th>
                <th className="px-4 py-3">Consignee</th>
                <th className="px-4 py-3">Destination</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Chargeable</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {awbs.map((a) => (
                <tr key={a.number} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`/admin/awb/${a.number}`} className="font-bold text-brand-500 hover:text-accent-500">
                      {a.number}
                    </Link>
                    {a.carrierTracking && (
                      <span className="block font-mono text-[11px] text-slate-400" title="Tracking number">
                        {a.carrierTracking}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                    {new Date(a.createdAt).toLocaleDateString('en-GB')}
                  </td>
                  <td className="px-4 py-3">{a.shipper.name}</td>
                  <td className="px-4 py-3">{a.consignee.name}</td>
                  <td className="px-4 py-3">{a.consignee.country}</td>
                  <td className="px-4 py-3">{a.service}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{a.pieces.length}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {kg(calcWeights(a.pieces, a.actualWeight).chargeable)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        a.status === 'Void' ? 'bg-red-50 text-accent-600' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleDelete(a.number)}
                      aria-label={`Delete AWB ${a.number}`}
                      title="Delete"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-accent-500"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
