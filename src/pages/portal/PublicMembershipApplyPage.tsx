import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileUp,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { MemberShell } from '../../components/portal/MemberShell.tsx';
import {
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { ApiError, memberApiPost } from '../../lib/api.ts';

const BRANCH_OPTIONS = [
  'Lucena Main Office',
  'Gumaca Satellite Office',
  'Candelaria Satellite Office',
  'San Pablo City Satellite Office',
  'Tayabas',
  'Sariaya',
  'Pagbilao',
];

const OFFICIAL_MEMBERSHIP_CHECKLIST = [
  'Original Service Record (OSR)',
  'Official Payroll Slip — 3 consecutive months (APDS) or latest month (VSATM)',
  'Photocopy of DepEd ID and PRC ID',
  '2×2 ID Picture',
  'LandBank Statement of Account (required for VSATM payment scheme)',
];

const EMPLOYMENT_TYPES = [
  'DepEd Teaching Personnel',
  'DepEd Non-Teaching Personnel',
  'Government / LGU Employee',
  'Private School Educator',
  'Associate / Private Sector',
  'Retired DepEd Personnel',
];

const MEMBERSHIP_STEPS = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'pmes_scheduled', label: 'PMES' },
  { key: 'approved', label: 'Approved' },
];

function getStepIndex(status: string): number {
  if (status === 'approved') return 3;
  if (status === 'pmes_scheduled') return 2;
  if (status === 'under_review' || status === 'needs_documents') return 1;
  return 0;
}

export function PublicMembershipApplyPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const initialTab =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('tab') === 'track'
      ? 'track'
      : 'apply';

  const [tab, setTab] = useState<'apply' | 'track'>(initialTab);

  // 4-step wizard state
  const [step, setStep] = useState(1);
  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [civilStatus, setCivilStatus] = useState('Single');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [homeAddress, setHomeAddress] = useState('');

  const [employmentType, setEmploymentType] = useState(EMPLOYMENT_TYPES[0]);
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [schoolOrAgency, setSchoolOrAgency] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [preferredBranch, setPreferredBranch] = useState(BRANCH_OPTIONS[0]);
  const [pmesSchedulePref, setPmesSchedulePref] = useState('Saturday Morning (Online / Branch)');

  const [beneficiaries, setBeneficiaries] = useState<Array<{ name: string; relationship: string }>>([
    { name: '', relationship: 'Spouse' },
  ]);
  const [files, setFiles] = useState<File[]>([]);
  const [privacyConsent, setPrivacyConsent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedApp, setSubmittedApp] = useState<{
    referenceCode: string;
    fullName: string;
    preferredBranch: string;
    attachmentsUploaded: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Tracker state
  const [trackRef, setTrackRef] = useState('');
  const [trackVerify, setTrackVerify] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackResult, setTrackResult] = useState<{
    application: {
      referenceCode: string;
      fullName: string;
      preferredBranch: string;
      pmesSchedulePref: string;
      pmesCompleted: boolean;
      status: string;
      issuedMembershipNumber: string;
      reviewerRemarks: string;
      createdAt: string;
      updatedAt: string;
    };
    history: Array<{
      id: number;
      action: string;
      from_status: string;
      to_status: string;
      notes: string;
      created_at: string;
    }>;
  } | null>(null);

  useEffect(() => {
    const qTab = new URLSearchParams(window.location.search).get('tab');
    if (qTab === 'track') setTab('track');
  }, []);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    setFiles((prev) => [...prev, ...picked].slice(0, 5));
    e.target.value = '';
  };

  const validateStep = (s: number): string | null => {
    if (s === 1) {
      if (fullName.trim().length < 3) return 'Please enter your complete full name.';
      if (!dateOfBirth) return 'Please select your date of birth.';
      const parsedDate = new Date(`${dateOfBirth}T00:00:00`);
      const today = new Date();
      const earliestAllowed = new Date(today.getFullYear() - 120, today.getMonth(), today.getDate());
      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate >= today ||
        parsedDate < earliestAllowed
      ) {
        return 'Please enter a valid date of birth.';
      }
      if (mobileNumber.trim().length < 10) return 'Please provide a valid mobile number (e.g., 09171234567).';
      if (homeAddress.trim().length < 5) return 'Please enter your current home address.';
    }
    if (s === 2) {
      if (schoolOrAgency.trim().length < 2) return 'Please enter your school, division, or office/agency.';
    }
    return null;
  };

  const goNextStep = () => {
    const err = validateStep(step);
    if (err) {
      setSubmitError(err);
      return;
    }
    setSubmitError('');
    setStep((prev) => Math.min(4, prev + 1));
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!privacyConsent) {
      setSubmitError('Please review and accept the Data Privacy & Membership Undertaking to submit.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('fullName', fullName.trim());
      fd.append('dateOfBirth', dateOfBirth);
      fd.append('civilStatus', civilStatus);
      fd.append('mobileNumber', mobileNumber.trim());
      fd.append('email', email.trim());
      fd.append('homeAddress', homeAddress.trim());
      fd.append('employmentType', employmentType);
      fd.append('employeeNumber', employeeNumber.trim());
      fd.append('schoolOrAgency', schoolOrAgency.trim());
      fd.append('monthlySalary', String(Number(monthlySalary) || 0));
      fd.append('preferredBranch', preferredBranch);
      fd.append('pmesSchedulePref', pmesSchedulePref.trim());
      fd.append(
        'beneficiariesJson',
        JSON.stringify(beneficiaries.filter((b) => b.name.trim().length > 0))
      );
      fd.append('privacyConsent', 'true');
      for (const f of files) {
        fd.append('files', f);
      }

      const res = await memberApiPost<{
        application: {
          referenceCode: string;
          fullName: string;
          preferredBranch: string;
          attachmentsUploaded: number;
        };
      }>('/api/applications/public/membership', fd);

      setSubmittedApp(res.application);
      setTrackRef(res.application.referenceCode);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Unable to submit membership application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackResult(null);
    setTracking(true);
    try {
      const res = await memberApiPost<NonNullable<typeof trackResult>>(
        '/api/applications/public/membership/track',
        {
          referenceCode: trackRef.trim(),
          verification: trackVerify.trim(),
        }
      );
      setTrackResult(res);
    } catch (err) {
      setTrackError(
        err instanceof ApiError
          ? err.message
          : 'No matching membership application found. Verify your Reference Code and Surname/Last 4 digits.'
      );
    } finally {
      setTracking(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <MemberShell currentPath="/portal/apply-membership" onNavigate={onNavigate} title="Apply for Membership">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Header & Mode Switch */}
        <section className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#2E7D32]">
                QPSTEMPC Online Membership Desk
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1E241E] mt-0.5">
                Become a Cooperative Member
              </h1>
              <p className="text-xs sm:text-sm text-[#6B726B] mt-1">
                Submit your membership application online, upload your ID, and track your PMES &amp; committee approval status anytime.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F5F5F5] border border-[#E2E5E2]">
            <button
              type="button"
              onClick={() => setTab('apply')}
              className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                tab === 'apply'
                  ? 'bg-white text-[#2E7D32] shadow-sm'
                  : 'text-[#6B726B] hover:text-[#1E241E]'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>New Application</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                tab === 'track'
                  ? 'bg-white text-[#2E7D32] shadow-sm'
                  : 'text-[#6B726B] hover:text-[#1E241E]'
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Track Application</span>
            </button>
          </div>
        </section>

        {/* TAB 1: NEW APPLICATION WIZARD */}
        {tab === 'apply' && (
          submittedApp ? (
            <section className="rounded-3xl bg-white border border-[#C5E1B8] p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#EEF7EA] text-[#2E7D32] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1E241E]">
                    Membership Application Received
                  </h2>
                  <p className="text-sm text-[#424242] mt-1">
                    Thank you, <strong>{submittedApp.fullName}</strong>. Your application for{' '}
                    <strong>{submittedApp.preferredBranch}</strong> has been queued for Membership Committee review.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#EEF7EA] border border-[#C5E1B8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#375A39]">Your Application Reference Code</p>
                  <p className="font-mono text-2xl font-bold text-[#1E241E] tabular-nums mt-0.5">
                    {submittedApp.referenceCode}
                  </p>
                  <p className="text-[11px] text-[#375A39] mt-0.5">
                    Save this code to check your PMES schedule and approval status.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(submittedApp.referenceCode)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#C5E1B8] text-xs font-semibold text-[#2E7D32] hover:bg-[#F7FCF5] inline-flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
                </button>
              </div>

              <div className="text-xs text-[#6B726B] space-y-1.5">
                <p className="font-semibold text-[#1E241E]">What happens next?</p>
                <p>1. Membership staff verify your identity documents ({submittedApp.attachmentsUploaded} file(s) uploaded).</p>
                <p>2. You will receive your Pre-Membership Education Seminar (PMES) schedule.</p>
                <p>3. Once approved, your official Membership Number will appear in the tracker so you can activate your full QPSTEMPC LINK account.</p>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTab('track')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628]"
                >
                  Track This Application
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#DCDCDC] bg-white text-sm font-medium text-[#424242] hover:bg-[#F5F5F5]"
                >
                  Return to Portal Home
                </button>
              </div>
            </section>
          ) : (
            <form
              onSubmit={handleSubmitApplication}
              className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-7 shadow-sm space-y-6"
            >
              {/* Guided Step Indicator */}
              <div className="grid grid-cols-4 gap-2">
                {[
                  { n: 1, label: 'Personal' },
                  { n: 2, label: 'Employment' },
                  { n: 3, label: 'Beneficiaries' },
                  { n: 4, label: 'Documents' },
                ].map((s) => (
                  <button
                    key={s.n}
                    type="button"
                    onClick={() => {
                      if (s.n < step) setStep(s.n);
                    }}
                    className={`rounded-xl px-2 py-2 text-center border text-xs transition-colors ${
                      step === s.n
                        ? 'bg-[#EEF7EA] border-[#6DBE45] text-[#2E7D32] font-semibold'
                        : step > s.n
                          ? 'bg-[#FAFAFA] border-[#C5E1B8] text-[#2E7D32]'
                          : 'bg-[#FAFAFA] border-[#E2E5E2] text-[#8A948A]'
                    }`}
                  >
                    <span className="font-mono">{s.n}.</span> {s.label}
                  </button>
                ))}
              </div>

              {submitError && <ErrorBanner message={submitError} />}

              {/* STEP 1: PERSONAL */}
              {step === 1 && (
                <div className="space-y-4">
                  <h2 className="font-display text-base font-semibold text-[#1E241E]">
                    Step 1: Personal Information
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Full Name (First, Middle, Last) *</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Maria Clara D. Santos"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Date of Birth *</label>
                      <input
                        type="date"
                        required
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Civil Status</label>
                      <select
                        value={civilStatus}
                        onChange={(e) => setCivilStatus(e.target.value)}
                        className={inputClass}
                      >
                        <option value="Single">Single</option>
                        <option value="Married">Married</option>
                        <option value="Widowed">Widowed</option>
                        <option value="Separated">Separated</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Mobile Number *</label>
                      <input
                        type="tel"
                        required
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="09171234567"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Email Address (Optional)</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@deped.gov.ph"
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Complete Home Address *</label>
                      <input
                        type="text"
                        required
                        value={homeAddress}
                        onChange={(e) => setHomeAddress(e.target.value)}
                        placeholder="House/Street, Barangay, Municipality/City, Quezon"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: EMPLOYMENT & BRANCH */}
              {step === 2 && (
                <div className="space-y-4">
                  <h2 className="font-display text-base font-semibold text-[#1E241E]">
                    Step 2: Employment &amp; Cooperative Branch
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Employment Category *</label>
                      <select
                        value={employmentType}
                        onChange={(e) => setEmploymentType(e.target.value)}
                        className={inputClass}
                      >
                        {EMPLOYMENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>DepEd / Employee Number (if applicable)</label>
                      <input
                        type="text"
                        value={employeeNumber}
                        onChange={(e) => setEmployeeNumber(e.target.value)}
                        placeholder="e.g., 4512345"
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>School / Division / Office or Agency *</label>
                      <input
                        type="text"
                        required
                        value={schoolOrAgency}
                        onChange={(e) => setSchoolOrAgency(e.target.value)}
                        placeholder="e.g., Quezon National High School — SDO Lucena"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Estimated Monthly Gross Income (PHP)</label>
                      <input
                        type="number"
                        min={0}
                        step="100"
                        value={monthlySalary}
                        onChange={(e) => setMonthlySalary(e.target.value)}
                        placeholder="e.g., 27000"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Preferred Servicing Branch *</label>
                      <select
                        value={preferredBranch}
                        onChange={(e) => setPreferredBranch(e.target.value)}
                        className={inputClass}
                      >
                        {BRANCH_OPTIONS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Preferred PMES Seminar Schedule</label>
                      <input
                        type="text"
                        value={pmesSchedulePref}
                        onChange={(e) => setPmesSchedulePref(e.target.value)}
                        placeholder="e.g., Saturday Morning Online, or Weekday Afternoon at Lucena Main"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: BENEFICIARIES */}
              {step === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[#1E241E]">
                        Step 3: Designated Beneficiaries
                      </h2>
                      <p className="text-xs text-[#6B726B] mt-0.5">
                        List up to 5 legal beneficiaries for your cooperative membership records.
                      </p>
                    </div>
                    {beneficiaries.length < 5 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBeneficiaries((prev) => [...prev, { name: '', relationship: 'Child' }])
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EEF7EA] text-[#2E7D32] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {beneficiaries.map((b, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end rounded-xl bg-[#FAFAFA] border border-[#E2E5E2] p-3"
                      >
                        <div className="sm:col-span-6">
                          <label className={labelClass}>Beneficiary Full Name</label>
                          <input
                            type="text"
                            value={b.name}
                            onChange={(e) =>
                              setBeneficiaries((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                              )
                            }
                            placeholder="Full Name"
                            className={inputClass}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className={labelClass}>Relationship</label>
                          <select
                            value={b.relationship}
                            onChange={(e) =>
                              setBeneficiaries((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, relationship: e.target.value } : row
                                )
                              )
                            }
                            className={inputClass}
                          >
                            <option value="Spouse">Spouse</option>
                            <option value="Child">Child</option>
                            <option value="Parent">Parent</option>
                            <option value="Sibling">Sibling</option>
                            <option value="Dependent">Other Dependent</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                          {beneficiaries.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setBeneficiaries((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remove beneficiary"
                              className="min-h-[40px] min-w-[40px] rounded-lg border border-[#E2E5E2] text-[#6B726B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 4: DOCUMENTS & CONSENT */}
              {step === 4 && (
                <div className="space-y-4">
                  <h2 className="font-display text-base font-semibold text-[#1E241E]">
                    Step 4: Official Documentary Requirements &amp; Undertaking
                  </h2>
                  <div className="rounded-2xl bg-[#F7FAF6] border border-[#DCE8D7] p-4 space-y-2.5">
                    <p className="text-xs font-semibold text-[#2E7D32]">
                      QPSTEMPC New Membership Checklist
                    </p>
                    <ol className="divide-y divide-[#E2ECE0] text-xs text-[#375A39]">
                      {OFFICIAL_MEMBERSHIP_CHECKLIST.map((item, idx) => (
                        <li key={item} className="py-1.5 first:pt-0 last:pb-0 flex items-start gap-2.5">
                          <span className="font-mono font-semibold text-[#2E7D32] tabular-nums shrink-0">
                            0{idx + 1}.
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <label className="block rounded-2xl border-2 border-dashed border-[#C5E1B8] bg-[#F7FCF5] p-5 text-center cursor-pointer hover:bg-[#EEF7EA] transition-colors">
                    <FileUp className="w-6 h-6 text-[#2E7D32] mx-auto" />
                    <p className="text-sm font-semibold text-[#1E241E] mt-2">
                      Tap to attach your documentary requirements
                    </p>
                    <p className="text-xs text-[#6B726B] mt-0.5">
                      Accepted: PDF, JPG, PNG · Up to 5 files
                    </p>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                      onChange={handleFilePick}
                      className="hidden"
                    />
                  </label>

                  {files.length > 0 && (
                    <div className="space-y-2">
                      {files.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between rounded-xl border border-[#E2E5E2] bg-[#FAFAFA] px-3 py-2 text-xs"
                        >
                          <span className="truncate font-medium text-[#1E241E]">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-[#B91C1C] hover:underline ml-3 shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <label className="flex items-start gap-3 rounded-2xl bg-[#FAFAFA] border border-[#E2E5E2] p-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={privacyConsent}
                      onChange={(e) => setPrivacyConsent(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[#2E7D32]"
                    />
                    <span className="text-xs text-[#424242] leading-relaxed">
                      I certify that all information provided is true and accurate. I consent to the collection and processing of my personal data by QPSTEMPC solely for membership evaluation and PMES onboarding in accordance with the Data Privacy Act of 2012.
                    </span>
                  </label>
                </div>
              )}

              {/* Navigation Footer */}
              <div className="flex items-center justify-between pt-3 border-t border-[#ECEEEC]">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError('');
                      setStep((prev) => prev - 1);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCDCDC] bg-white text-sm font-medium text-[#424242] hover:bg-[#F5F5F5] inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-[#6B726B] hover:text-[#1E241E]"
                  >
                    Cancel
                  </button>
                )}

                {step < 4 ? (
                  <button
                    type="button"
                    onClick={goNextStep}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] inline-flex items-center gap-1.5"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-60 inline-flex items-center gap-2"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>{submitting ? 'Submitting...' : 'Submit Membership Application'}</span>
                  </button>
                )}
              </div>
            </form>
          )
        )}

        {/* TAB 2: TRACK APPLICATION STATUS */}
        {tab === 'track' && (
          <div className="space-y-5">
            <form
              onSubmit={handleTrack}
              className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6 shadow-sm space-y-4"
            >
              <div>
                <h2 className="font-display text-base font-semibold text-[#1E241E]">
                  Check Membership Application Status
                </h2>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  Enter your Reference Code and Surname (or the last 4 digits of your registered mobile number).
                </p>
              </div>
              {trackError && <ErrorBanner message={trackError} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Reference Code *</label>
                  <input
                    type="text"
                    required
                    value={trackRef}
                    onChange={(e) => setTrackRef(e.target.value)}
                    placeholder="e.g., MEM-2026-0001"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Surname or Last 4 Digits of Mobile *</label>
                  <input
                    type="text"
                    required
                    value={trackVerify}
                    onChange={(e) => setTrackVerify(e.target.value)}
                    placeholder="e.g., Santos or 4567"
                    className={inputClass}
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={tracking}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-60 inline-flex items-center gap-2"
              >
                <Search className="w-4 h-4" />
                <span>{tracking ? 'Checking...' : 'Check Status'}</span>
              </button>
            </form>

            {trackResult && (
              <section className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#ECEEEC]">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#2E7D32]">
                      {trackResult.application.referenceCode}
                    </p>
                    <h3 className="font-display text-lg font-bold text-[#1E241E]">
                      {trackResult.application.fullName}
                    </h3>
                    <p className="text-xs text-[#6B726B]">
                      {trackResult.application.preferredBranch} · Submitted{' '}
                      {formatDateTime(trackResult.application.createdAt)}
                    </p>
                  </div>
                  <StatusIndicator status={trackResult.application.status} />
                </div>

                {/* Progress Stepper */}
                {trackResult.application.status !== 'declined' && (
                  <div className="grid grid-cols-4 gap-2">
                    {MEMBERSHIP_STEPS.map((st, idx) => {
                      const activeIdx = getStepIndex(trackResult.application.status);
                      const done = idx <= activeIdx;
                      return (
                        <div
                          key={st.key}
                          className={`rounded-xl p-2.5 text-center border text-xs ${
                            done
                              ? 'bg-[#EEF7EA] border-[#6DBE45] text-[#2E7D32] font-semibold'
                              : 'bg-[#FAFAFA] border-[#E2E5E2] text-[#8A948A]'
                          }`}
                        >
                          {st.label}
                        </div>
                      );
                    })}
                  </div>
                )}

                {trackResult.application.issuedMembershipNumber && (
                  <div className="rounded-2xl bg-[#EEF7EA] border border-[#C5E1B8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#2E7D32]">
                        Congratulations! Membership Approved
                      </p>
                      <p className="font-mono text-lg font-bold text-[#1E241E] mt-0.5">
                        Membership No: {trackResult.application.issuedMembershipNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/register')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] whitespace-nowrap"
                    >
                      Activate Member Account
                    </button>
                  </div>
                )}

                {trackResult.application.reviewerRemarks && (
                  <div className="rounded-2xl bg-[#FAFAFA] border border-[#E2E5E2] p-4">
                    <p className="text-xs font-semibold text-[#1E241E]">Membership Committee Remarks</p>
                    <p className="text-xs text-[#424242] mt-1">{trackResult.application.reviewerRemarks}</p>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#1E241E]">Application Timeline</p>
                  <div className="divide-y divide-[#ECEEEC] rounded-xl border border-[#E2E5E2] bg-[#FAFAFA] px-4">
                    {trackResult.history.map((h) => (
                      <div key={h.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <p className="text-xs text-[#1E241E]">{h.notes}</p>
                        <span className="text-[11px] font-mono text-[#6B726B] shrink-0">
                          {formatDateTime(h.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </MemberShell>
  );
}
