import { useState, type FormEvent } from 'react';
import { apiRequest } from '../utils/apiClient';
import type { ComputeType, GoalType, StudentProfile } from '../types/api';

interface ProfileViewProps {
  profile: StudentProfile;
  onProfileUpdated: (next: StudentProfile) => void;
}

const GOAL_WEIGHTS: Record<GoalType, Array<{ label: string; weight: number }>> = {
  startup: [
    { label: 'Demand & Pain', weight: 25 },
    { label: 'Competition', weight: 20 },
    { label: 'Differentiation', weight: 20 },
    { label: 'Feasibility', weight: 15 },
    { label: 'Risk', weight: 15 },
    { label: 'Learning', weight: 5 },
  ],
  portfolio: [
    { label: 'Demand & Pain', weight: 15 },
    { label: 'Competition', weight: 15 },
    { label: 'Differentiation', weight: 15 },
    { label: 'Feasibility', weight: 25 },
    { label: 'Risk', weight: 10 },
    { label: 'Learning', weight: 20 },
  ],
  course_project: [
    { label: 'Demand & Pain', weight: 10 },
    { label: 'Competition', weight: 10 },
    { label: 'Differentiation', weight: 15 },
    { label: 'Feasibility', weight: 35 },
    { label: 'Risk', weight: 10 },
    { label: 'Learning', weight: 20 },
  ],
};

export function ProfileView({ profile, onProfileUpdated }: ProfileViewProps) {
  const [skillsText, setSkillsText] = useState(profile.skills.join(', '));
  const [interestsText, setInterestsText] = useState(profile.interests.join(', '));
  const [hoursPerWeek, setHoursPerWeek] = useState(profile.hours_per_week);
  const [weeksAvailable, setWeeksAvailable] = useState(profile.weeks_available);
  const [teamSize, setTeamSize] = useState(profile.team_size);
  const [compute, setCompute] = useState<ComputeType>(profile.compute);
  const [goal, setGoal] = useState<GoalType>(profile.goal);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalHours = hoursPerWeek * weeksAvailable * teamSize;
  const weights = GOAL_WEIGHTS[goal];

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const skills = skillsText
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const interests = interestsText
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const res = await apiRequest<{ profile: StudentProfile }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          skills,
          interests,
          hours_per_week: Number(hoursPerWeek),
          weeks_available: Number(weeksAvailable),
          team_size: Number(teamSize),
          compute,
          goal,
        }),
      });
      onProfileUpdated(res.profile);
      setStatusMsg('Profile saved. Verdict weights and feasibility capacity updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Student Profile &amp; Constraints</h1>
        <p className="text-sm text-slate-600 mt-1">
          Verdict Engine (M11) uses your hours, team size, compute, and goal to gate feasibility and weight dimensions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-6 space-y-5"
        >
          <div>
            <label htmlFor="prof-skills" className="block text-xs font-medium text-slate-700 mb-1">
              Technical Skills (comma-separated)
            </label>
            <input
              id="prof-skills"
              type="text"
              required
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prof-hours" className="block text-xs font-medium text-slate-700 mb-1">
                Hours / Week
              </label>
              <input
                id="prof-hours"
                type="number"
                min={1}
                max={80}
                value={hoursPerWeek}
                onChange={(e) => setHoursPerWeek(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="prof-weeks" className="block text-xs font-medium text-slate-700 mb-1">
                Weeks Available
              </label>
              <input
                id="prof-weeks"
                type="number"
                min={1}
                max={104}
                value={weeksAvailable}
                onChange={(e) => setWeeksAvailable(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="prof-team" className="block text-xs font-medium text-slate-700 mb-1">
                Team Size
              </label>
              <input
                id="prof-team"
                type="number"
                min={1}
                max={12}
                value={teamSize}
                onChange={(e) => setTeamSize(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-goal" className="block text-xs font-medium text-slate-700 mb-1">
                Project Goal
              </label>
              <select
                id="prof-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value as GoalType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="portfolio">Portfolio</option>
                <option value="startup">Startup</option>
                <option value="course_project">Course Project</option>
              </select>
            </div>
            <div>
              <label htmlFor="prof-compute" className="block text-xs font-medium text-slate-700 mb-1">
                Compute Access
              </label>
              <select
                id="prof-compute"
                value={compute}
                onChange={(e) => setCompute(e.target.value as ComputeType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="laptop">Laptop Only</option>
                <option value="free_gpu">Free GPU (Colab / Kaggle)</option>
                <option value="paid">Paid Cloud GPU</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="prof-interests" className="block text-xs font-medium text-slate-700 mb-1">
              Target Niches / Interests (comma-separated)
            </label>
            <input
              id="prof-interests"
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {statusMsg && (
            <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
              {errorMsg}
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-4">
            <span className="text-xs font-mono text-slate-500">
              Profile Hash: {profile.profile_hash || 'active'}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>

        <aside className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div>
            <div className="text-xs text-slate-500">Total Build Capacity</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {totalHours} hours
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Feasibility gate passes up to {Math.round(totalHours * 1.1)}h (10% buffer).
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900">
              Active Goal Weights ({goal.replace('_', ' ')})
            </div>
            {weights.map((w) => (
              <div key={w.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">{w.label}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {w.weight}%
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-800 rounded-full"
                    style={{ width: `${w.weight * 2.5}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
