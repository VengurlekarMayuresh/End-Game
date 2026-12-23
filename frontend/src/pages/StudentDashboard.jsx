import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useStudentProfile } from '../hooks/useStudent';
import {
  CheckCircle2, Circle, Trophy, FileText, Target, AlertTriangle,
  Building2, Calendar, ClipboardList, Sparkles, Mic, ArrowRight, ShieldCheck,
  CheckCheck, Briefcase, GraduationCap, Code2, Link2, UserCheck, ChevronRight,
  Clock, TrendingUp
} from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../lib/axios';

const STATUS_BADGES = {
  APPLIED: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  REVIEWING: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20',
  SHORTLISTED: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
  INTERVIEW: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold',
  OFFERED: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold',
  REJECTED: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
};

const APP_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'INTERVIEW', label: 'Interview' },
  { id: 'REJECTED', label: 'Closed' },
];

const getGreeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
};

const CompletionRing = ({ percentage }) => {
  const size = 92;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/70"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="text-primary transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold tabular-nums leading-none text-foreground">{percentage}%</span>
        <span className="text-[10px] font-medium text-muted-foreground mt-0.5">Profile</span>
      </div>
    </div>
  );
};

const StudentDashboard = () => {
  const { user } = useAuth();
  const { data: profile, isLoading: isProfileLoading } = useStudentProfile();

  const [applications, setApplications] = useState([]);
  const [applicationsCount, setApplicationsCount] = useState(0);
  const [activeTestsCount, setActiveTestsCount] = useState(0);
  const [completedTestsCount, setCompletedTestsCount] = useState(0);
  const [loadingStats, setLoadingStats] = useState(true);
  const [interviewReportsByApplication, setInterviewReportsByApplication] = useState({});
  const [appFilter, setAppFilter] = useState('ALL');

  const fetchInterviewStatuses = async (apps) => {
    const assigned = apps.filter(app => app.status === 'INTERVIEW' || app.status === 'OFFERED');
    if (assigned.length === 0) {
      setInterviewReportsByApplication({});
      return;
    }
    const entries = await Promise.all(assigned.map(async app => {
      try {
        const response = await api.get('/student/interview/status', {
          params: { applicationId: app.id }
        });
        return [app.id, response.data.hasCompleted ? response.data.report : null];
      } catch {
        return [app.id, null];
      }
    }));
    setInterviewReportsByApplication(Object.fromEntries(entries));
  };

  useEffect(() => {
    const fetchStats = async () => {
      setLoadingStats(true);

      try {
        const appRes = await api.get('/student/applications');
        const apps = appRes.data || [];
        setApplications(apps);
        setApplicationsCount(apps.length);
        await fetchInterviewStatuses(apps);
      } catch (err) {
        console.error('Failed to fetch applications', err);
      }

      try {
        const testRes = await api.get('/student/tests');
        setActiveTestsCount(testRes.data.active.length);
        setCompletedTestsCount(testRes.data.completed.length);
      } catch (err) {
        console.error('Failed to fetch tests', err);
      }

      setLoadingStats(false);
    };
    fetchStats();
  }, [user?.id]);

  // Poll interview status every 20s so recruiter decisions reflect automatically
  useEffect(() => {
    const fetchInterviewStatus = async () => {
      try {
        const appRes = await api.get('/student/applications');
        const apps = appRes.data || [];
        setApplications(apps);
        setApplicationsCount(apps.length);
        await fetchInterviewStatuses(apps);
      } catch {
        // Silent background refresh
      }
    };
    const interval = setInterval(fetchInterviewStatus, 20000);
    return () => clearInterval(interval);
  }, []);

  const filteredApplications = useMemo(() => {
    if (appFilter === 'ALL') return applications;
    if (appFilter === 'ACTIVE') {
      return applications.filter(app => ['APPLIED', 'REVIEWING', 'SHORTLISTED'].includes(app.status));
    }
    if (appFilter === 'INTERVIEW') {
      return applications.filter(app => app.status === 'INTERVIEW' || app.status === 'OFFERED');
    }
    if (appFilter === 'REJECTED') {
      return applications.filter(app => app.status === 'REJECTED');
    }
    return applications;
  }, [applications, appFilter]);

  if (isProfileLoading || loadingStats) {
    return (
      <div className="max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-44 bg-muted rounded-3xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-32 bg-muted rounded-2xl" />)}
        </div>
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-muted rounded-2xl" />
          <div className="h-80 bg-muted rounded-2xl" />
        </div>
      </div>
    );
  }

  // Dynamic profile completion checklist
  const hasResume = !!profile?.documents?.some(doc => doc.type === 'RESUME');
  const profileChecks = [
    {
      id: 'personal',
      label: 'Personal Info',
      desc: 'Phone & address details',
      done: !!(profile?.phone && profile?.address),
      to: '/student/profile',
      icon: UserCheck,
    },
    {
      id: 'education',
      label: 'Education',
      desc: 'Academic background',
      done: (profile?.education?.length || 0) > 0,
      to: '/student/education',
      icon: GraduationCap,
    },
    {
      id: 'skills',
      label: 'Skills',
      desc: 'Technical & soft skills',
      done: (profile?.skills?.length || 0) > 0,
      to: '/student/profile',
      icon: Sparkles,
    },
    {
      id: 'projects',
      label: 'Projects',
      desc: 'Showcase hands-on work',
      done: (profile?.projects?.length || 0) > 0,
      to: '/student/projects',
      icon: Code2,
    },
    {
      id: 'social',
      label: 'LinkedIn Profile',
      desc: 'Professional links',
      done: !!profile?.socialLinks?.linkedin,
      to: '/student/profile',
      icon: Link2,
    },
    {
      id: 'resume',
      label: 'Resume (PDF)',
      desc: 'Required for AI matching',
      done: hasResume,
      to: '/student/resume',
      icon: FileText,
    },
  ];

  const completedSections = profileChecks.filter(c => c.done).length;
  const completionPercentage = Math.round((completedSections / profileChecks.length) * 100);
  const pendingChecks = profileChecks.filter(c => !c.done);

  // Assigned Interviews Filter
  const assignedInterviews = applications.filter(app => app.status === 'INTERVIEW' || app.status === 'OFFERED');
  const latestAssigned = assignedInterviews[0];
  const latestInterviewReport = latestAssigned
    ? interviewReportsByApplication[latestAssigned.id]
    : null;

  const totalTests = activeTestsCount + completedTestsCount;
  const testProgress = totalTests > 0 ? Math.round((completedTestsCount / totalTests) * 100) : 100;
  const firstName = user?.fullName?.split(' ')[0] || 'Candidate';
  const shortlistedCount = applications.filter(a => ['SHORTLISTED', 'INTERVIEW', 'OFFERED'].includes(a.status)).length;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8 animate-in fade-in duration-300">

      {/* ── WELCOME HERO BANNER ── */}
      <section className="relative overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-indigo-500/5 to-transparent pointer-events-none" />
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-primary/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-4 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold">
              <Sparkles size={13} />
              <span>Candidate Workspace</span>
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {getGreeting()}, {firstName}
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground mt-1.5 leading-relaxed">
                {completionPercentage === 100
                  ? 'Your profile is 100% complete and ready for AI matching and recruiter shortlists.'
                  : `Complete ${pendingChecks.length} more profile ${pendingChecks.length === 1 ? 'section' : 'sections'} to boost your visibility in AI shortlisting.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/jobs"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-all shadow-sm shadow-primary/20 active:scale-[0.98]"
              >
                <Briefcase size={16} />
                <span>Browse Jobs</span>
              </Link>
              <Link
                to="/student/resume"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-background/80 hover:bg-muted border border-border text-foreground text-sm font-semibold transition-all"
              >
                <FileText size={16} className="text-muted-foreground" />
                <span>{hasResume ? 'Manage Resume' : 'Upload Resume'}</span>
              </Link>
            </div>
          </div>

          {/* Profile Completion Ring Card */}
          <div className="flex items-center gap-5 bg-background/75 backdrop-blur-sm border border-border/80 rounded-2xl p-4 sm:p-5 shrink-0">
            <CompletionRing percentage={completionPercentage} />
            <div className="space-y-2 min-w-[170px]">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Readiness ({completedSections}/{profileChecks.length})
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {profileChecks.map(item => (
                  <div key={item.id} className="flex items-center gap-1.5 text-xs">
                    {item.done ? (
                      <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                    ) : (
                      <Circle size={13} className="text-muted-foreground/50 shrink-0" />
                    )}
                    <span className={item.done ? 'text-foreground font-medium truncate' : 'text-muted-foreground truncate'}>
                      {item.label.replace(' Profile', '').replace(' (PDF)', '')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── ASSIGNED INTERVIEW HERO BANNER (HIGH PRIORITY) ── */}
      {assignedInterviews.length > 0 && (
        <section className="bg-gradient-to-r from-violet-600/12 via-indigo-600/8 to-primary/10 border border-violet-500/30 p-6 sm:p-7 rounded-3xl relative overflow-hidden shadow-sm space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-violet-500/15 text-violet-700 dark:text-violet-300 font-semibold text-xs rounded-full border border-violet-500/30">
                <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                <span>Technical Interview Assigned ({assignedInterviews.length} Active)</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                AI Technical Voice Interview Invitation
              </h2>
              <p className="text-sm text-muted-foreground max-w-2xl">
                You cleared all preceding screening rounds for{' '}
                <strong className="text-foreground">{latestAssigned?.job?.title || 'Engineering Role'}</strong> at{' '}
                <strong className="text-foreground">{latestAssigned?.job?.recruiter?.companyName || 'Hiring Company'}</strong>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              {latestInterviewReport ? (
                <div className="flex flex-col items-start sm:items-end gap-1.5">
                  {latestInterviewReport.status === 'SELECTED' ? (
                    <div className="px-5 py-3 bg-emerald-600 text-white font-semibold text-sm rounded-xl flex items-center gap-2 shadow-sm shadow-emerald-600/25">
                      <Trophy size={16} /> Selected!
                    </div>
                  ) : latestInterviewReport.status === 'REJECTED' ? (
                    <div className="px-5 py-3 bg-red-500/15 border border-red-500/30 text-red-600 dark:text-red-400 font-semibold text-sm rounded-xl flex items-center gap-2">
                      <CheckCheck size={16} /> Result: Not Selected
                    </div>
                  ) : (
                    <div className="px-5 py-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 font-semibold text-sm rounded-xl flex items-center gap-2">
                      <CheckCheck size={16} /> Interview Submitted
                    </div>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {latestInterviewReport.status === 'PENDING_REVIEW'
                      ? 'Recruiter review in progress'
                      : latestInterviewReport.status === 'SELECTED'
                        ? 'Recruiter confirmed selection'
                        : 'Recruiter decision finalized'}
                  </span>
                </div>
              ) : (
                <Link
                  to={`/student/interview?applicationId=${encodeURIComponent(latestAssigned?.id || '')}`}
                  className="px-5 py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-semibold text-sm rounded-xl transition-all shadow-sm shadow-violet-500/25 flex items-center justify-center gap-2 active:scale-[0.98]"
                >
                  <Mic size={16} /> Launch Interview Room
                </Link>
              )}
              <Link
                to="/student/profile?tab=interviews"
                className="px-4 py-3 bg-card hover:bg-muted border border-border text-foreground font-semibold text-sm rounded-xl transition-all flex items-center justify-center gap-1.5"
              >
                <span>Tracker</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>

          {/* 4-Round Clearance Stepper */}
          <div className="bg-card/80 backdrop-blur-sm border border-border/80 rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-emerald-500" />
              Round Clearance Status
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { num: 'Round 1', title: 'Resume Screening' },
                { num: 'Round 2', title: 'General Aptitude' },
                { num: 'Round 3', title: 'Role-Specific Tech' },
              ].map(round => (
                <div key={round.num} className="p-3 bg-emerald-500/8 border border-emerald-500/20 rounded-xl flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCheck size={16} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                      {round.num}
                    </span>
                    <h4 className="text-xs font-semibold text-foreground truncate">{round.title}</h4>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">Cleared</p>
                  </div>
                </div>
              ))}

              {latestInterviewReport ? (
                <div className={`p-3 rounded-xl flex items-center gap-3 border ${
                  latestInterviewReport.status === 'SELECTED'
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : latestInterviewReport.status === 'REJECTED'
                      ? 'bg-red-500/10 border-red-500/25'
                      : 'bg-amber-500/10 border-amber-500/25'
                }`}>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    latestInterviewReport.status === 'SELECTED'
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                      : latestInterviewReport.status === 'REJECTED'
                        ? 'bg-red-500/20 text-red-600 dark:text-red-400'
                        : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                  }`}>
                    {latestInterviewReport.status === 'SELECTED' ? <Trophy size={16} /> : <CheckCheck size={16} />}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Round 4 (Final)
                    </span>
                    <h4 className="text-xs font-semibold text-foreground truncate">AI Voice Interview</h4>
                    <p className={`text-[11px] font-semibold ${
                      latestInterviewReport.status === 'SELECTED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : latestInterviewReport.status === 'REJECTED'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}>
                      {latestInterviewReport.status === 'SELECTED'
                        ? 'Selected'
                        : latestInterviewReport.status === 'REJECTED'
                          ? 'Not Selected'
                          : 'Awaiting Decision'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-violet-500/12 border border-violet-500/40 rounded-xl flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                    <Mic size={16} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400 block">
                      Round 4 (Final)
                    </span>
                    <h4 className="text-xs font-semibold text-foreground truncate">AI Voice Interview</h4>
                    <p className="text-[11px] text-violet-600 dark:text-violet-400 font-semibold">Active · Ready</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── PENDING TESTS ALERT ── */}
      {activeTestsCount > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/25 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-3 flex-1">
            <div className="p-2 bg-amber-500/20 text-amber-700 dark:text-amber-400 rounded-xl shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-foreground">
                {activeTestsCount} Pending {activeTestsCount === 1 ? 'Assessment' : 'Assessments'}
              </h3>
              <p className="text-xs text-muted-foreground">
                Complete your assigned aptitude tests to move your applications forward.
              </p>
            </div>
          </div>
          <Link
            to="/student/tests"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-semibold text-xs rounded-xl transition-all shrink-0"
          >
            <span>Start Tests</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      )}

      {/* ── KPI STATS GRID ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/student/resume"
          className="group relative bg-card border border-border rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-blue-500/30 transition-all overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center">
              <FileText size={20} />
            </div>
            <ChevronRight size={16} className="text-muted-foreground/50 group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-foreground">
            {hasResume ? 'Uploaded' : 'Missing'}
          </p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Resume Status</p>
        </Link>

        <Link
          to="/jobs"
          className="group relative bg-card border border-border rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-emerald-500/30 transition-all overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl flex items-center justify-center">
              <Target size={20} />
            </div>
            <ChevronRight size={16} className="text-muted-foreground/50 group-hover:text-emerald-500 group-hover:translate-x-0.5 transition-all" />
          </div>
          <p className="text-2xl font-bold tabular-nums tracking-tight text-foreground">{applicationsCount}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">
            Applied Jobs{shortlistedCount > 0 ? ` · ${shortlistedCount} advancing` : ''}
          </p>
        </Link>

        <Link
          to="/student/tests"
          className="group relative bg-card border border-border rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-amber-500/30 transition-all overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-xl flex items-center justify-center">
              <Clock size={20} />
            </div>
            <ChevronRight size={16} className="text-muted-foreground/50 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all" />
          </div>
          <p className="text-2xl font-bold tabular-nums tracking-tight text-foreground">{activeTestsCount}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Pending Tests</p>
        </Link>

        <Link
          to="/student/tests"
          className="group relative bg-card border border-border rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-violet-500/30 transition-all overflow-hidden"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-violet-500/10 text-violet-600 dark:text-violet-400 rounded-xl flex items-center justify-center">
              <CheckCircle2 size={20} />
            </div>
            <ChevronRight size={16} className="text-muted-foreground/50 group-hover:text-violet-500 group-hover:translate-x-0.5 transition-all" />
          </div>
          <p className="text-2xl font-bold tabular-nums tracking-tight text-foreground">{completedTestsCount}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Completed Tests</p>
        </Link>
      </div>

      {/* ── MAIN CONTENT GRID ── */}
      <div className="grid lg:grid-cols-3 gap-6">

        {/* Left Column: Job Applications */}
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
            <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
                  <Building2 size={18} className="text-primary" />
                  <span>My Job Applications</span>
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Track status updates and interview invitations in real time
                </p>
              </div>

              {applications.length > 0 && (
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/60 self-start sm:self-auto">
                  {APP_FILTERS.map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAppFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        appFilter === f.id
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {applications.length === 0 ? (
              <div className="p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                  <Briefcase size={22} />
                </div>
                <p className="font-semibold text-foreground">No applications yet</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                  Explore open roles and submit your first application to start tracking progress here.
                </p>
                <Link
                  to="/jobs"
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground font-semibold text-xs rounded-xl hover:bg-primary/90 transition-all"
                >
                  Browse Open Jobs <ArrowRight size={13} />
                </Link>
              </div>
            ) : filteredApplications.length === 0 ? (
              <div className="p-10 text-center text-muted-foreground">
                <p className="text-sm font-medium text-foreground">No applications match this filter</p>
                <button
                  type="button"
                  onClick={() => setAppFilter('ALL')}
                  className="mt-2 text-xs font-semibold text-primary hover:underline"
                >
                  Show all applications
                </button>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filteredApplications.map((app) => {
                  const companyName = app.job?.recruiter?.companyName || 'Confidential';
                  const logoInitial = companyName.charAt(0).toUpperCase();
                  const statusCls = STATUS_BADGES[app.status] || STATUS_BADGES.APPLIED;
                  const report = interviewReportsByApplication[app.id];
                  const matchScore = typeof app.matchScore === 'number' && app.matchScore > 0
                    ? Math.round(app.matchScore)
                    : null;

                  return (
                    <div
                      key={app.id}
                      className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                        {app.job?.recruiter?.companyLogo ? (
                          <img
                            src={app.job.recruiter.companyLogo}
                            alt={companyName}
                            className="w-11 h-11 rounded-xl object-cover border border-border shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 bg-primary/10 text-primary font-bold text-base flex items-center justify-center rounded-xl border border-primary/15 shrink-0">
                            {logoInitial}
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <h4 className="font-semibold text-sm text-foreground truncate">
                            {app.job?.title || 'Untitled Role'}
                          </h4>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span className="truncate font-medium">{companyName}</span>
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={11} />
                              {new Date(app.appliedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                            {matchScore !== null && (
                              <span className="inline-flex items-center gap-1 text-primary font-semibold">
                                <TrendingUp size={11} /> {matchScore}% match
                              </span>
                            )}
                          </div>
                          {(app.status === 'INTERVIEW' || app.status === 'OFFERED') && (
                            <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                              <CheckCheck size={12} />
                              <span>Rounds 1–3 cleared</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center flex-wrap gap-2 shrink-0 pl-14 sm:pl-0">
                        {(app.status === 'INTERVIEW' || app.status === 'OFFERED') ? (
                          report ? (
                            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border ${
                              report.status === 'SELECTED'
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                                : report.status === 'REJECTED'
                                  ? 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400'
                                  : 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-400'
                            }`}>
                              <CheckCheck size={13} />
                              {report.status === 'SELECTED' ? 'Selected' : report.status === 'REJECTED' ? 'Not Selected' : 'Submitted'}
                            </span>
                          ) : (
                            <Link
                              to={`/student/interview?applicationId=${encodeURIComponent(app.id)}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl transition-all shadow-sm"
                            >
                              <Mic size={13} /> Enter Room
                            </Link>
                          )
                        ) : app.job?.test && app.job.test.status === 'PUBLISHED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-[11px] font-medium rounded-lg">
                            <ClipboardList size={11} /> Test Assigned
                          </span>
                        )}
                        <span className={`px-2.5 py-1 text-[11px] font-semibold rounded-full border whitespace-nowrap ${statusCls}`}>
                          {app.status === 'INTERVIEW' ? 'INTERVIEW' : app.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Assessments & Next Steps */}
        <div className="space-y-6">

          {/* Assessments Summary Card */}
          <section className="bg-card border border-border rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
                <Trophy size={17} className="text-amber-500" />
                <span>Assessments</span>
              </h2>
              <Link to="/student/tests" className="text-xs font-semibold text-primary hover:underline">
                View all
              </Link>
            </div>

            <div className="p-4 rounded-xl bg-muted/40 border border-border/60 space-y-3">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-2xl font-bold tabular-nums text-foreground">
                    {completedTestsCount}
                    <span className="text-sm font-medium text-muted-foreground"> / {totalTests}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">Tests completed</p>
                </div>
                <span className="text-xs font-semibold text-primary tabular-nums">{testProgress}%</span>
              </div>
              <div className="w-full h-2 bg-background rounded-full overflow-hidden border border-border/60">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-700"
                  style={{ width: `${testProgress}%` }}
                />
              </div>
            </div>

            {activeTestsCount > 0 ? (
              <Link
                to="/student/tests"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary/90 transition-all"
              >
                <span>Resume Pending Tests ({activeTestsCount})</span>
                <ArrowRight size={13} />
              </Link>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-1">
                All caught up — no pending tests right now.
              </p>
            )}
          </section>

          {/* Smart Profile Checklist / Recommended Actions */}
          <section className="bg-card border border-border rounded-2xl shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground">Next Steps</h2>
              <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                {completedSections}/{profileChecks.length} done
              </span>
            </div>

            <div className="space-y-2">
              {profileChecks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    className={`flex items-center gap-3 p-3 rounded-xl border transition-all group ${
                      item.done
                        ? 'bg-emerald-500/5 border-emerald-500/20 hover:bg-emerald-500/10'
                        : 'bg-background border-border hover:border-primary/30 hover:bg-muted/30'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      item.done
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-muted text-muted-foreground group-hover:text-primary group-hover:bg-primary/10'
                    }`}>
                      {item.done ? <CheckCircle2 size={16} /> : <Icon size={16} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs font-semibold truncate ${item.done ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                        {item.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">{item.desc}</p>
                    </div>
                    {!item.done && (
                      <ChevronRight size={14} className="text-muted-foreground/60 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
                    )}
                  </Link>
                );
              })}
            </div>
          </section>

        </div>
      </div>
    </div>
  );
};

export default StudentDashboard;
