import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Compass,
  Crown,
  Database,
  FileText,
  FlaskConical,
  GitCompare,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCheck,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { OverviewView } from './components/OverviewView';
import { ProfileView } from './components/ProfileView';
import { DiscoverView } from './components/DiscoverView';
import { ValidateView } from './components/ValidateView';
import { VerdictCardView } from './components/VerdictCardView';
import { CompareView } from './components/CompareView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { AgenticOpsView } from './components/AgenticOpsView';
import { DocsView } from './components/DocsView';
import { ThemeToggle } from './components/ThemeToggle';
import { apiRequest, setAuthToken } from './utils/apiClient';
import type { AuthUser, IdeaListItem, StudentProfile } from './types/api';

type NavTab =
  | 'overview'
  | 'discover'
  | 'validate'
  | 'verdict'
  | 'compare'
  | 'kb'
  | 'ops'
  | 'profile'
  | 'docs';

export default function App() {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pageRef = useRef<HTMLDivElement>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<IdeaListItem[]>([]);
  const [kbCards, setKbCards] = useState<number>(1560);
  const [cacheHitRate, setCacheHitRate] = useState<number>(0);
  const [runsTotal, setRunsTotal] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;

    const revealTargets = Array.from(
      page.querySelectorAll<HTMLElement>(':scope > * > *')
    );
    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      revealTargets.forEach((element) => element.classList.add('is-visible'));
      return;
    }

    revealTargets.forEach((element, index) => {
      element.classList.add('scroll-reveal');
      element.style.setProperty('--reveal-delay', `${Math.min(index * 70, 280)}ms`);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    revealTargets.forEach((element) => observer.observe(element));

    return () => observer.disconnect();
  }, [activeTab, prefersReducedMotion, selectedIdeaId, user?.id]);

  useEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [activeTab, prefersReducedMotion]);

  useEffect(() => {
    const updateScrollProgress = () => {
      const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollableHeight > 0 ? window.scrollY / scrollableHeight : 0;
      document.documentElement.style.setProperty(
        '--scroll-progress',
        String(Math.max(0, Math.min(1, progress)))
      );
    };

    updateScrollProgress();
    window.addEventListener('scroll', updateScrollProgress, { passive: true });
    window.addEventListener('resize', updateScrollProgress);
    return () => {
      window.removeEventListener('scroll', updateScrollProgress);
      window.removeEventListener('resize', updateScrollProgress);
    };
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [ideasRes, metricsRes, readyRes] = await Promise.all([
        apiRequest<{ ideas: IdeaListItem[] }>('/api/ideas'),
        apiRequest<{
          runsTotal: number;
          cacheStats: { hitRate: number };
        }>('/api/metrics'),
        apiRequest<{ cards: number }>('/api/ready'),
      ]);
      setIdeas(ideasRes.ideas);
      setRunsTotal(metricsRes.runsTotal);
      setCacheHitRate(metricsRes.cacheStats.hitRate);
      setKbCards(readyRes.cards);
    } catch {
      // Ignore refresh failure if signed out
    }
  }, []);

  // Support ?autostart=1 for automated test journeys
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !user) {
      void apiRequest<{ token: string; user: AuthUser; profile: StudentProfile }>(
        '/api/auth/demo',
        { method: 'POST' }
      ).then((res) => {
        setAuthToken(res.token);
        setUser(res.user);
        setProfile(res.profile);
      });
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  function handleAuthenticated(nextUser: AuthUser, nextProfile: StudentProfile) {
    setUser(nextUser);
    setProfile(nextProfile);
    setActiveTab('overview');
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setIdeas([]);
    setSelectedIdeaId(null);
  }

  function openVerdictCard(ideaId: string) {
    setSelectedIdeaId(ideaId);
    setActiveTab('verdict');
    setMobileMenuOpen(false);
  }

  if (!user || !profile) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'discover', label: 'Discover Ideas', icon: Compass },
    { id: 'validate', label: 'Validate Idea', icon: FlaskConical },
    { id: 'compare', label: 'Ideas & Compare', icon: GitCompare },
    { id: 'kb', label: 'Knowledge Base', icon: Database },
    { id: 'ops', label: 'AgenticOps & Eval', icon: Activity },
    { id: 'profile', label: 'Student Profile', icon: UserCheck },
    { id: 'docs', label: 'Docs & ADRs', icon: FileText },
  ];

  const activeLabel =
    activeTab === 'verdict'
      ? 'Verdict Card'
      : navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="app-shell min-h-screen flex">
      <div className="scroll-progress" aria-hidden="true" />
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform md:static md:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="royal-mark" aria-hidden="true"><Crown className="w-3.5 h-3.5" /></span>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              ScopeVerdict
            </span>
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1 text-slate-500 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id || (activeTab === 'verdict' && item.id === 'compare');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--pk)] text-[var(--cta-ink)] shadow-[var(--cta-shadow)]'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <div className="text-xs font-medium text-slate-900 truncate">{user.name}</div>
          <div className="text-xs text-slate-500 truncate">{user.email}</div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full mt-2 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap truncate">
              <span className="hidden sm:inline">ScopeVerdict</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setActiveTab('validate')}
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Validate New Idea
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          <div key={activeTab} ref={pageRef} className="page-transition">
          {activeTab === 'overview' && (
            <OverviewView
              profile={profile}
              ideas={ideas}
              kbCards={kbCards}
              cacheHitRate={cacheHitRate}
              runsTotal={runsTotal}
              onNavigate={(tab) => setActiveTab(tab as NavTab)}
              onSelectIdea={openVerdictCard}
            />
          )}
          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              onProfileUpdated={(next) => {
                setProfile(next);
                void loadWorkspaceData();
              }}
            />
          )}
          {activeTab === 'discover' && (
            <DiscoverView
              onSelectIdea={openVerdictCard}
              onIdeasChanged={() => void loadWorkspaceData()}
            />
          )}
          {activeTab === 'validate' && (
            <ValidateView
              onSelectIdea={openVerdictCard}
              onIdeasChanged={() => void loadWorkspaceData()}
            />
          )}
          {activeTab === 'verdict' && selectedIdeaId && (
            <VerdictCardView
              ideaId={selectedIdeaId}
              onIdeasChanged={() => void loadWorkspaceData()}
              onBack={() => setActiveTab('compare')}
            />
          )}
          {activeTab === 'compare' && (
            <CompareView ideas={ideas} onSelectIdea={openVerdictCard} />
          )}
          {activeTab === 'kb' && <KnowledgeBaseView />}
          {activeTab === 'ops' && <AgenticOpsView />}
          {activeTab === 'docs' && <DocsView />}
          </div>
        </main>
      </div>
    </div>
  );
}
