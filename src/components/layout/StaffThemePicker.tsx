import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
import {
  STAFF_THEMES,
  getStaffTheme,
  type StaffThemeDefinition,
  type StaffThemeId,
} from '../../lib/staffThemes.ts';

function MiniThemePreview({ theme }: { theme: StaffThemeDefinition }) {
  const { preview } = theme;
  return (
    <div
      className="w-full h-24 rounded-md overflow-hidden border flex"
      style={{ backgroundColor: preview.canvas, borderColor: preview.border }}
      aria-hidden="true"
    >
      {/* Mini Sidebar */}
      <div
        className="w-11 shrink-0 p-1.5 flex flex-col gap-1.5 border-r"
        style={{ backgroundColor: preview.sidebar, borderColor: preview.border }}
      >
        <div className="h-2.5 w-6 rounded-sm" style={{ backgroundColor: preview.accent }} />
        <div
          className="h-2 w-full rounded-sm"
          style={{ backgroundColor: preview.tint, borderLeft: `2px solid ${preview.accent}` }}
        />
        <div className="h-1.5 w-7 rounded-sm opacity-45" style={{ backgroundColor: preview.textMuted }} />
        <div className="h-1.5 w-6 rounded-sm opacity-35" style={{ backgroundColor: preview.textMuted }} />
      </div>

      {/* Mini Workspace Body */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mini Header */}
        <div
          className="h-5 px-2 flex items-center justify-between border-b shrink-0"
          style={{ backgroundColor: preview.surface, borderColor: preview.border }}
        >
          <div className="h-1.5 w-12 rounded-sm opacity-75" style={{ backgroundColor: preview.textStrong }} />
          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preview.accent }} />
        </div>

        {/* Mini Cards */}
        <div className="p-2 flex-1 flex flex-col gap-1.5">
          <div
            className="flex-1 rounded border p-1.5 flex flex-col justify-between"
            style={{ backgroundColor: preview.surface, borderColor: preview.border }}
          >
            <div className="flex items-center justify-between gap-1">
              <div className="h-1.5 w-14 rounded-sm" style={{ backgroundColor: preview.textStrong }} />
              <div className="h-2 w-6 rounded-sm" style={{ backgroundColor: preview.accent }} />
            </div>
            <div className="flex items-center gap-1">
              <div className="h-1.5 flex-1 rounded-sm opacity-30" style={{ backgroundColor: preview.textMuted }} />
              <div className="h-1.5 w-8 rounded-sm" style={{ backgroundColor: preview.accentBright }} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 h-4">
            <div
              className="rounded border"
              style={{ backgroundColor: preview.surface, borderColor: preview.border }}
            />
            <div
              className="rounded border"
              style={{ backgroundColor: preview.tint, borderColor: preview.border }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function StaffThemeHeaderMenu({
  activeTheme,
  onSelectTheme,
  onOpenPreferences,
}: {
  activeTheme: StaffThemeId;
  onSelectTheme: (themeId: StaffThemeId) => void;
  onOpenPreferences: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const current = getStaffTheme(activeTheme);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const lightThemes = STAFF_THEMES.filter((t) => t.mode === 'light');
  const darkThemes = STAFF_THEMES.filter((t) => t.mode === 'dark');

  const handlePick = (id: StaffThemeId) => {
    onSelectTheme(id);
    setOpen(false);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Workspace theme: ${current.name}`}
        title={`Theme: ${current.name}`}
        className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-md border border-transparent hover:border-link-border hover:bg-link-surface-hover text-link-text-muted hover:text-link-deep transition-colors"
      >
        <Palette className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Choose workspace theme"
          className="qp-dropdown-enter absolute right-0 mt-1.5 w-72 bg-link-surface border border-link-border-strong rounded-lg shadow-[0_10px_28px_rgba(0,0,0,0.16)] py-2 z-50"
        >
          <div className="px-3.5 pb-2 border-b border-link-border-subtle flex items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-semibold text-link-text-strong">Workspace Theme</p>
              <p className="text-[11px] text-link-text-muted">Saved to your staff account</p>
            </div>
            <span className="text-[11px] text-link-text-muted whitespace-nowrap">
              {current.mode === 'dark' ? 'Dark' : 'Light'}
            </span>
          </div>

          <div className="py-1.5 px-2 space-y-2.5 max-h-[70vh] overflow-y-auto">
            <div>
              <p className="px-2 pb-1 text-[11px] font-medium text-link-text-muted flex items-center gap-1.5">
                <Sun className="w-3 h-3" aria-hidden="true" />
                <span>Light Themes</span>
              </p>
              <div className="space-y-0.5">
                {lightThemes.map((t) => {
                  const selected = t.id === activeTheme;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => handlePick(t.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-md text-left transition-colors ${
                        selected
                          ? 'bg-link-tint text-link-deep font-semibold'
                          : 'text-link-text hover:bg-link-surface-hover hover:text-link-text-strong'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="inline-flex items-center -space-x-1 shrink-0"
                          aria-hidden="true"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border"
                            style={{ backgroundColor: t.preview.canvas, borderColor: t.preview.border }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/60"
                            style={{ backgroundColor: t.preview.accent }}
                          />
                        </span>
                        <span className="text-[12.5px] truncate">{t.name}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0 text-link-deep" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-1 border-t border-link-border-subtle">
              <p className="px-2 pb-1 text-[11px] font-medium text-link-text-muted flex items-center gap-1.5">
                <Moon className="w-3 h-3" aria-hidden="true" />
                <span>Dark Themes</span>
              </p>
              <div className="space-y-0.5">
                {darkThemes.map((t) => {
                  const selected = t.id === activeTheme;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => handlePick(t.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-md text-left transition-colors ${
                        selected
                          ? 'bg-link-tint text-link-deep font-semibold'
                          : 'text-link-text hover:bg-link-surface-hover hover:text-link-text-strong'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="inline-flex items-center -space-x-1 shrink-0"
                          aria-hidden="true"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border"
                            style={{ backgroundColor: t.preview.canvas, borderColor: t.preview.border }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/30"
                            style={{ backgroundColor: t.preview.accentBright }}
                          />
                        </span>
                        <span className="text-[12.5px] truncate">{t.name}</span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0 text-link-deep" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-2 pt-1.5 mt-1 border-t border-link-border-subtle">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenPreferences();
              }}
              className="w-full text-left px-2 py-1.5 rounded-md text-[12px] font-medium text-link-deep hover:bg-link-tint transition-colors"
            >
              Open appearance & display preferences
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function StaffThemeGallery({
  activeTheme,
  saving = false,
  onSelectTheme,
}: {
  activeTheme: StaffThemeId;
  saving?: boolean;
  onSelectTheme: (themeId: StaffThemeId) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Staff workspace themes"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
    >
      {STAFF_THEMES.map((theme) => {
        const selected = theme.id === activeTheme;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={saving}
            onClick={() => onSelectTheme(theme.id)}
            className={`group text-left rounded-lg border p-3.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link-deep ${
              selected
                ? 'border-link-deep bg-link-tint'
                : 'border-link-border bg-link-surface hover:border-link-border-strong hover:bg-link-surface-alt'
            }`}
          >
            <MiniThemePreview theme={theme} />

            <div className="mt-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-link-text-strong truncate">
                  {theme.name}
                </p>
                <p className="text-[11.5px] text-link-text-muted mt-0.5 leading-snug">
                  {theme.mode === 'dark' ? 'Dark mode' : 'Light mode'}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {theme.id === 'cooperative-green' ? 'Default' : 'Staff theme'}
                </p>
              </div>
              <span
                className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 border transition-colors ${
                  selected
                    ? 'bg-link-accent-bg border-link-accent-bg text-white'
                    : 'border-link-border-strong bg-link-surface text-transparent'
                }`}
                aria-hidden="true"
              >
                <Check className="w-3 h-3" />
              </span>
            </div>

            <p className="mt-1.5 text-[12px] text-link-text-muted leading-relaxed">
              {theme.tagline}
            </p>
          </button>
        );
      })}
    </div>
  );
}
