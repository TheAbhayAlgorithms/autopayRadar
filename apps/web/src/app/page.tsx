'use client';

import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Bell,
  Calendar,
  Lock,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Download,
  RefreshCw,
} from 'lucide-react';
import { DICT, Locale } from '../lib/i18n';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/v1';

type TrustLevel = 'Verified' | 'Likely' | 'Unconfirmed' | 'Suspicious';

function TrustBadge({ level, why }: { level: TrustLevel; why: string }) {
  const styles: Record<TrustLevel, string> = {
    Verified: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    Likely: 'bg-amber-100 text-amber-800 border-amber-300',
    Unconfirmed: 'bg-slate-100 text-slate-700 border-slate-300',
    Suspicious: 'bg-rose-100 text-rose-800 border-rose-300',
  };
  const Icon =
    level === 'Verified'
      ? CheckCircle2
      : level === 'Suspicious'
        ? XCircle
        : level === 'Likely'
          ? AlertTriangle
          : HelpCircle;
  return (
    <div className="flex flex-col gap-1">
      <span
        className={`inline-flex w-fit items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[level]}`}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {level}
      </span>
      <span className="text-xs text-slate-600">{why}</span>
    </div>
  );
}

export default function AutoPayRadarPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const t = DICT[locale];

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [mobile, setMobile] = useState('+919876543210');
  const [otp, setOtp] = useState('123456');
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'accounts' | 'reminders' | 'privacy' | 'admin'>('dashboard');

  const [horizonDays, setHorizonDays] = useState<7 | 30>(30);
  const [summary, setSummary] = useState<any>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [risks, setRisks] = useState<any[]>([]);
  const [consents, setConsents] = useState<any[]>([]);
  const [adminCases, setAdminCases] = useState<any[]>([]);
  const [auditInfo, setAuditInfo] = useState<any>(null);
  const [disputeResult, setDisputeResult] = useState<any>(null);

  // Rule settings form
  const [leadDays, setLeadDays] = useState('1,3');
  const [timeOfDay, setTimeOfDay] = useState('10:00');
  const [channels, setChannels] = useState<string[]>(['push', 'sms']);

  // New account link form
  const [linkInstitution, setLinkInstitution] = useState('Kotak Mahindra Bank');
  const [linkAccNum, setLinkAccNum] = useState('441122334455');
  const [linkHolder, setLinkHolder] = useState('Rajesh Kumar Sharma');

  async function apiFetch(path: string, init?: RequestInit, overrideToken?: string) {
    const authToken = overrideToken ?? token;
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || `HTTP ${res.status}`);
    }
    const ct = res.headers.get('content-type') || '';
    return ct.includes('application/json') ? res.json() : res.text();
  }

  async function loadAll(authToken?: string, days = horizonDays) {
    try {
      setError(null);
      const [sum, accs, rems, msgs, rsk, cns] = await Promise.all([
        apiFetch(`/dashboard/summary?days=${days}`, undefined, authToken),
        apiFetch('/accounts', undefined, authToken),
        apiFetch('/reminders/upcoming', undefined, authToken),
        apiFetch('/messages', undefined, authToken),
        apiFetch('/risk/alerts', undefined, authToken),
        apiFetch('/consents', undefined, authToken),
      ]);
      setSummary(sum);
      setAccounts(accs);
      setReminders(rems);
      setMessages(msgs);
      setRisks(rsk);
      setConsents(cns);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function loadAdmin() {
    try {
      const [cases, audit] = await Promise.all([
        apiFetch('/admin/cases', { headers: { 'x-admin-id': 'admin-1' } }),
        apiFetch('/admin/audit', { headers: { 'x-admin-id': 'admin-2' } }),
      ]);
      setAdminCases(cases);
      setAuditInfo(audit);
    } catch (e: any) {
      setError(e.message);
    }
  }

  useEffect(() => {
    if (token) {
      loadAll(token, horizonDays);
    }
  }, [horizonDays]);

  async function handleSendOtp() {
    setError(null);
    try {
      await apiFetch('/auth/otp', {
        method: 'POST',
        body: JSON.stringify({ mobile }),
      });
      setOtpSent(true);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleVerifyOtp() {
    setError(null);
    try {
      const data = await apiFetch('/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile, otp }),
      });
      setToken(data.accessToken);
      setUser(data.user);
      await loadAll(data.accessToken);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    try {
      await apiFetch('/auth/otp', {
        method: 'POST',
        body: JSON.stringify({ mobile: '+919876543210' }),
      });
      const data = await apiFetch('/auth/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile: '+919876543210', otp: '123456' }),
      });
      setToken(data.accessToken);
      setUser(data.user);
      await loadAll(data.accessToken);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleLinkAaAccount(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/accounts/link', {
        method: 'POST',
        body: JSON.stringify({
          source: 'AA',
          type: 'BANK',
          institution: linkInstitution,
          accountNumber: linkAccNum,
          holderName: linkHolder,
        }),
      });
      await loadAll();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleUpdateAutopay(id: string, userStatus: string) {
    await apiFetch(`/autopays/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ userStatus }),
    });
    await loadAll();
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    const parsedLeads = leadDays
      .split(',')
      .map((x) => Number(x.trim()))
      .filter((n) => !Number.isNaN(n) && n >= 0);
    await apiFetch('/reminders/rules', {
      method: 'POST',
      body: JSON.stringify({ leadDays: parsedLeads, timeOfDay, channels }),
    });
    await loadAll();
  }

  async function handleNotMe(riskId: string) {
    const res = await apiFetch(`/risk/${riskId}/not-me`, { method: 'POST' });
    setDisputeResult(res);
    await loadAll();
  }

  async function handleExportIcs() {
    const ics = await apiFetch('/calendar/ics');
    const blob = new Blob([ics], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'autopayradar.ics';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-teal-700" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">{t.brand}</h1>
              <p className="text-xs text-slate-500">{t.tagline}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === 'en' ? 'hi' : 'en')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {locale === 'en' ? 'हिन्दी' : 'English'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {!token ? (
          <section className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900">{t.signInTitle}</h2>
            <p className="mt-1 text-sm text-slate-600">
              Read-only by design. We verify account ownership via RBI Account Aggregator.
            </p>

            <div className="mt-5 space-y-3">
              <label className="block text-sm font-medium text-slate-700">
                Mobile Number
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              {otpSent && (
                <label className="block text-sm font-medium text-slate-700">
                  OTP (Sandbox: 123456)
                  <input
                    type="text"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              )}

              {!otpSent ? (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  {t.sendOtp}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  {t.verifyOtp}
                </button>
              )}

              <div className="relative py-2 text-center text-xs text-slate-400">OR</div>

              <button
                type="button"
                onClick={handleDemoLogin}
                className="w-full rounded-lg border border-teal-700 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-100"
              >
                {t.demoBtn}
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            {/* Anti-Phishing Security Phrase Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>
                  {t.securityBanner}{' '}
                  <strong className="rounded bg-teal-100 px-2 py-0.5 font-mono">
                    {user?.securityPhrase}
                  </strong>
                </span>
              </div>
              <span className="text-xs font-medium text-teal-800">{t.neverAsk}</span>
            </div>

            {/* Stale Consent Warning */}
            {accounts.some((a) => a.status === 'STALE') && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                <span>{t.staleWarn}</span>
              </div>
            )}

            {/* Navigation Tabs */}
            <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" aria-label="Main sections">
              {(
                [
                  ['dashboard', t.tabDashboard],
                  ['accounts', t.tabAccounts],
                  ['reminders', t.tabReminders],
                  ['privacy', t.tabPrivacy],
                  ['admin', t.tabAdmin],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setActiveTab(key);
                    if (key === 'admin') loadAdmin();
                  }}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium ${
                    activeTab === key
                      ? 'bg-teal-700 text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>

            {/* TAB 1: DASHBOARD */}
            {activeTab === 'dashboard' && summary && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">{t.monthlyOutflow}</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      ₹{summary.monthlyOutflowMin.toLocaleString('en-IN')}
                      {summary.monthlyOutflowMax > summary.monthlyOutflowMin
                        ? ` – ₹${summary.monthlyOutflowMax.toLocaleString('en-IN')}`
                        : ''}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">
                      {t.upcomingDebits} ({horizonDays}d)
                    </p>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-2xl font-bold text-slate-900">
                        {summary.upcomingCount}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setHorizonDays(7)}
                          className={`rounded px-2 py-1 text-xs ${
                            horizonDays === 7 ? 'bg-slate-900 text-white' : 'bg-slate-100'
                          }`}
                        >
                          7d
                        </button>
                        <button
                          type="button"
                          onClick={() => setHorizonDays(30)}
                          className={`rounded px-2 py-1 text-xs ${
                            horizonDays === 30 ? 'bg-slate-900 text-white' : 'bg-slate-100'
                          }`}
                        >
                          30d
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Calendar Sync</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">ICS Export</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportIcs}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Download className="h-4 w-4" />
                      {t.exportIcs}
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {summary.upcoming.map((item: any) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">
                            {item.merchantName}
                          </h3>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {item.frequency}
                          </span>
                          {item.isVariable && (
                            <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                              Estimated
                            </span>
                          )}
                        </div>
                        <TrustBadge level={item.trustLevel} why={item.trustWhy} />
                      </div>

                      <div className="flex flex-col items-start gap-2 sm:items-end">
                        <p className="text-lg font-bold text-slate-900">
                          ₹{item.amountMin.toLocaleString('en-IN')}
                          {item.isVariable ? ` – ₹${item.amountMax.toLocaleString('en-IN')}` : ''}
                        </p>
                        <p className="flex items-center gap-1 text-xs text-slate-500">
                          <Calendar className="h-3.5 w-3.5" />
                          Next debit: {String(item.nextDebitDate).slice(0, 10)}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleUpdateAutopay(item.id, 'CONFIRMED')}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800"
                          >
                            {t.confirm}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateAutopay(item.id, 'PAUSED')}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                          >
                            {t.pause}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: ACCOUNTS & AUTHENTICITY */}
            {activeTab === 'accounts' && (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-slate-900">Linked Accounts</h2>
                  {accounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-slate-900">{acc.institution}</p>
                          <p className="text-xs text-slate-500">
                            {acc.maskedNumber} · {acc.source} · Status: {acc.status}
                          </p>
                        </div>
                      </div>
                      <TrustBadge level={acc.trustLevel} why={acc.trustWhy} />
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleLinkAaAccount}
                  className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <h2 className="text-base font-bold text-slate-900">
                    Link Bank via Account Aggregator (Mock Sandbox)
                  </h2>
                  <p className="text-xs text-slate-600">
                    Authenticates directly at your bank AA. AutoPayRadar never sees bank credentials.
                  </p>
                  <input
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    value={linkInstitution}
                    onChange={(e) => setLinkInstitution(e.target.value)}
                    placeholder="Bank Name"
                  />
                  <input
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    value={linkAccNum}
                    onChange={(e) => setLinkAccNum(e.target.value)}
                    placeholder="Account Number"
                  />
                  <input
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    value={linkHolder}
                    onChange={(e) => setLinkHolder(e.target.value)}
                    placeholder="Account Holder Name"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    Connect & Verify Ownership
                  </button>
                </form>
              </div>
            )}

            {/* TAB 3: REMINDERS & IN-APP MESSAGE CENTRE */}
            {activeTab === 'reminders' && (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-4">
                  <form
                    onSubmit={handleSaveRule}
                    className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <h2 className="text-base font-bold text-slate-900">Reminder Settings</h2>
                    <label className="block text-xs font-medium text-slate-700">
                      Lead Times (days before debit, comma-separated: e.g. 1,3,7)
                      <input
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        value={leadDays}
                        onChange={(e) => setLeadDays(e.target.value)}
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Preferred Time (Asia/Kolkata)
                      <input
                        type="time"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        value={timeOfDay}
                        onChange={(e) => setTimeOfDay(e.target.value)}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {['push', 'sms', 'whatsapp', 'email'].map((ch) => (
                        <label key={ch} className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={channels.includes(ch)}
                            onChange={(e) =>
                              setChannels((prev) =>
                                e.target.checked ? [...prev, ch] : prev.filter((x) => x !== ch),
                              )
                            }
                          />
                          {ch.toUpperCase()}
                        </label>
                      ))}
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
                    >
                      Save & Re-plan Reminders
                    </button>
                  </form>

                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                    <h3 className="text-sm font-bold text-slate-900">Scheduled Reminders</h3>
                    {reminders.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between border-b border-slate-100 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold">{r.debitDateYmd}</span> ({r.leadDays}d
                          before · {r.channel}) —{' '}
                          <span className="uppercase text-teal-700">{r.status}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            apiFetch(`/reminders/${r.id}/snooze`, {
                              method: 'POST',
                              body: JSON.stringify({ snoozeMinutes: 120 }),
                            }).then(() => loadAll())
                          }
                          className="rounded border border-slate-300 px-2 py-0.5 text-xs"
                        >
                          {t.snooze}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-teal-700" />
                    <h2 className="text-base font-bold text-slate-900">
                      In-App Message Centre (Anti-Phishing Mirror)
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    Every genuine SMS, WhatsApp, or email reminder is mirrored here. If a message is
                    not here, treat it as phishing.
                  </p>
                  {messages.map((m) => (
                    <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-xs font-bold text-slate-900">{m.title}</p>
                      <p className="mt-1 text-xs text-slate-700">{m.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: RISK & DPDP PRIVACY */}
            {activeTab === 'privacy' && (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <h2 className="text-base font-bold text-slate-900">
                    Fraud & Unauthorised Mandate Alerts (M11)
                  </h2>
                  {risks.map((r) => (
                    <div key={r.id} className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                      <p className="text-xs font-bold text-rose-900">
                        {r.signalType} ({r.severity})
                      </p>
                      <p className="mt-1 text-xs text-rose-800">{r.description}</p>
                      {!r.resolved && (
                        <button
                          type="button"
                          onClick={() => handleNotMe(r.id)}
                          className="mt-2 rounded bg-rose-700 px-3 py-1 text-xs font-semibold text-white"
                        >
                          {t.notMe}
                        </button>
                      )}
                    </div>
                  ))}
                  {disputeResult && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
                      <p className="font-bold">Dispute Checklist ({disputeResult.id})</p>
                      <ul className="mt-1 list-disc pl-4">
                        {disputeResult.checklist.map((step: string, idx: number) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <h2 className="text-base font-bold text-slate-900">
                    DPDP Act 2023 Consent Ledger & Data Rights (M12)
                  </h2>
                  {consents.map((c) => (
                    <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <p className="font-semibold">{c.purpose}</p>
                      <p className="text-slate-500">
                        Scopes: {c.scope.join(', ')} · Ref: {c.artefactRef}
                      </p>
                      {!c.revokedAt ? (
                        <button
                          type="button"
                          onClick={() =>
                            apiFetch(`/consents/${c.id}/revoke`, { method: 'POST' }).then(() =>
                              loadAll(),
                            )
                          }
                          className="mt-2 rounded border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700"
                        >
                          Revoke Consent
                        </button>
                      ) : (
                        <span className="mt-1 inline-block text-rose-600">Revoked</span>
                      )}
                    </div>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const data = await apiFetch('/privacy/export', { method: 'POST' });
                        alert(`Exported ${data.accounts.length} accounts & ${data.autopays.length} autopays.`);
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                    >
                      Export My Data (JSON)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: ADMIN & AUDIT */}
            {activeTab === 'admin' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">
                    Admin Verification Queue & Immutable Audit Log (M13)
                  </h2>
                  <button
                    type="button"
                    onClick={loadAdmin}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1 text-xs font-medium"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                </div>
                {auditInfo && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">
                    Hash-Chain Integrity:{' '}
                    <strong>{auditInfo.chainVerification.intact ? 'INTACT' : 'TAMPERED'}</strong> (
                    {auditInfo.entries.length} entries)
                  </div>
                )}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h3 className="mb-2 text-sm font-bold">Verification Cases (Masked PII)</h3>
                    {adminCases.length === 0 ? (
                      <p className="text-xs text-slate-500">No borderline review cases queued.</p>
                    ) : (
                      adminCases.map((c) => (
                        <div key={c.caseId} className="border-b py-2 text-xs">
                          {c.institution} ({c.maskedNumber}) — Score: {c.nameMatchScore}% ·{' '}
                          {c.result}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h3 className="mb-2 text-sm font-bold">Recent Audit Entries</h3>
                    {auditInfo?.entries.slice(-5).map((e: any) => (
                      <div key={e.id} className="border-b py-1.5 text-xs">
                        <span className="font-mono font-semibold">{e.action}</span> · {e.entity}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
