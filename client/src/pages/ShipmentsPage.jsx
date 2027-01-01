import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
  UserRound,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiErrorMessage } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { RiskChip, parseFactors } from '../components/AIInsightsPanel';

const PAGE_LIMIT = 10;
const STATUS_OPTIONS = ['booked', 'dispatched', 'in_transit', 'delivered', 'cancelled'];
const STATUS_META = {
  booked: { label: 'Booked', color: '#818cf8' },
  dispatched: { label: 'Dispatched', color: '#c084fc' },
  in_transit: { label: 'In transit', color: '#22d3ee' },
  delivered: { label: 'Delivered', color: '#34d399' },
  cancelled: { label: 'Cancelled', color: '#fb7185' },
};

const EMPTY_FORM = {
  customer_id: '',
  vehicle_id: '',
  driver_id: '',
  origin: '',
  destination: '',
  distance_km: '',
  weight_kg: '',
  goods_description: '',
  dispatch_time: '',
  expected_delivery: '',
  freight_amount: '',
};

const FORM_FIELDS = Object.keys(EMPTY_FORM);

function asList(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-IN');
}

function formatCurrency(value) {
  if (value === null || value === undefined || value === '') return '—';
  return `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(String(value).includes(' ') ? String(value).replace(' ', 'T') : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

function toDateTimeInput(value) {
  if (!value) return '';
  return String(value).replace(' ', 'T').slice(0, 16);
}

function toServerDateTime(value) {
  if (!value) return '';
  return `${value.replace('T', ' ')}:00`;
}

function statusLabel(status) {
  return STATUS_META[status]?.label || status || 'Unknown';
}

function getErrorMessage(error) {
  if (error?.response?.status === 403) return 'You do not have permission to perform that action.';
  return getApiErrorMessage(error, 'Something went wrong. Please try again.');
}

function StatusBadge({ status, delayed, risk }) {
  const meta = STATUS_META[status] || { label: status || 'Unknown', color: '#94a3b8' };
  return (
    <div className="shipment-badge-stack">
      <span className="shipment-status" style={{ '--status-color': meta.color }}><span />{meta.label}</span>
      {status === 'delivered' && <span className={`delay-badge ${delayed ? 'delay-badge-late' : 'delay-badge-ontime'}`}>{delayed ? 'Delayed' : 'On time'}</span>}
      {risk}
    </div>
  );
}

function ShipmentSkeleton() {
  return (
    <div className="shipment-table-skeleton" aria-label="Loading shipments">
      {[0, 1, 2, 3, 4].map((row) => <div className="shipment-skeleton-row" key={row}><span /><span /><span /><span /><span /></div>)}
    </div>
  );
}

function EmptyShipments({ canCreate, onCreate }) {
  return (
    <div className="shipments-empty">
      <div className="shipments-empty-icon"><Package size={21} /></div>
      <h3>No shipments found</h3>
      <p>Try adjusting your filters, or create the first shipment for this workspace.</p>
      {canCreate && <button className="primary-button compact-button" onClick={onCreate}><Plus size={15} /> Add shipment</button>}
    </div>
  );
}

function SearchableEntitySelect({ label, icon: Icon, value, options, placeholder, required, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((option) => String(option.value) === String(value));
  const filteredOptions = options.filter((option) => option.search.toLowerCase().includes(query.toLowerCase())).slice(0, 40);

  function selectOption(option) {
    onChange(option.value);
    setQuery('');
    setOpen(false);
  }

  return (
    <div className="entity-select-field">
      <label className="shipment-field-label">{label}{required && <span>*</span>}</label>
      <div className="entity-select-wrap">
        <button type="button" className={`entity-select-trigger ${open ? 'entity-select-trigger-open' : ''}`} onClick={() => !disabled && setOpen((current) => !current)} disabled={disabled}>
          <Icon size={16} />
          <span className={selected ? 'entity-select-value' : 'entity-select-placeholder'}>{selected?.label || placeholder}</span>
          <ChevronDown size={15} className={`entity-select-chevron ${open ? 'entity-select-chevron-open' : ''}`} />
        </button>
        <AnimatePresence>
          {open && (
            <motion.div className="entity-select-menu" initial={{ opacity: 0, y: -5, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -5, scale: 0.98 }}>
              <div className="entity-search-wrap"><Search size={14} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${label.toLowerCase()}...`} /></div>
              <div className="entity-options">
                {filteredOptions.length ? filteredOptions.map((option) => <button type="button" key={option.value} className={`entity-option ${String(option.value) === String(value) ? 'entity-option-selected' : ''}`} onClick={() => selectOption(option)}><span>{option.label}</span>{String(option.value) === String(value) && <Check size={14} />}</button>) : <div className="entity-no-results">No matches found</div>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function ShipmentModal({ mode, form, setForm, customers, vehicles, drivers, isSaving, error, onClose, onSubmit }) {
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const customerOptions = customers.map((customer) => ({ value: customer.id, label: customer.name, search: `${customer.name} ${customer.city || ''} ${customer.phone || ''}` }));
  const vehicleOptions = vehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.reg_no}${vehicle.type ? ` · ${vehicle.type}` : ''}`, search: `${vehicle.reg_no} ${vehicle.type || ''} ${vehicle.status || ''}` }));
  const driverOptions = drivers.map((driver) => ({ value: driver.id, label: driver.name, search: `${driver.name} ${driver.phone || ''} ${driver.license_no || ''}` }));

  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <motion.div className="shipment-modal" role="dialog" aria-modal="true" aria-labelledby="shipment-modal-title" initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }} transition={{ duration: 0.22 }}>
        <div className="shipment-modal-header"><div><div className="panel-kicker">Shipment workspace</div><h2 id="shipment-modal-title">{mode === 'edit' ? 'Edit shipment' : 'Add shipment'}</h2><p>{mode === 'edit' ? 'Update only the fields that changed.' : 'Create a new movement and let the server generate its LR number.'}</p></div><button className="modal-close" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></div>
        <form onSubmit={onSubmit}>
          <div className="shipment-form-section"><div className="shipment-form-section-title"><MapPin size={15} /> Route and assignment</div><div className="shipment-form-grid shipment-form-grid-three">
            <SearchableEntitySelect label="Customer" icon={UserRound} value={form.customer_id} options={customerOptions} placeholder="Select customer" required onChange={(value) => update('customer_id', value)} />
            <SearchableEntitySelect label="Vehicle" icon={Truck} value={form.vehicle_id} options={vehicleOptions} placeholder="Optional vehicle" onChange={(value) => update('vehicle_id', value)} />
            <SearchableEntitySelect label="Driver" icon={UserRound} value={form.driver_id} options={driverOptions} placeholder="Optional driver" onChange={(value) => update('driver_id', value)} />
            <label className="shipment-field-label">Origin*<input value={form.origin} onChange={(event) => update('origin', event.target.value)} placeholder="Delhi" required /></label>
            <label className="shipment-field-label">Destination*<input value={form.destination} onChange={(event) => update('destination', event.target.value)} placeholder="Mumbai" required /></label>
            <label className="shipment-field-label">Goods description<input value={form.goods_description} onChange={(event) => update('goods_description', event.target.value)} placeholder="Consumer electronics" /></label>
          </div></div>
          <div className="shipment-form-section"><div className="shipment-form-section-title"><Package size={15} /> Load and commercial details</div><div className="shipment-form-grid shipment-form-grid-four">
            <label className="shipment-field-label">Distance (km)<input type="number" min="0" step="0.01" value={form.distance_km} onChange={(event) => update('distance_km', event.target.value)} placeholder="1,420" /></label>
            <label className="shipment-field-label">Weight (kg)<input type="number" min="0" step="0.01" value={form.weight_kg} onChange={(event) => update('weight_kg', event.target.value)} placeholder="850" /></label>
            <label className="shipment-field-label">Freight amount (₹)<input type="number" min="0" step="0.01" value={form.freight_amount} onChange={(event) => update('freight_amount', event.target.value)} placeholder="45000" /></label>
            <label className="shipment-field-label">Dispatch time<input type="datetime-local" value={form.dispatch_time} onChange={(event) => update('dispatch_time', event.target.value)} /></label>
            <label className="shipment-field-label">Expected delivery<input type="datetime-local" value={form.expected_delivery} onChange={(event) => update('expected_delivery', event.target.value)} /></label>
          </div></div>
          {error && <div className="shipment-form-error" role="alert"><AlertTriangle size={16} />{error}</div>}
          <div className="shipment-modal-footer"><span className="form-required-note"><span>*</span> Required fields</span><div><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button compact-button" disabled={isSaving}>{isSaving ? <><Loader2 size={15} className="spin-icon" /> Saving</> : <><Check size={15} /> {mode === 'edit' ? 'Save changes' : 'Create shipment'}</>}</button></div></div>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function ShipmentsPage() {
  const { user } = useAuth();
  const [shipments, setShipments] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [modalMode, setModalMode] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [customers, setCustomers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [isEntitiesLoading, setIsEntitiesLoading] = useState(false);
  const [changingStatusId, setChangingStatusId] = useState(null);

  const canEdit = user?.role === 'admin' || user?.role === 'manager';
  const canDelete = user?.role === 'admin';
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const loadShipments = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const response = await api.get('/api/shipments', { params: { search: search || undefined, status: statusFilter || undefined, page, limit: PAGE_LIMIT } });
      setShipments(asList(response.data));
      setTotal(Number(response.data?.total) || 0);
    } catch (error) {
      const message = getErrorMessage(error);
      setLoadError(message);
      toast.error('Unable to load shipments', { description: message });
    } finally {
      setIsLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadShipments();
  }, [loadShipments]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  async function loadEntities() {
    if (customers.length || vehicles.length || drivers.length) return;
    setIsEntitiesLoading(true);
    try {
      const [customerResponse, vehicleResponse, driverResponse] = await Promise.all([api.get('/api/customers'), api.get('/api/vehicles'), api.get('/api/drivers')]);
      setCustomers(asList(customerResponse.data));
      setVehicles(asList(vehicleResponse.data));
      setDrivers(asList(driverResponse.data));
    } catch (error) {
      const message = getErrorMessage(error);
      setFormError(message);
      toast.error('Unable to load shipment options', { description: message });
    } finally {
      setIsEntitiesLoading(false);
    }
  }

  async function openCreate() {
    setForm(EMPTY_FORM);
    setFormError('');
    setModalMode('create');
    await loadEntities();
  }

  function closeModal() {
    if (!isSaving) setModalMode(null);
  }

  function buildPayload(source) {
    const payload = { ...source };
    ['customer_id', 'vehicle_id', 'driver_id'].forEach((field) => {
      payload[field] = payload[field] === '' ? null : Number(payload[field]);
    });
    ['distance_km', 'weight_kg', 'freight_amount'].forEach((field) => {
      payload[field] = payload[field] === '' ? null : Number(payload[field]);
    });
    ['dispatch_time', 'expected_delivery'].forEach((field) => {
      payload[field] = toServerDateTime(payload[field]) || null;
    });
    return payload;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (isEntitiesLoading) return;
    setIsSaving(true);
    try {
      const payload = buildPayload(form);
      if (modalMode === 'create') {
        await api.post('/api/shipments', payload);
        toast.success('Shipment created', { description: 'The new movement is now in your operations log.' });
      } else {
        const currentShipment = shipments.find((shipment) => String(shipment.id) === String(form.id));
        const changedFields = {};
        // Edit payloads are intentionally partial per the backend contract.
        FORM_FIELDS.forEach((field) => {
          if (payload[field] !== form.__original?.[field]) changedFields[field] = payload[field];
        });
        if (!Object.keys(changedFields).length) {
          toast.info('No changes to save');
          setModalMode(null);
          return;
        }
        await api.put(`/api/shipments/${form.id}`, changedFields);
        toast.success('Shipment updated', { description: currentShipment?.lr_no ? `${currentShipment.lr_no} was updated.` : 'The shipment was updated.' });
      }
      setModalMode(null);
      await loadShipments();
    } catch (error) {
      const message = getErrorMessage(error);
      setFormError(message);
      if (error?.response?.status === 403) toast.error('Action not allowed', { description: message });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleStatusChange(shipment, nextStatus) {
    if (!nextStatus || nextStatus === shipment.status) return;
    setChangingStatusId(shipment.id);
    try {
      await api.patch(`/api/shipments/${shipment.id}/status`, { status: nextStatus });
      toast.success('Shipment status updated', { description: `${shipment.lr_no || 'Shipment'} is now ${statusLabel(nextStatus).toLowerCase()}.` });
      await loadShipments();
    } catch (error) {
      const message = getErrorMessage(error);
      toast.error(error?.response?.status === 403 ? 'Status change not allowed' : 'Unable to update status', { description: message });
    } finally {
      setChangingStatusId(null);
    }
  }

  async function handleDelete(shipment) {
    if (!window.confirm(`Delete ${shipment.lr_no || 'this shipment'}? This cannot be undone.`)) return;
    try {
      await api.delete(`/api/shipments/${shipment.id}`);
      toast.success('Shipment deleted');
      if (shipments.length === 1 && page > 1) setPage((current) => current - 1);
      await loadShipments();
    } catch (error) {
      const message = getErrorMessage(error);
      toast.error(error?.response?.status === 403 ? 'Delete not allowed' : 'Unable to delete shipment', { description: message });
    }
  }

  const pagination = useMemo(() => {
    const pages = [];
    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    for (let index = start; index <= end; index += 1) pages.push(index);
    return pages;
  }, [page, totalPages]);

  function openEditWithOriginal(shipment) {
    const currentValues = {};
    const original = {};
    FORM_FIELDS.forEach((field) => {
      currentValues[field] = field.includes('time') ? toDateTimeInput(shipment[field]) : shipment[field] ?? '';
      original[field] = buildPayload(currentValues)[field];
    });
    setForm({
      id: shipment.id,
      ...currentValues,
      __original: original,
    });
    setFormError('');
    setModalMode('edit');
    loadEntities();
  }

  return (
    <motion.div className="shipments-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="shipments-heading"><div><div className="eyebrow accent-eyebrow"><Package size={14} /> Operations ledger</div><h2>Shipments, without the guesswork.</h2><p>Track every movement from booking to delivery, with the next action always close at hand.</p></div>{<button className="primary-button compact-button" onClick={openCreate}><Plus size={16} /> Add shipment</button>}</div>
      <div className="shipment-toolbar">
        <div className="shipment-search"><Search size={16} /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search LR, route, customer..." aria-label="Search shipments" />{searchInput && <button onClick={() => setSearchInput('')} aria-label="Clear search"><X size={14} /></button>}</div>
        <div className="shipment-filter-chips" role="group" aria-label="Filter shipments by status"><button className={`shipment-filter-chip ${!statusFilter ? 'shipment-filter-chip-active' : ''}`} onClick={() => { setStatusFilter(''); setPage(1); }}>All <span>{formatNumber(totalPages && !statusFilter ? total : 0)}</span></button>{STATUS_OPTIONS.map((status) => <button key={status} className={`shipment-filter-chip ${statusFilter === status ? 'shipment-filter-chip-active' : ''}`} onClick={() => { setStatusFilter(statusFilter === status ? '' : status); setPage(1); }}>{statusLabel(status)}</button>)}</div>
      </div>
      {loadError && <div className="shipments-alert" role="alert"><AlertTriangle size={16} /><span>{loadError}</span><button onClick={loadShipments}>Try again</button></div>}
      <section className="shipments-table-card">
        {isLoading ? <ShipmentSkeleton /> : shipments.length ? <div className="shipments-table-scroll"><table className="shipments-table"><thead><tr><th>Shipment</th><th>Route</th><th>Customer</th><th>Fleet assignment</th><th>Schedule</th><th>Freight</th><th>Status</th><th aria-label="Actions" /></tr></thead><tbody>{shipments.map((shipment) => <motion.tr key={shipment.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}><td><div className="shipment-cell-primary">{shipment.lr_no || 'LR pending'}</div><div className="shipment-cell-secondary">ID #{shipment.id}</div></td><td><div className="table-route"><span>{shipment.origin || '—'}</span><ArrowBetween /><span>{shipment.destination || '—'}</span></div><div className="shipment-cell-secondary">{shipment.distance_km ? `${formatNumber(shipment.distance_km)} km` : 'Distance pending'}</div></td><td><div className="shipment-cell-primary shipment-cell-truncate">{shipment.customer_name || 'Not assigned'}</div><div className="shipment-cell-secondary">{shipment.goods_description || 'Goods not described'}</div></td><td><div className="assignment-cell"><span><Truck size={13} />{shipment.vehicle_reg_no || 'No vehicle'}</span><span><UserRound size={13} />{shipment.driver_name || 'No driver'}</span></div></td><td><div className="schedule-cell"><Clock3 size={13} />{formatDateTime(shipment.expected_delivery)}</div><div className="shipment-cell-secondary">{shipment.actual_delivery ? `Delivered ${formatDateTime(shipment.actual_delivery)}` : shipment.dispatch_time ? `Dispatch ${formatDateTime(shipment.dispatch_time)}` : 'Schedule pending'}</div></td><td><div className="shipment-cell-primary">{formatCurrency(shipment.freight_amount)}</div><div className="shipment-cell-secondary">{shipment.weight_kg ? `${formatNumber(shipment.weight_kg)} kg` : 'Weight pending'}</div></td><td><div className="status-control-wrap"><StatusBadge status={shipment.status} delayed={Number(shipment.is_delayed) === 1} risk={['booked', 'dispatched', 'in_transit'].includes(shipment.status) ? <RiskChip level={shipment.risk_level} probability={shipment.delay_probability} factors={parseFactors(shipment.top_factors)} /> : null} /><select className="status-select" aria-label={`Change status for ${shipment.lr_no || 'shipment'}`} value={shipment.status || ''} onChange={(event) => handleStatusChange(shipment, event.target.value)} disabled={changingStatusId === shipment.id}>{STATUS_OPTIONS.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select>{changingStatusId === shipment.id && <Loader2 size={12} className="status-loader spin-icon" />}</div></td><td><div className="shipment-row-actions">{canEdit && <button className="table-action-button" onClick={() => openEditWithOriginal(shipment)} title="Edit shipment" aria-label="Edit shipment"><Pencil size={14} /></button>}{canDelete && <button className="table-action-button table-action-danger" onClick={() => handleDelete(shipment)} title="Delete shipment" aria-label="Delete shipment"><Trash2 size={14} /></button>}</div></td></motion.tr>)}</tbody></table></div> : <EmptyShipments canCreate onCreate={openCreate} />}
        <div className="shipments-table-footer"><span>Showing {shipments.length ? `${(page - 1) * PAGE_LIMIT + 1}–${Math.min(page * PAGE_LIMIT, total)} of ${formatNumber(total)}` : '0 shipments'}</span><div className="pagination"><button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || isLoading} aria-label="Previous page"><ChevronLeft size={15} /></button>{pagination.map((number) => <button key={number} className={page === number ? 'pagination-active' : ''} onClick={() => setPage(number)} disabled={isLoading}>{number}</button>)}<button onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages || isLoading} aria-label="Next page"><ChevronRight size={15} /></button></div></div>
      </section>
      <AnimatePresence>{modalMode && <ShipmentModal mode={modalMode} form={form} setForm={setForm} customers={customers} vehicles={vehicles} drivers={drivers} isSaving={isSaving || isEntitiesLoading} error={formError} onClose={closeModal} onSubmit={handleSubmit} />}</AnimatePresence>
    </motion.div>
  );
}

function ArrowBetween() {
  return <span className="route-arrow">→</span>;
}
