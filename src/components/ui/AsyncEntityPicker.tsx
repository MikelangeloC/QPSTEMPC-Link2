import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Search, User, X } from 'lucide-react';
import { apiGet } from '../../lib/api.ts';

export interface EntityOption<TMeta = unknown> {
  id: number | string;
  label: string;
  sublabel?: string;
  badge?: string;
  meta?: TMeta;
}

interface AsyncEntityPickerProps<TMeta = unknown> {
  value: number | string | '';
  selectedLabel?: string;
  onChange: (option: EntityOption<TMeta> | null) => void;
  fetchOptions: (query: string) => Promise<{ options: Array<EntityOption<TMeta>>; total: number }>;
  placeholder?: string;
  emptyOptionLabel?: string;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function AsyncEntityPicker<TMeta = unknown>({
  value,
  selectedLabel,
  onChange,
  fetchOptions,
  placeholder = 'Type name, ID, mobile, or email to search...',
  emptyOptionLabel,
  disabled = false,
  required = false,
  compact = false,
  className = '',
  ariaLabel,
}: AsyncEntityPickerProps<TMeta>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<Array<EntityOption<TMeta>>>([]);
  const [total, setTotal] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pickedLabel, setPickedLabel] = useState<string>(selectedLabel || '');

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fetchRef = useRef(fetchOptions);
  fetchRef.current = fetchOptions;

  // Keep displayed label in sync when parent updates value/selectedLabel externally
  useEffect(() => {
    if (value === '' || value === null || value === undefined) {
      setPickedLabel('');
    } else if (selectedLabel) {
      setPickedLabel(selectedLabel);
    }
  }, [value, selectedLabel]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  // Server-backed debounced search when popover opens or query changes
  useEffect(() => {
    if (!open || disabled) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchRef.current(query.trim());
        if (!cancelled) {
          setOptions(res.options);
          setTotal(res.total);
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) {
          setOptions([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, query.trim() ? 180 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, disabled]);

  const handleSelect = (opt: EntityOption<TMeta> | null) => {
    setPickedLabel(opt ? opt.label : '');
    setQuery('');
    setOpen(false);
    onChange(opt);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, Math.max(options.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (options[activeIndex]) {
        handleSelect(options[activeIndex]);
      }
    }
  };

  const hasValue = value !== '' && value !== null && value !== undefined;
  const displayText = hasValue ? pickedLabel || `Selected #${value}` : '';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Hidden required input so native HTML form validation works seamlessly */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={hasValue ? String(value) : ''}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      {!open && hasValue ? (
        <div
          className={`w-full flex items-center justify-between gap-2 bg-link-surface border border-link-border-strong rounded-md text-link-text-strong ${
            compact ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm'
          } ${disabled ? 'opacity-60 bg-link-canvas' : 'hover:border-link-deep'}`}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setOpen(true);
              window.setTimeout(() => inputRef.current?.focus(), 0);
            }}
            className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
          >
            <User className="w-3.5 h-3.5 text-link-deep shrink-0" />
            <span className="truncate font-medium">{displayText}</span>
          </button>
          {!disabled && (
            <button
              type="button"
              onClick={() => handleSelect(null)}
              aria-label="Clear selection"
              title="Clear selection"
              className="p-0.5 rounded text-link-text-muted hover:text-link-danger hover:bg-link-danger-bg shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="relative">
          <Search
            className={`absolute left-2.5 top-1/2 -translate-y-1/2 text-link-text-muted pointer-events-none ${
              compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
            }`}
          />
          <input
            ref={inputRef}
            type="text"
            disabled={disabled}
            aria-label={ariaLabel || placeholder}
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={hasValue ? displayText : placeholder}
            className={`w-full bg-link-surface border border-link-border-strong rounded-md text-link-text-strong placeholder:text-link-text-muted focus:outline-none focus:border-link-deep focus:ring-1 focus:ring-link-deep disabled:opacity-60 ${
              compact ? 'pl-8 pr-7 py-1 text-xs' : 'pl-9 pr-8 py-2 text-sm'
            }`}
          />
          {loading && (
            <Loader2 className="w-3.5 h-3.5 text-link-deep animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
          )}
        </div>
      )}

      {open && !disabled && (
        <div className="absolute left-0 right-0 mt-1 z-50 bg-link-surface border border-link-border-strong rounded-md shadow-lg overflow-hidden min-w-[240px]">
          {emptyOptionLabel && (
            <button
              type="button"
              onClick={() => handleSelect(null)}
              className="w-full text-left px-3 py-2 text-xs text-link-text-muted hover:bg-link-surface-hover border-b border-link-border-subtle"
            >
              {emptyOptionLabel}
            </button>
          )}

          <div className="max-h-60 overflow-y-auto divide-y divide-link-border-subtle">
            {loading && options.length === 0 ? (
              <div className="px-3 py-3 text-xs text-link-text-muted flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-link-deep" />
                <span>Searching database...</span>
              </div>
            ) : options.length === 0 ? (
              <div className="px-3 py-3 text-xs text-link-text-muted">
                No matching records found. Try another name, ID, or mobile number.
              </div>
            ) : (
              options.map((opt, idx) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(opt)}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                    idx === activeIndex ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-link-text-strong truncate">{opt.label}</div>
                    {opt.sublabel && (
                      <div className="text-[11px] text-link-text-muted truncate">{opt.sublabel}</div>
                    )}
                  </div>
                  {opt.badge && (
                    <span className="px-1.5 py-0.5 rounded bg-link-surface-alt text-[10px] font-mono text-link-text shrink-0">
                      {opt.badge}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>

          {total > options.length && (
            <div className="px-3 py-1.5 bg-link-surface-alt border-t border-link-border-subtle text-[11px] text-link-text-muted">
              Showing top {options.length} of {total.toLocaleString()} matches — keep typing to narrow
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* --------------------- SPECIALIZED COOPERATIVE PICKERS --------------------- */

export interface BroadcastContactOptionMeta {
  id: number;
  full_name: string;
  membership_number: string;
  mobile_number: string;
  email: string;
  branch: string;
  area_municipality: string;
  membership_status: string;
}

export function MemberContactPicker({
  value,
  selectedLabel,
  onChange,
  placeholder = 'Search member by name, ref #, mobile, or branch...',
  emptyOptionLabel,
  disabled,
  required,
  compact,
  className,
}: {
  value: number | '';
  selectedLabel?: string;
  onChange: (contact: BroadcastContactOptionMeta | null) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const fetchMembers = useCallback(async (q: string) => {
    const params = new URLSearchParams({ limit: '20' });
    if (q) params.set('q', q);
    const res = await apiGet<{ contacts: BroadcastContactOptionMeta[]; total: number }>(
      `/api/broadcasts/contacts?${params.toString()}`
    );
    return {
      total: res.total,
      options: res.contacts.map((c) => ({
        id: c.id,
        label: c.full_name,
        sublabel: [
          c.membership_number || 'No Ref #',
          c.mobile_number || c.email || 'No contact',
          c.branch || c.area_municipality,
        ]
          .filter(Boolean)
          .join(' · '),
        badge: c.membership_status,
        meta: c,
      })),
    };
  }, []);

  return (
    <AsyncEntityPicker<BroadcastContactOptionMeta>
      value={value}
      selectedLabel={selectedLabel}
      onChange={(opt) => onChange(opt?.meta ?? null)}
      fetchOptions={fetchMembers}
      placeholder={placeholder}
      emptyOptionLabel={emptyOptionLabel}
      disabled={disabled}
      required={required}
      compact={compact}
      className={className}
      ariaLabel="Search cooperative member"
    />
  );
}

export interface StaffOptionMeta {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  department_code?: string | null;
  department_name?: string | null;
  position_title?: string | null;
}

export function StaffPicker({
  value,
  selectedLabel,
  onChange,
  departmentId,
  excludeUserId,
  placeholder = 'Search staff by name, code, or email...',
  emptyOptionLabel = 'Unassigned',
  disabled,
  required,
  compact,
  className,
}: {
  value: number | string | '';
  selectedLabel?: string;
  onChange: (staff: StaffOptionMeta | null) => void;
  departmentId?: number | null;
  excludeUserId?: number | null;
  placeholder?: string;
  emptyOptionLabel?: string;
  disabled?: boolean;
  required?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const fetchStaff = useCallback(
    async (q: string) => {
      const params = new URLSearchParams({ status: 'active', limit: '20' });
      if (q) params.set('q', q);
      if (departmentId) params.set('departmentId', String(departmentId));
      const res = await apiGet<{ employees: StaffOptionMeta[]; total?: number }>(
        `/api/org/employees?${params.toString()}`
      );
      const filtered = excludeUserId
        ? res.employees.filter((e) => e.id !== excludeUserId)
        : res.employees;
      return {
        total: res.total ?? filtered.length,
        options: filtered.map((e) => ({
          id: e.id,
          label: e.full_name,
          sublabel: [e.employee_code, e.department_name || e.department_code, e.position_title]
            .filter(Boolean)
            .join(' · '),
          badge: e.department_code || 'HQ',
          meta: e,
        })),
      };
    },
    [departmentId, excludeUserId]
  );

  return (
    <AsyncEntityPicker<StaffOptionMeta>
      value={value}
      selectedLabel={selectedLabel}
      onChange={(opt) => onChange(opt?.meta ?? null)}
      fetchOptions={fetchStaff}
      placeholder={placeholder}
      emptyOptionLabel={emptyOptionLabel}
      disabled={disabled}
      required={required}
      compact={compact}
      className={className}
      ariaLabel="Search cooperative staff"
    />
  );
}
