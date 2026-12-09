// Customers, stored by the backend. Account numbers (APX-1001…) are issued by the server.
import { api, download } from './api'

export const CUSTOMER_TYPES = ['Corporate', 'E-commerce', 'Walk-in']

export const emptyCustomer = {
  customerCode: '',
  type: 'Corporate',
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  zip: '',
  country: 'Pakistan',
  ntn: '',
  strn: '',
  cnic: '',
  notes: '',
}

const body = (data) => Object.fromEntries(Object.keys(emptyCustomer).map((k) => [k, data[k] ?? emptyCustomer[k]]))

export const listCustomers = () => api('/customers')
export const getCustomer = (id) => api(`/customers/${encodeURIComponent(id)}`)
export const createCustomer = (data) => api('/customers', { method: 'POST', body: body(data) })
export const updateCustomer = (id, data) => api(`/customers/${encodeURIComponent(id)}`, { method: 'PUT', body: body(data) })
export const deleteCustomer = (id) => api(`/customers/${encodeURIComponent(id)}`, { method: 'DELETE' })

// Excel import: preview reads the sheet (nothing saved), commit saves the good rows.
export function previewCustomerImport(file) {
  const form = new FormData()
  form.append('file', file)
  return api('/customer-import/preview', { method: 'POST', body: form })
}
export const commitCustomerImport = (fileName, rows) =>
  api('/customer-import/commit', { method: 'POST', body: { fileName, rows } })
export const downloadCustomerTemplate = () => download('/customer-import/template', 'customers-import-template.xlsx')
