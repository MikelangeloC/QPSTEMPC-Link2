import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Smartphone } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useFeedback } from '../context/FeedbackContext.tsx';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../lib/api.ts';
import { getStaffTheme, type StaffThemeId } from '../lib/staffThemes.ts';
import { StaffThemeGallery } from '../components/layout/StaffThemePicker.tsx';
import {
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  PageHeader,
  Panel,
  primaryBtnClass,
  secondaryBtnClass,
  StatusIndicator,
} from '../components/ui/Primitives.tsx';

/* -------------------------------------------------------------------------- */
/* Screen 32: Profile, MFA Security & Preferences                             */
/* -------------------------------------------------------------------------- */

export function ProfilePreferencesPage() {
  const { user, preferences, staffTheme, setStaffTheme, refreshProfile } = useAuth();
  const feedback = useFeedback();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [officeLocation, setOfficeLocation] = useState(user?.officeLocation || '');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [mfaSetup, setMfaSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [disableMfaPassword, setDisableMfaPassword] = useState('');

  const [emailNotif, setEmailNotif] = useState(Boolean(preferences?.email_notifications ?? 1));
  const [inAppNotif, setInAppNotif] = useState(Boolean(preferences?.in_app_notifications ?? 1));
  const [digestFreq, setDigestFreq] = useState(preferences?.digest_frequency || 'daily');
  const [compactTables, setCompactTables] = useState(Boolean(preferences?.compact_tables ?? 0));
  const [savingTheme, setSavingTheme] = useState(false);

  const [sessions, setSessions] = useState<Array<{ id: number; device_label: string; ip_address: string; last_active_at: string; isCurrent: boolean }>>([]);
  const [loginHistory, setLoginHistory] = useState<Array<{ id: number; success: number; failure_reason: string; ip_address: string; mfa_used: number; created_at: string }>>([]);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadSecurity = useCallback(async () => {
    try {
      const [sRes, hRes] = await Promise.all([
        apiGet<{ sessions: typeof sessions }>('/api/auth/sessions'),
        apiGet<{ history: typeof loginHistory }>('/api/auth/login-history'),
      ]);
      setSessions(sRes.sessions);
      setLoginHistory(hRes.history);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    loadSecurity();
  }, [loadSecurity]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setPhone(user.phone || '');
      setOfficeLocation(user.officeLocation || '');
    }
    if (preferences) {
      setEmailNotif(Boolean(preferences.email_notifications));
      setInAppNotif(Boolean(preferences.in_app_notifications));
      setDigestFreq(preferences.digest_frequency);
      setCompactTables(Boolean(preferences.compact_tables));
    }
  }, [user, preferences]);

  const handleThemeChange = async (themeId: StaffThemeId) => {
    setError('');
    setSavingTheme(true);
    try {
      await setStaffTheme(themeId);
      const chosen = getStaffTheme(themeId);
      feedback.success(`Workspace theme updated to ${chosen.name}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save workspace theme.');
    } finally {
      setSavingTheme(false);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiPatch('/api/auth/me/profile', { fullName, phone, officeLocation });
      await refreshProfile();
      setNotice('Profile details updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update profile.');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiPost('/api/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      await refreshProfile();
      setNotice('Password changed successfully.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change password.');
    }
  };

  const startMfaSetup = async () => {
    setError('');
    setNotice('');
    const res = await apiPost<{ secret: string; qrDataUrl: string }>('/api/auth/mfa/setup');
    setMfaSetup(res);
    setBackupCodes([]);
  };

  const enableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiPost<{ enabled: boolean; backupCodes: string[] }>('/api/auth/mfa/enable', {
        code: mfaCode.trim(),
      });
      setBackupCodes(res.backupCodes);
      setMfaSetup(null);
      setMfaCode('');
      await refreshProfile();
      setNotice('Two-Factor Authentication (TOTP MFA) is now active on your account.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid verification code.');
    }
  };

  const disableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiPost('/api/auth/mfa/disable', { password: disableMfaPassword });
      setDisableMfaPassword('');
      await refreshProfile();
      setNotice('MFA has been disabled.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to disable MFA.');
    }
  };

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    await apiPut('/api/auth/preferences', {
      emailNotifications: emailNotif,
      inAppNotifications: inAppNotif,
      digestFrequency: digestFreq,
      compactTables,
      theme: staffTheme,
    });
    await refreshProfile();
    setNotice('Notification and workspace preferences saved.');
  };

  const revokeSession = async (id: number, deviceLabel?: string) => {
    const ok = await feedback.confirm({
      title: 'Sign Out Active Session',
      message: `Are you sure you want to immediately terminate the active session${deviceLabel ? ` on "${deviceLabel}"` : ''}? The user on that device will need to sign in again.`,
      confirmLabel: 'Sign Out Session',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/auth/sessions/${id}`);
      await loadSecurity();
      feedback.success('Active session signed out.');
    } catch (err) {
      feedback.error(err instanceof ApiError ? err.message : 'Unable to revoke session.');
    }
  };

  const currentThemeDef = getStaffTheme(staffTheme);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile, Theme & Security"
        subtitle="Personalize your staff workspace theme, contact details, password rotation, TOTP authenticator MFA, active sessions, and notification preferences."
      />

      {error && <ErrorBanner message={error} />}
      {notice && (
        <div className="px-4 py-2.5 rounded-md bg-link-success-bg border border-link-success-border text-sm text-link-success">
          {notice}
        </div>
      )}

      <Panel
        title="Workspace Theme"
        subtitle={`Currently using ${currentThemeDef.name} (${currentThemeDef.mode === 'dark' ? 'Dark' : 'Light'}). Themes apply to your internal staff workspace and sync across sessions without changing the public Member Portal.`}
      >
        <StaffThemeGallery
          activeTheme={staffTheme}
          saving={savingTheme}
          onSelectTheme={(id) => void handleThemeChange(id)}
        />
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Profile Details">
          <form onSubmit={saveProfile} className="space-y-4">
            <div className="text-xs text-link-text-muted">
              Employee Code: <span className="font-mono text-link-text-strong">{user?.employeeCode}</span> · Role:{' '}
              <span className="font-medium text-link-text-strong">{user?.roleName}</span>
            </div>
            <div>
              <label className={labelClass}>Full Name</label>
              <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Phone / Local Extension</label>
                <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Office / Satellite Location</label>
                <input type="text" value={officeLocation} onChange={(e) => setOfficeLocation(e.target.value)} className={inputClass} />
              </div>
            </div>
            <button type="submit" className={primaryBtnClass}>Update Profile</button>
          </form>
        </Panel>

        <Panel title="Change Password">
          <form onSubmit={changePassword} className="space-y-4">
            <div>
              <label className={labelClass}>Current Password</label>
              <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className={labelClass}>New Password (min 10 characters)</label>
              <input type="password" minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} required />
            </div>
            <button type="submit" className={primaryBtnClass}>
              <KeyRound className="w-4 h-4" />
              <span>Rotate Password</span>
            </button>
          </form>
        </Panel>

        <Panel title="Multi-Factor Authentication (TOTP)">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm">
                <Smartphone className="w-4 h-4 text-link-deep" />
                <span className="font-medium text-link-text-strong">Authenticator App Status</span>
              </div>
              <StatusIndicator status={user?.mfaEnabled ? 'active' : 'pending'} />
            </div>

            {!user?.mfaEnabled && !mfaSetup && (
              <button type="button" onClick={startMfaSetup} className={primaryBtnClass}>
                <ShieldCheck className="w-4 h-4" />
                <span>Set Up Authenticator MFA</span>
              </button>
            )}

            {mfaSetup && (
              <form onSubmit={enableMfa} className="space-y-3 border-t border-link-border-subtle pt-3">
                <p className="text-xs text-link-text">
                  Scan this QR code in Google Authenticator, Microsoft Authenticator, or 1Password, then enter the 6-digit code.
                </p>
                <div className="flex items-center gap-4">
                  <img src={mfaSetup.qrDataUrl} alt="MFA Setup QR Code" className="w-32 h-32 border border-link-border-strong rounded bg-white p-1" />
                  <div className="text-xs space-y-1">
                    <p className="text-link-text-muted">Manual Setup Secret:</p>
                    <p className="font-mono bg-link-canvas px-2 py-1 rounded break-all text-link-text-strong">{mfaSetup.secret}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit code"
                    className={`${inputClass} font-mono tracking-widest`}
                    required
                  />
                  <button type="submit" className={primaryBtnClass}>Verify & Enable</button>
                </div>
              </form>
            )}

            {backupCodes.length > 0 && (
              <div className="p-3.5 rounded bg-link-warning-bg border border-link-warning-border space-y-2">
                <p className="text-xs font-semibold text-link-warning">
                  Save these single-use backup codes securely (shown once):
                </p>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-xs text-link-text-strong">
                  {backupCodes.map((c) => (
                    <span key={c} className="bg-link-surface px-2 py-1 rounded border border-link-warning-border">{c}</span>
                  ))}
                </div>
              </div>
            )}

            {user?.mfaEnabled && (
              <form onSubmit={disableMfa} className="space-y-3 border-t border-link-border-subtle pt-3">
                <label className={labelClass}>Confirm Password to Disable MFA</label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={disableMfaPassword}
                    onChange={(e) => setDisableMfaPassword(e.target.value)}
                    className={inputClass}
                    required
                  />
                  <button type="submit" className={secondaryBtnClass}>Disable MFA</button>
                </div>
              </form>
            )}
          </div>
        </Panel>

        <Panel title="Workspace & Notification Preferences">
          <form onSubmit={savePreferences} className="space-y-4">
            <label className="flex items-center gap-2.5 text-sm text-link-text">
              <input type="checkbox" checked={inAppNotif} onChange={(e) => setInAppNotif(e.target.checked)} />
              <span>Enable in-app operational notifications</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-link-text">
              <input type="checkbox" checked={emailNotif} onChange={(e) => setEmailNotif(e.target.checked)} />
              <span>Enable email notifications (when SMTP relay is configured)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-link-text">
              <input type="checkbox" checked={compactTables} onChange={(e) => setCompactTables(e.target.checked)} />
              <span>Use compact operational table density</span>
            </label>
            <div>
              <label className={labelClass}>Digest Frequency</label>
              <select value={digestFreq} onChange={(e) => setDigestFreq(e.target.value)} className={inputClass}>
                <option value="immediate">Immediate</option>
                <option value="daily">Daily Summary</option>
                <option value="weekly">Weekly Summary</option>
              </select>
            </div>
            <button type="submit" className={primaryBtnClass}>Save Preferences</button>
          </form>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Your Active Sessions">
          <div className="divide-y divide-link-border-subtle">
            {sessions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-link-text-strong">
                    {s.device_label} {s.isCurrent && <span className="text-link-deep">(Current)</span>}
                  </div>
                  <div className="text-link-text-muted">
                    IP {s.ip_address} · Last active {formatDateTime(s.last_active_at)}
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => void revokeSession(s.id, s.device_label)}
                    className="text-link-danger hover:underline font-medium"
                  >
                    Sign Out Session
                  </button>
                )}
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Recent Login History">
          <div className="divide-y divide-link-border-subtle max-h-60 overflow-y-auto">
            {loginHistory.map((h) => (
              <div key={h.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className={h.success ? 'text-link-success font-medium' : 'text-link-danger font-medium'}>
                    {h.success ? 'Successful Sign-In' : `Failed: ${h.failure_reason}`}
                  </span>
                  <div className="text-link-text-muted">
                    IP {h.ip_address} {h.mfa_used ? '· MFA Verified' : ''}
                  </div>
                </div>
                <span className="text-link-text-muted shrink-0">{formatDateTime(h.created_at)}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
