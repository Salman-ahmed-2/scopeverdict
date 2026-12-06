import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Crown, ShieldCheck } from 'lucide-react';
import { apiRequest, setAuthToken } from '../utils/apiClient';
import type { AuthUser, StudentProfile } from '../types/api';
import { ThemeToggle } from './ThemeToggle';

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser, profile: StudentProfile) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload = mode === 'login' ? { email, password } : { email, password, name };
      const res = await apiRequest<{ token: string; user: AuthUser; profile: StudentProfile }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setAuthToken(res.token);
      onAuthenticated(res.user, res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser; profile: StudentProfile }>(
        '/api/auth/demo',
        { method: 'POST' }
      );
      setAuthToken(res.token);
      onAuthenticated(res.user, res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start demo session');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-shell min-h-screen bg-slate-50 flex flex-col">
      <div className="scroll-progress" aria-hidden="true" />
      <header className="border-b border-slate-200 bg-white px-6 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="royal-mark" aria-hidden="true"><Crown className="w-3.5 h-3.5" /></span>
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            ScopeVerdict
          </span>
        </div>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#workflow" className="hover:text-slate-900 whitespace-nowrap shrink-0">Workflow</a>
          <a href="#engine" className="hover:text-slate-900 whitespace-nowrap shrink-0">Verdict Rules</a>
          <a href="#evidence" className="hover:text-slate-900 whitespace-nowrap shrink-0">Knowledge Base</a>
        </nav>
        <div className="shrink-0">
          <ThemeToggle />
        </div>
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={loading}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Open Demo Workspace
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <section className="lg:col-span-7 space-y-8 pt-4">
          <div className="space-y-4">
            <p className="text-xs font-medium text-blue-700 tracking-wide">
              CS4032 Software Construction &amp; Development
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-slate-900 leading-tight max-w-2xl">
              Discover and validate project ideas with evidence-backed Go / No-Go verdicts.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              ScopeVerdict pairs a hybrid knowledge base of 1,560+ public product and engineering discussions with parallel rubric scorers and a deterministic verdict engine calibrated to your team&apos;s hours, skills, and goals.
            </p>
          </div>

          <div id="workflow" className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
              <div className="text-xs font-mono text-slate-500">01. Evidence RAG</div>
              <div className="text-sm font-semibold text-slate-900">1,560+ Cited Cards</div>
              <p className="text-xs text-slate-600">
                Hybrid BM25 and vector retrieval across Hacker News, GitHub, and YC records.
              </p>
            </div>
            <div id="engine" className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
              <div className="text-xs font-mono text-slate-500">02. Deterministic M11</div>
              <div className="text-sm font-semibold text-slate-900">Hard Gates &amp; Sensitivity</div>
              <p className="text-xs text-slate-600">
                Code-driven gates, 14-run weight sensitivity checks, and minimal What-If paths.
              </p>
            </div>
            <div id="evidence" className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
              <div className="text-xs font-mono text-slate-500">03. Critic Guardrails</div>
              <div className="text-sm font-semibold text-slate-900">Abstains Without Proof</div>
              <p className="text-xs text-slate-600">
                Unsupported claims are discarded and thin evidence returns INSUFFICIENT EVIDENCE.
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6 flex flex-wrap gap-6 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Live SSE Agent Telemetry
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              M5 Controlled Egress &amp; Injection Filter
            </span>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ali Raza"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                University or Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@nuces.edu.pk"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {error && (
              <div role="alert" className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span>{mode === 'login' ? 'Sign In' : 'Create Student Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <p className="text-xs text-slate-500">
              Want to inspect seeded projects, the 1,560-card knowledge base, and live workflows immediately?
            </p>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={loading}
              className="w-full py-2 px-4 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap"
            >
              Continue as Demo Student (Salman)
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
