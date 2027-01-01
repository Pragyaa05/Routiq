import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Database,
  Loader2,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Truck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiErrorMessage } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { RESOURCE_CONFIG } from '../utils/resourceConfig';

const RESOURCE_ICONS = { vehicles: Truck, drivers: Users, customers: UserRound, maintenance: Settings2, expenses: CircleDollarSign };

const PAGE_SIZE = 10;

function pageWindow(page, totalPages) {
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
}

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

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function labelize(value) {
  return String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function errorMessage(error) {
  if (error?.response?.status === 403) return 'You do not have permission to perform that action.';
  return getApiErrorMessage(error, 'Something went wrong. Please try again.');
}

function normalizeFieldValue(field, value) {
  if (field.type === 'date') return value ? String(value).slice(0, 10) : '';
  return value ?? '';
}

function buildPayload(config, source) {
  return config.fields.reduce((payload, field) => {
    let value = source[field.key];
    if (field.type === 'number' || field.type === 'relation') value = value === '' || value === null || value === undefined ? null : Number(value);
    else if (field.type === 'date') value = value || null;
    else value = value === '' ? null : value;
    payload[field.key] = value;
    return payload;
  }, {});
}

function resourceLabel(config, row) {
  return row[config.columns[0]?.key] || row.name || `#${row.id}`;
}

function StatusPill({ value }) {
  const colors = { available: '#34d399', on_trip: '#22d3ee', maintenance: '#fbbf24', inactive: '#94a3b8' };
  const color = colors[value] || '#a78bfa';
  return <span className="resource-status-pill" style={{ '--resource-status-color': color }}><span />{labelize(value)}</span>;
}

function formatCell(column, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (column.format === 'currency') return formatCurrency(value);
  if (column.format === 'date') return formatDate(value);
  if (column.format === 'weight') return `${formatNumber(value)} kg`;
  if (column.format === 'mileage') return `${formatNumber(value)} km`;
  if (column.format === 'years') return `${formatNumber(value)} yrs`;
  if (column.format === 'status') return <StatusPill value={value} />;
  if (column.format === 'maintenanceType') return <span className="resource-type-pill">{labelize(value)}</span>;
  return String(value);
}

function ResourceSkeleton() {
  return <div className="resource-skeleton" aria-label="Loading records">{[0, 1, 2, 3, 4, 5].map((item) => <div className="resource-skeleton-row" key={item}><span /><span /><span /><span /><span /></div>)}</div>;
}

function RelationSelect({ field, value, rows, sourceConfig, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = rows.find((row) => String(row.id) === String(value));
  const options = rows.filter((row) => {
    const haystack = [sourceConfig.labelKey, ...(sourceConfig.searchKeys || [])].map((key) => row[key]).filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(query.toLowerCase());
  }).slice(0, 50);
  const selectedLabel = selected?.[sourceConfig.labelKey] || (selected ? `#${selected.id}` : 'Select a record');

  return (
    <div className="resource-field resource-relation-field">
      <label>{field.label}{field.required && <span>*</span>}</label>
      <div className="resource-relation-wrap">
        <button type="button" className={`resource-relation-trigger ${open ? 'resource-relation-trigger-open' : ''}`} onClick={() => setOpen((current) => !current)}><Database size={15} /><span className={selected ? 'resource-relation-value' : 'resource-relation-placeholder'}>{selectedLabel}</span><ChevronDown size={14} className={open ? 'resource-chevron-open' : ''} /></button>
        <AnimatePresence>{open && <motion.div className="resource-relation-menu" initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}><div className="resource-relation-search"><Search size={13} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${field.label.toLowerCase()}...`} /></div><div className="resource-relation-options">{options.length ? options.map((row) => <button type="button" key={row.id} onClick={() => { onChange(row.id); setOpen(false); setQuery(''); }}><span>{row[sourceConfig.labelKey] || `#${row.id}`}</span>{String(row.id) === String(value) && <Check size={13} />}</button>) : <div className="resource-no-options">No matches found</div>}</div></motion.div>}</AnimatePresence>
      </div>
    </div>
  );
}

function ResourceField({ field, value, onChange, relationOptions, relationSources }) {
  if (field.type === 'relation') return <RelationSelect field={field} value={value} rows={relationOptions[field.relation] || []} sourceConfig={relationSources[field.relation]} onChange={onChange} />;
  return (
    <label className={`resource-field ${field.type === 'textarea' ? 'resource-field-wide' : ''}`}>
      {field.label}{field.required && <span>*</span>}
      {field.type === 'textarea' ? <textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={field.placeholder || ''} rows="3" /> : field.type === 'select' ? <select value={value} onChange={(event) => onChange(event.target.value)}><option value="">Select {field.label.toLowerCase()}</option>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input type={field.type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={field.placeholder || ''} required={field.required} />}
    </label>
  );
}

function ResourceModal({ config, mode, form, setForm, relationOptions, isLoading, error, onClose, onSubmit }) {
  const relationSources = config.relationSources || {};
  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <motion.div className="resource-modal" role="dialog" aria-modal="true" aria-labelledby="resource-modal-title" initial={{ opacity: 0, y: 20, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}>
        <div className="resource-modal-header"><div><div className="panel-kicker">{config.kicker}</div><h2 id="resource-modal-title">{mode === 'edit' ? `Edit ${config.singular}` : `Add ${config.singular}`}</h2><p>{mode === 'edit' ? 'Keep the operational record current.' : 'Add a new record to your workspace.'}</p></div><button className="modal-close" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></div>
        <form onSubmit={onSubmit}><div className="resource-form-grid">{config.fields.map((field) => <ResourceField key={field.key} field={field} value={form[field.key] ?? ''} relationOptions={relationOptions} relationSources={relationSources} onChange={(value) => setForm((current) => ({ ...current, [field.key]: value }))} />)}</div>{error && <div className="resource-form-error"><AlertTriangle size={15} />{error}</div>}<div className="resource-modal-footer"><span className="form-required-note"><span>*</span> Required fields</span><div><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button compact-button" disabled={isLoading}>{isLoading ? <><Loader2 size={14} className="spin-icon" /> Saving</> : <><Check size={14} /> {mode === 'edit' ? 'Save changes' : 'Create record'}</>}</button></div></div></form>
      </motion.div>
    </motion.div>
  );
}

export function ResourcePage({ resourceKey }) {
  const config = RESOURCE_CONFIG[resourceKey];
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [relationOptions, setRelationOptions] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalMode, setModalMode] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');

  const role = user?.role;
  const canCreate = config.permission.create.includes(role);
  const canEdit = config.permission.edit.includes(role);
  const canDelete = config.permission.delete.includes(role);
  const ResourceIcon = RESOURCE_ICONS[resourceKey] || Database;

  const loadRelations = useCallback(async () => {
    if (!config.relationSources) return;
    const entries = await Promise.all(Object.entries(config.relationSources).map(async ([key, source]) => {
      const response = await api.get(source.endpoint, source.endpoint.includes('/shipments') ? { params: { limit: 100 } } : undefined);
      return [key, asList(response.data)];
    }));
    setRelationOptions((current) => ({ ...current, ...Object.fromEntries(entries) }));
  }, [config]);

  const loadRows = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const params = {};
      if (config.searchParam) params[config.searchParam] = search || undefined;
      if (config.filter) params[config.filter.param] = filterValue || undefined;
      if (config.flagFilter && flaggedOnly) params.flagged = 1;
      if (config.paginated) { params.page = page; params.limit = PAGE_SIZE; }
      const response = await api.get(config.endpoint, { params });
      setRows(asList(response.data));
      setTotal(Number(response.data?.total ?? asList(response.data).length));
    } catch (loadError) {
      const message = errorMessage(loadError);
      setError(message);
      toast.error(`Unable to load ${config.title.toLowerCase()}`, { description: message });
    } finally {
      setIsLoading(false);
    }
  }, [config, filterValue, search, flaggedOnly, page]);

  // a new search or filter always starts again from page 1
  useEffect(() => { setPage(1); }, [search, filterValue, flaggedOnly]);

  useEffect(() => { loadRows(); }, [loadRows]);
  useEffect(() => { if (config.relationSources) loadRelations().catch((loadError) => toast.error('Unable to load filter options', { description: errorMessage(loadError) })); }, [config, loadRelations]);
  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  function emptyForm() {
    return config.fields.reduce((result, field) => ({ ...result, [field.key]: '' }), {});
  }

  async function openCreate() {
    setForm(emptyForm());
    setFormError('');
    setModalMode('create');
    try { await loadRelations(); } catch (loadError) { setFormError(errorMessage(loadError)); }
  }

  async function openEdit(row) {
    const displayValues = config.fields.reduce((result, field) => ({ ...result, [field.key]: normalizeFieldValue(field, row[field.key]) }), {});
    setForm({ ...displayValues, __original: buildPayload(config, displayValues), id: row.id });
    setFormError('');
    setModalMode('edit');
    try { await loadRelations(); } catch (loadError) { setFormError(errorMessage(loadError)); }
  }

  function closeModal() {
    if (!isSaving) setModalMode(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    const missing = config.fields.filter((field) => field.required && (form[field.key] === '' || form[field.key] === null || form[field.key] === undefined));
    if (missing.length) { setFormError(`Please complete: ${missing.map((field) => field.label).join(', ')}.`); return; }
    setIsSaving(true);
    try {
      const payload = buildPayload(config, form);
      if (modalMode === 'create') {
        await api.post(config.endpoint, payload);
        toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} created`);
      } else {
        const changed = config.putMode === 'all' ? payload : Object.fromEntries(Object.entries(payload).filter(([key, value]) => value !== form.__original?.[key]));
        if (!Object.keys(changed).length) { toast.info('No changes to save'); setModalMode(null); return; }
        await api.put(`${config.endpoint}/${form.id}`, changed);
        toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} updated`);
      }
      setModalMode(null);
      await loadRows();
    } catch (saveError) {
      const message = errorMessage(saveError);
      setFormError(message);
      toast.error(saveError?.response?.status === 403 ? 'Action not allowed' : 'Unable to save record', { description: message });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(row) {
    if (!window.confirm(`Delete ${resourceLabel(config, row)}? This cannot be undone.`)) return;
    try {
      await api.delete(`${config.endpoint}/${row.id}`);
      toast.success(`${config.singular[0].toUpperCase()}${config.singular.slice(1)} deleted`);
      await loadRows();
    } catch (deleteError) {
      const message = errorMessage(deleteError);
      toast.error(deleteError?.response?.status === 403 ? 'Delete not allowed' : 'Unable to delete record', { description: message });
    }
  }

  const filterOptions = useMemo(() => {
    if (!config.filter) return [];
    if (config.filter.options) return config.filter.options;
    return (relationOptions[config.filter.relation] || []).map((row) => ({ value: row.id, label: row[config.relationSources[config.filter.relation].labelKey] || `#${row.id}` }));
  }, [config, relationOptions]);

  if (!config) return null;

  return (
    <motion.div className="resource-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="resource-heading"><div><div className="eyebrow accent-eyebrow"><ResourceIcon size={14} /> {config.kicker}</div><h2>{config.headline}</h2><p>{config.description}</p></div>{canCreate && <button className="primary-button compact-button" onClick={openCreate}><Plus size={16} /> Add {config.singular}</button>}</div>
      <div className="resource-toolbar">{config.searchParam && <div className="resource-search"><Search size={16} /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder={config.searchPlaceholder} aria-label={`Search ${config.title.toLowerCase()}`} />{searchInput && <button onClick={() => setSearchInput('')} aria-label="Clear search"><X size={14} /></button>}</div>}{config.filter && <label className="resource-filter"><span>{config.filter.label}</span><select value={filterValue} onChange={(event) => setFilterValue(event.target.value)}><option value="">All {config.filter.label.toLowerCase()}s</option>{filterOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><ChevronDown size={14} /></label>}{config.flagFilter && <button type="button" className={`flag-toggle ${flaggedOnly ? 'flag-toggle-on' : ''}`} onClick={() => setFlaggedOnly((v) => !v)} aria-pressed={flaggedOnly}><AlertTriangle size={13} /> Flagged only</button>}<div className="resource-count"><span className="resource-count-dot" />{formatNumber(config.paginated ? total : rows.length)} records</div></div>
      {error && <div className="resource-alert" role="alert"><AlertTriangle size={16} /><span>{error}</span><button onClick={loadRows}>Try again</button></div>}
      <section className="resource-table-card">{isLoading ? <ResourceSkeleton /> : rows.length ? <div className="resource-table-scroll"><table className="resource-table"><thead><tr>{config.columns.map((column) => <th key={column.key}>{column.label}</th>)}<th aria-label="Actions" /></tr></thead><tbody>{rows.map((row) => <motion.tr key={row.id} className={config.flagKey && row[config.flagKey] ? 'resource-row-flagged' : ''} initial={{ opacity: 0 }} animate={{ opacity: 1 }}><>{config.columns.map((column) => <td key={column.key} className={column.emphasis ? 'resource-cell-emphasis' : ''}><span className="resource-cell-main">{formatCell(column, row[column.key])}</span>{column.key === config.columns[0]?.key && <span className="resource-cell-id">ID #{row.id}</span>}{column.emphasis && config.flagKey && row[config.flagKey] ? <><span className="anomaly-chip" title={row.anomaly_reason}><AlertTriangle size={11} /> Unusual cost</span><span className="anomaly-reason-line" title={row.anomaly_reason}>{row.anomaly_reason}</span></> : null}</td>)}</><td><div className="resource-row-actions">{canEdit && <button className="table-action-button" onClick={() => openEdit(row)} title={`Edit ${config.singular}`} aria-label={`Edit ${config.singular}`}><Pencil size={14} /></button>}{canDelete && <button className="table-action-button table-action-danger" onClick={() => handleDelete(row)} title={`Delete ${config.singular}`} aria-label={`Delete ${config.singular}`}><Trash2 size={14} /></button>}</div></td></motion.tr>)}</tbody></table></div> : <div className="resource-empty"><div className="resource-empty-icon"><ResourceIcon size={21} /></div><h3>No {config.title.toLowerCase()} found</h3><p>There are no records matching this view yet.</p>{canCreate && <button className="primary-button compact-button" onClick={openCreate}><Plus size={15} /> Add {config.singular}</button>}</div>}{config.paginated && total > 0 && (() => {
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        return (
          <div className="shipments-table-footer">
            <span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {formatNumber(total)}</span>
            <div className="pagination">
              <button onClick={() => setPage((c) => Math.max(1, c - 1))} disabled={page <= 1 || isLoading} aria-label="Previous page"><ChevronLeft size={15} /></button>
              {pageWindow(page, totalPages).map((n) => <button key={n} className={page === n ? 'pagination-active' : ''} onClick={() => setPage(n)} disabled={isLoading}>{n}</button>)}
              <button onClick={() => setPage((c) => Math.min(totalPages, c + 1))} disabled={page >= totalPages || isLoading} aria-label="Next page"><ChevronRight size={15} /></button>
            </div>
          </div>
        );
      })()}</section>
      <AnimatePresence>{modalMode && <ResourceModal config={config} mode={modalMode} form={form} setForm={setForm} relationOptions={relationOptions} isLoading={isSaving} error={formError} onClose={closeModal} onSubmit={handleSubmit} />}</AnimatePresence>
    </motion.div>
  );
}
