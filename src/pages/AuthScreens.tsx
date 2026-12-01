import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiPost } from '../lib/api.ts';
import { inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from '../components/ui/Primitives.tsx';
import campusAtriumImg from '../assets/images/cooperative_campus_atrium_1795318353063.jpg';
import emblemMarkImg from '../assets/images/cooperative_emblem_mark_1795318307648.jpg';

type AuthView = 'login' | 'recovery' | 'mfa';

export function AuthScreens({ onGoToMemberPortal }: { onGoToMemberPortal?: () => void }) {
  const { bootstrapStatus, completeLoginWithToken, refreshBootstrapStatus } = useAuth();
  const [view, setView] = useState<AuthView>('login');
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Bootstrap initial admin state
  const [fullName, setFullName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('EMP-0001');
  const [bootstrapPasscode, setBootstrapPasscode] = useState('');

  // MFA challenge state
  const [challengeToken, setChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');

  // Recovery state
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const needsSetup = Boolean(bootstrapStatus?.needsInitialSetup && bootstrapStatus.totalUsers === 0);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      const res = await apiPost<{ token: string }>('/api/auth/bootstrap', {
        fullName,
        email,
        employeeCode,
        password,
        bootstrapPasscode: bootstrapPasscode || undefined,
      });
      await completeLoginWithToken(res.token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await refreshBootstrapStatus().catch(() => {});
        setInfoMsg(err.message);
        setView('login');
      } else {
        setError(err instanceof ApiError ? err.message : 'Unable to initialize administrator account.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      const res = await apiPost<{ mfaRequired: boolean; challengeToken?: string; token?: string }>(
        '/api/auth/login',
        { email, password }
      );
      if (res.mfaRequired && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setView('mfa');
      } else if (res.token) {
        await completeLoginWithToken(res.token);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiPost<{ token: string }>('/api/auth/mfa/verify', {
        challengeToken,
        code: mfaCode,
      });
      await completeLoginWithToken(res.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoveryRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      const res = await apiPost<{ message: string }>('/api/auth/recovery/request', {
        email: recoveryEmail,
      });
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit recovery request.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      const res = await apiPost<{ message: string }>('/api/auth/recovery/reset', {
        token: resetToken,
        newPassword,
      });
      setInfoMsg(res.message);
      setView('login');
      setResetToken('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F5] flex items-center justify-center p-4 sm:p-8">
      <div className="qp-page-enter w-full max-w-5xl bg-white border border-[#E2E5E2] rounded-2xl shadow-[0_12px_36px_rgba(30,36,30,0.08)] overflow-hidden grid grid-cols-1 lg:grid-cols-2">
        {/* Left institutional visual panel */}
        <div className="relative min-h-[260px] lg:min-h-[600px] bg-[#1F3A22] flex flex-col justify-between overflow-hidden">
          <img
            src={campusAtriumImg}
            alt="QPSTEMPC Headquarters Workspace"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#132615]/95 via-[#1B3A1E]/60 to-[#132615]/55" />

          <div className="relative z-10 p-7 flex items-center gap-3">
            <img
              src={emblemMarkImg}
              alt="QPSTEMPC Emblem"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover bg-white p-0.5 shadow-sm"
            />
            <div>
              <p className="font-display font-bold text-white text-lg tracking-tight">QPSTEMPC LINK</p>
              <p className="text-xs text-[#D4EED0]">Integrated Cooperative Operations Platform</p>
            </div>
          </div>

          <div className="relative z-10 p-7 space-y-3 text-white">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold leading-tight text-balance">
              The Digital Backbone of QPSTEMPC.
            </h1>
            <p className="text-sm text-[#E4F0E3] leading-relaxed max-w-md">
              Unified departmental workspaces, accountable workflows, document governance, research analytics, and executive reporting across all twelve cooperative units.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#C6DEC4]">
              <span>12 Departments</span>
              <span aria-hidden="true">·</span>
              <span>Role-Based Governance</span>
              <span aria-hidden="true">·</span>
              <span>Auditable Workflows</span>
            </div>
          </div>
        </div>

        {/* Right authentication form panel */}
        <div className="p-7 sm:p-10 flex flex-col justify-center">
          {error && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
            >
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="mb-4 px-3.5 py-2.5 rounded-md bg-[#EEF7EA] border border-[#C5E1B8] text-xs text-[#2E7D32]">
              {infoMsg}
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div>
                <div className="flex items-center gap-2 text-[#2E7D32] mb-1">
                  <ShieldCheck className="w-4 h-4" />
                  <span className="text-xs font-semibold">Initial System Setup</span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#1E241E]">
                  Claim System Administrator Account
                </h2>
                <p className="text-xs text-[#6B726B] mt-1">
                  No administrator account exists yet. Create the first System Administrator credential to initialize QPSTEMPC LINK. This setup permanently locks after completion.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass} htmlFor="setup-name">Full Name</label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Maria Santos"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="setup-code">Employee Code</label>
                  <input
                    id="setup-code"
                    type="text"
                    required
                    value={employeeCode}
                    onChange={(e) => setEmployeeCode(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass} htmlFor="setup-email">Work Email</label>
                <input
                  id="setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@qpstempc.org"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass} htmlFor="setup-pass">Password (minimum 10 characters)</label>
                <input
                  id="setup-pass"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>

              {bootstrapStatus?.requiresBootstrapPasscode && (
                <div>
                  <label className={labelClass} htmlFor="setup-passcode">Bootstrap Passcode</label>
                  <input
                    id="setup-passcode"
                    type="password"
                    required
                    value={bootstrapPasscode}
                    onChange={(e) => setBootstrapPasscode(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}

              <button type="submit" disabled={busy} className={`${primaryBtnClass} w-full py-2.5`}>
                {busy ? 'Initializing System...' : 'Initialize System Administrator'}
              </button>
            </form>
          ) : view === 'mfa' ? (
            <form onSubmit={handleMfaVerify} className="space-y-4">
              <div>
                <div className="flex items-center gap-2 text-[#2E7D32] mb-1">
                  <KeyRound className="w-4 h-4" />
                  <span className="text-xs font-semibold">Multi-Factor Authentication</span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#1E241E]">
                  Enter Verification Code
                </h2>
                <p className="text-xs text-[#6B726B] mt-1">
                  Provide the 6-digit code from your authenticator app or an unused backup code.
                </p>
              </div>

              <div>
                <label className={labelClass} htmlFor="mfa-code">Authenticator / Backup Code</label>
                <input
                  id="mfa-code"
                  type="text"
                  required
                  autoFocus
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  className={`${inputClass} font-mono tracking-wider`}
                />
              </div>

              <div className="flex items-center gap-2">
                <button type="submit" disabled={busy} className={`${primaryBtnClass} flex-1`}>
                  {busy ? 'Verifying...' : 'Verify & Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setMfaCode('');
                  }}
                  className={secondaryBtnClass}
                >
                  Back
                </button>
              </div>
            </form>
          ) : view === 'recovery' ? (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#1E241E]">
                  Password Recovery
                </h2>
                <p className="text-xs text-[#6B726B] mt-1">
                  Request a password reset or apply a one-time recovery token issued by your System Administrator.
                </p>
              </div>

              <form onSubmit={handleRecoveryRequest} className="space-y-3 pb-5 border-b border-[#ECEEEC]">
                <div>
                  <label className={labelClass} htmlFor="rec-email">Account Email</label>
                  <input
                    id="rec-email"
                    type="email"
                    required
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="name@qpstempc.org"
                    className={inputClass}
                  />
                </div>
                <button type="submit" disabled={busy} className={secondaryBtnClass}>
                  Request Recovery
                </button>
              </form>

              <form onSubmit={handleRecoveryReset} className="space-y-3">
                <div>
                  <label className={labelClass} htmlFor="rec-token">One-Time Recovery Token</label>
                  <input
                    id="rec-token"
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="rec-pass">New Password (min 10 chars)</label>
                  <input
                    id="rec-pass"
                    type="password"
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button type="submit" disabled={busy} className={primaryBtnClass}>
                    Reset Password
                  </button>
                  <button type="button" onClick={() => setView('login')} className={secondaryBtnClass}>
                    Return to Sign In
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              {onGoToMemberPortal && (
                <div className="grid grid-cols-2 p-1 rounded-lg bg-[#F3F5F3] border border-[#E2E5E2] text-xs font-semibold">
                  <button
                    type="button"
                    onClick={onGoToMemberPortal}
                    className="py-1.5 px-3 rounded-md text-[#5F665F] hover:text-[#1E241E] text-center transition-colors"
                  >
                    Member Portal
                  </button>
                  <div className="py-1.5 px-3 rounded-md bg-white text-[#2E7D32] shadow-xs text-center">
                    Staff (LINK Internal)
                  </div>
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 text-[#2E7D32] mb-1">
                  <Lock className="w-4 h-4" />
                  <span className="text-xs font-semibold">Authorized Personnel Access</span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#1E241E]">
                  Sign In to QPSTEMPC LINK
                </h2>
                <p className="text-xs text-[#6B726B] mt-1">
                  Enter your organizational staff credentials to access your cooperative workspace.
                </p>
              </div>

              <div>
                <label className={labelClass} htmlFor="login-email">Email Address</label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="employee@qpstempc.org"
                  className={inputClass}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[#424242]" htmlFor="login-pass">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfoMsg('');
                      setView('recovery');
                    }}
                    className="text-xs text-[#2E7D32] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="login-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>

              <button type="submit" disabled={busy} className={`${primaryBtnClass} w-full py-2.5`}>
                {busy ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          )}
          {onGoToMemberPortal && (
            <div className="mt-5 pt-4 border-t border-[#ECEEEC] text-center">
              <button
                type="button"
                onClick={onGoToMemberPortal}
                className="text-xs font-medium text-[#2E7D32] hover:underline"
              >
                ← Return to QPSTEMPC LINK Member Portal
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
