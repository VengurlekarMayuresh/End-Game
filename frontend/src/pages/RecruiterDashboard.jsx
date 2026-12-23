import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Link } from 'react-router-dom';
import api from '../lib/axios';
import {
  Briefcase, Users, TrendingUp, Eye,
  Plus, ArrowRight, Building2, MapPin,
  Star, CheckCircle2, AlertCircle,
  BarChart3, Target, Zap, ChevronRight,
  Mic, ClipboardCheck, Sparkles, Clock
} from 'lucide-react';

const formatRelativeDate = (value) => {
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const StatCard = ({ icon, label, value, sub, iconClass, borderHoverClass, badge, to }) => {
  const content = (
    <div className={`bg-card border border-border rounded-2xl p-5 shadow-sm hover:shadow-md ${borderHoverClass || 'hover:border-primary/30'} transition-all group h-full`}>
      <div className="flex items-start justify-between mb-3.5">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconClass}`}>
          {icon}
        </div>
        {badge ? (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground tabular-nums">
            {badge}
          </span>
        ) : to ? (
          <ChevronRight size={16} className="text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
        ) : null}
      </div>
      <p className="text-3xl font-bold tabular-nums tracking-tight text-foreground">{value}</p>
      <p className="text-sm font-medium text-foreground mt-0.5">{label}</p>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );

  return to ? <Link to={to} className="block h-full">{content}</Link> : content;
};

const QuickAction = ({ icon, title, desc, to, iconClass }) => (
  <Link
    to={to}
    className="group flex items-center gap-3.5 p-4 bg-card border border-border rounded-2xl hover:shadow-md hover:border-primary/30 transition-all"
  >
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconClass}`}>
      {icon}
    </div>
    <div className="flex-1 min-w-0">
      <p className="font-semibold text-sm text-foreground truncate">{title}</p>
      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{desc}</p>
    </div>
    <ChevronRight size={16} className="text-muted-foreground/60 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
  </Link>
);

const ChecklistItem = ({ title, desc, done, to }) => (
  <Link
    to={to}
    className={`flex items-start gap-3 p-3 rounded-xl border transition-all group ${
      done
        ? 'bg-emerald-500/5 border-emerald-500/20 hover:bg-emerald-500/10'
        : 'bg-background border-border hover:border-primary/30 hover:bg-muted/30'
    }`}
  >
    <div className={`mt-0.5 shrink-0 ${done ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground/70 group-hover:text-primary'}`}>
      {done ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
    </div>
    <div className="flex-1 min-w-0">
      <p className={`text-xs font-semibold ${done ? 'line-through text-muted-foreground' : 'text-foreground'}`}>{title}</p>
      <p className="text-[11px] text-muted-foreground mt-0.5">{desc}</p>
    </div>
    {!done && (
      <ChevronRight size={14} className="text-muted-foreground/50 group-hover:text-primary self-center shrink-0" />
    )}
  </Link>
);

const RecruiterDashboard = () => {
  const { user } = useAuth();
  const [dashData, setDashData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/recruiter/dashboard')
      .then(r => setDashData(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const recruiter = dashData?.recruiter;
  const stats = dashData?.stats || {};

  const activeJobs = stats.activeJobs ?? 0;
  const totalApplications = stats.totalApplications ?? 0;
  const shortlisted = stats.shortlisted ?? 0;
  const interviews = stats.interviews ?? 0;

  const shortlistRate = totalApplications > 0 ? Math.round((shortlisted / totalApplications) * 100) : 0;
  const interviewRate = totalApplications > 0 ? Math.round((interviews / totalApplications) * 100) : 0;

  const profileFields = [
    recruiter?.companyName,
    recruiter?.designation,
    recruiter?.industry,
    recruiter?.phone,
  ];
  const completedProfileSteps = profileFields.filter(Boolean).length;
  const profileComplete = completedProfileSteps === 4;

  const checklist = [
    {
      title: 'Complete company profile',
      desc: 'Add company name, industry & size',
      done: !!(recruiter?.companyName && recruiter?.industry),
      to: '/recruiter/profile',
    },
    {
      title: 'Add contact number',
      desc: 'So candidates and teams can reach you',
      done: !!recruiter?.phone,
      to: '/recruiter/profile',
    },
    {
      title: 'Post your first job',
      desc: 'Start attracting AI-matched candidates',
      done: activeJobs > 0,
      to: '/recruiter/jobs/new',
    },
    {
      title: 'Shortlist candidates',
      desc: 'Review applications and advance talent',
      done: shortlisted > 0,
      to: '/recruiter/candidates',
    },
  ];
  const checklistDone = checklist.filter(c => c.done).length;

  const firstName = user?.fullName?.split(' ')[0] || 'Recruiter';

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-40 bg-muted rounded-3xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-32 bg-muted rounded-2xl" />)}
        </div>
        <div className="h-28 bg-muted rounded-2xl" />
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-muted rounded-2xl" />
          <div className="h-80 bg-muted rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8 animate-in fade-in duration-300">

      {/* ── HERO WELCOME BANNER ── */}
      <section className="relative overflow-hidden bg-card border border-border rounded-3xl p-6 sm:p-8 shadow-sm">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-violet-500/5 to-transparent pointer-events-none" />
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold">
                <Sparkles size={13} />
                <span>Recruiter Command Center</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {getGreeting()}, {firstName}
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground">
                {recruiter?.companyName ? (
                  <>
                    Hiring for <span className="font-semibold text-foreground">{recruiter.companyName}</span>
                    {recruiter.designation ? ` · ${recruiter.designation}` : ''}
                  </>
                ) : (
                  'Complete your company profile to unlock full hiring workflows and AI matching.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/recruiter/interviews"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-background/80 hover:bg-muted border border-border text-foreground font-semibold text-sm rounded-xl transition-all"
              >
                <Mic size={16} className="text-violet-600 dark:text-violet-400" />
                <span>AI Interviews</span>
              </Link>
              <Link
                to="/recruiter/jobs/new"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground font-semibold text-sm rounded-xl hover:bg-primary/90 transition-all shadow-sm shadow-primary/20 active:scale-[0.98]"
              >
                <Plus size={16} />
                <span>Post a Job</span>
              </Link>
            </div>
          </div>

          {!profileComplete && (
            <div className="mt-6 p-4 bg-background/75 backdrop-blur-sm rounded-2xl border border-border/80 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">Company Profile Setup</span>
                  <span className="font-semibold text-primary tabular-nums">{completedProfileSteps} / 4 completed</span>
                </div>
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-700"
                    style={{ width: `${(completedProfileSteps / 4) * 100}%` }}
                  />
                </div>
              </div>
              <Link
                to="/recruiter/profile"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline shrink-0"
              >
                <span>Complete setup</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ── KPI STATS GRID ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={<Briefcase size={20} />}
          label="Active Jobs"
          value={activeJobs}
          sub="Open listings live now"
          iconClass="bg-blue-500/10 text-blue-600 dark:text-blue-400"
          borderHoverClass="hover:border-blue-500/30"
          to="/recruiter/jobs"
        />
        <StatCard
          icon={<Users size={20} />}
          label="Applications"
          value={totalApplications}
          sub="Total candidates received"
          iconClass="bg-violet-500/10 text-violet-600 dark:text-violet-400"
          borderHoverClass="hover:border-violet-500/30"
          to="/recruiter/candidates"
        />
        <StatCard
          icon={<Star size={20} />}
          label="Shortlisted"
          value={shortlisted}
          sub="Advanced past screening"
          iconClass="bg-amber-500/10 text-amber-600 dark:text-amber-400"
          borderHoverClass="hover:border-amber-500/30"
          badge={totalApplications > 0 ? `${shortlistRate}%` : null}
          to="/recruiter/candidates"
        />
        <StatCard
          icon={<TrendingUp size={20} />}
          label="Interviews"
          value={interviews}
          sub="Assigned or scheduled"
          iconClass="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          borderHoverClass="hover:border-emerald-500/30"
          badge={totalApplications > 0 ? `${interviewRate}%` : null}
          to="/recruiter/interviews"
        />
      </div>

      {/* ── HIRING PIPELINE FUNNEL ── */}
      <section className="bg-card border border-border rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <BarChart3 size={17} className="text-primary" />
              <span>Hiring Pipeline Overview</span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">Conversion snapshot across all active job listings</p>
          </div>
          <Link to="/recruiter/candidates" className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 self-start sm:self-auto">
            Open pipeline <ArrowRight size={12} />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            {
              label: 'Applications Received',
              value: totalApplications,
              pct: totalApplications > 0 ? 100 : 0,
              barClass: 'bg-blue-500',
              textClass: 'text-blue-600 dark:text-blue-400',
            },
            {
              label: 'Shortlisted Candidates',
              value: shortlisted,
              pct: shortlistRate,
              barClass: 'bg-amber-500',
              textClass: 'text-amber-600 dark:text-amber-400',
            },
            {
              label: 'Interview Stage',
              value: interviews,
              pct: interviewRate,
              barClass: 'bg-emerald-500',
              textClass: 'text-emerald-600 dark:text-emerald-400',
            },
          ].map((stage) => (
            <div key={stage.label} className="p-3.5 rounded-xl bg-muted/40 border border-border/60 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{stage.label}</span>
                <span className={`text-xs font-semibold tabular-nums ${stage.textClass}`}>{stage.pct}%</span>
              </div>
              <p className="text-xl font-bold tabular-nums text-foreground">{stage.value}</p>
              <div className="w-full h-1.5 bg-background rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${stage.barClass}`}
                  style={{ width: `${Math.min(100, Math.max(0, stage.pct))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── MAIN CONTENT GRID ── */}
      <div className="grid lg:grid-cols-3 gap-6">

        {/* Left Column: Quick Actions + Recent Activity */}
        <div className="lg:col-span-2 space-y-6">

          {/* Quick Actions */}
          <section className="space-y-3.5">
            <h2 className="text-lg font-bold text-foreground">Quick Actions</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <QuickAction
                to="/recruiter/jobs/new"
                icon={<Plus size={19} />}
                title="Post a New Job"
                desc="Create a listing and start screening"
                iconClass="bg-blue-500/10 text-blue-600 dark:text-blue-400"
              />
              <QuickAction
                to="/recruiter/candidates"
                icon={<Users size={19} />}
                title="Browse Candidates"
                desc="Review AI-matched applicants"
                iconClass="bg-violet-500/10 text-violet-600 dark:text-violet-400"
              />
              <QuickAction
                to="/recruiter/role-specific-aptitude"
                icon={<ClipboardCheck size={19} />}
                title="Role-Specific Aptitude"
                desc="Manage deep-dive technical rounds"
                iconClass="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
              />
              <QuickAction
                to="/recruiter/interviews"
                icon={<Mic size={19} />}
                title="AI Interview Reports"
                desc="Review voice transcripts & make offers"
                iconClass="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              />
              <QuickAction
                to="/recruiter/jobs"
                icon={<BarChart3 size={19} />}
                title="Manage Job Listings"
                desc="Track applicants and shortlists per job"
                iconClass="bg-amber-500/10 text-amber-600 dark:text-amber-400"
              />
              <QuickAction
                to="/recruiter/profile"
                icon={<Building2 size={19} />}
                title="Company Profile"
                desc="Update branding and contact details"
                iconClass="bg-orange-500/10 text-orange-600 dark:text-orange-400"
              />
            </div>
          </section>

          {/* Recent Activity */}
          <section className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Clock size={17} className="text-primary" />
                <span>Recent Activity</span>
              </h2>
              {dashData?.recentActivity?.length > 0 && (
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {dashData.recentActivity.length} updates
                </span>
              )}
            </div>

            {dashData?.recentActivity && dashData.recentActivity.length > 0 ? (
              <div className="divide-y divide-border">
                {dashData.recentActivity.map((activity) => (
                  <div key={activity.id} className="p-4 sm:px-5 flex items-start gap-3.5 hover:bg-muted/30 transition-colors">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/15">
                      <Zap size={16} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm text-foreground">{activity.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{activity.desc}</p>
                    </div>
                    <span className="text-[11px] text-muted-foreground font-medium bg-muted px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap">
                      {formatRelativeDate(activity.time)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-10 text-center">
                <div className="w-12 h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <Zap size={22} />
                </div>
                <p className="font-semibold text-foreground">No activity yet</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                  Post your first job listing to start receiving applications and AI match updates here.
                </p>
                <Link
                  to="/recruiter/jobs/new"
                  className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary/90 transition-all"
                >
                  <Plus size={14} /> Post First Job
                </Link>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Company Card & Setup Checklist */}
        <div className="space-y-6">

          {/* Company Profile Card */}
          <section className="bg-card border border-border rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2 text-foreground">
                <Building2 size={17} className="text-primary" />
                <span>Company Profile</span>
              </h3>
              <Link to="/recruiter/profile" className="text-xs font-semibold text-primary hover:underline">
                Edit
              </Link>
            </div>

            {recruiter?.companyName ? (
              <div className="space-y-3.5">
                <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 border border-border/60">
                  {recruiter.companyLogo ? (
                    <img
                      src={recruiter.companyLogo}
                      alt={recruiter.companyName}
                      className="w-12 h-12 rounded-xl object-cover border border-border shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 bg-primary/10 text-primary rounded-xl flex items-center justify-center font-bold text-lg border border-primary/15 shrink-0">
                      {recruiter.companyName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate">{recruiter.companyName}</p>
                    <p className="text-xs text-muted-foreground truncate">{recruiter.industry || 'Industry not set'}</p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-muted-foreground">
                  {recruiter.companySize && (
                    <div className="flex items-center gap-2">
                      <Users size={13} className="shrink-0 text-muted-foreground/70" />
                      <span>{recruiter.companySize} employees</span>
                    </div>
                  )}
                  {recruiter.officeAddress && (
                    <div className="flex items-center gap-2">
                      <MapPin size={13} className="shrink-0 text-muted-foreground/70" />
                      <span className="truncate">{recruiter.officeAddress}</span>
                    </div>
                  )}
                  {recruiter.companyWebsite && (
                    <a
                      href={recruiter.companyWebsite}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 text-primary hover:underline font-medium"
                    >
                      <Eye size={13} className="shrink-0" />
                      <span className="truncate">{recruiter.companyWebsite.replace(/^https?:\/\//, '')}</span>
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center py-6 px-3 rounded-xl bg-muted/30 border border-dashed border-border">
                <Building2 size={28} className="text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-sm font-medium text-foreground">Company details missing</p>
                <p className="text-xs text-muted-foreground mt-0.5">Add your branding to attract top candidates.</p>
                <Link
                  to="/recruiter/profile"
                  className="inline-flex items-center gap-1 text-xs text-primary font-semibold hover:underline mt-3"
                >
                  Set up profile <ArrowRight size={12} />
                </Link>
              </div>
            )}
          </section>

          {/* Getting Started Checklist */}
          <section className="bg-card border border-border rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2 text-foreground">
                <Target size={17} className="text-primary" />
                <span>Getting Started</span>
              </h3>
              <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                {checklistDone}/{checklist.length}
              </span>
            </div>

            <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-700"
                style={{ width: `${(checklistDone / checklist.length) * 100}%` }}
              />
            </div>

            <div className="space-y-2">
              {checklist.map((item) => (
                <ChecklistItem key={item.title} {...item} />
              ))}
            </div>
          </section>

        </div>
      </div>
    </div>
  );
};

export default RecruiterDashboard;
