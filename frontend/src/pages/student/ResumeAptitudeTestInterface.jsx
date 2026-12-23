import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../lib/axios';
import {
  Clock, AlertTriangle, CheckCircle2, Play, Send, ChevronRight, ChevronLeft,
  Sparkles, Database, Code, Cpu, BookOpen, Layers, Lock, ShieldAlert, Award,
  Terminal, CheckCheck, XCircle, RotateCcw, Camera, ShieldCheck, Video, Building2
} from 'lucide-react';
import ViolationModal from '../../components/ViolationModal';
import { useProctoring } from '../../hooks/useProctoring';
import { useHardwareMonitor } from '../../hooks/useHardwareMonitor';

const MAX_VIOLATIONS = 5;

const ResumeAptitudeTestInterface = () => {
  const { attemptId } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(null);
  const [visibleQuestions, setVisibleQuestions] = useState([]);
  const [remainingSeconds, setRemainingSeconds] = useState(2700);
  const [currentIdx, setCurrentIdx] = useState(0);

  // Form & Autosave states
  const [answersMap, setAnswersMap] = useState({});
  const [submittingQ, setSubmittingQ] = useState(null);
  const [saveStatusMap, setSaveStatusMap] = useState({});
  const autosaveTimerRef = useRef({});
  const revisionRef = useRef({});       // monotonic version per questionId
  const latestDraftRef = useRef({});    // latest local text/code per questionId
  const inFlightRef = useRef({});       // true while a save request is active for questionId
  const pendingRef = useRef({});        // { [qId]: question } if newer edit arrived during save
  const attemptIdRef = useRef(null);

  // SQL Sandbox state
  const [sqlDraft, setSqlDraft] = useState('');
  const [sqlExecResult, setSqlExecResult] = useState(null);
  const [executingSql, setExecutingSql] = useState(false);

  // DSA Code state per questionId
  const [codeMap, setCodeMap] = useState({});         // { [qId]: code string }
  const [langMap, setLangMap] = useState({});         // { [qId]: 'python' | 'java' }
  const [runResults, setRunResults] = useState({});   // { [qId]: { sampleResults, samplePassed, sampleTotal } }
  const [submitResults, setSubmitResults] = useState({}); // { [qId]: { testCasesResult, isCorrect, sampleResults } }
  const [runningCode, setRunningCode] = useState(null);
  const [submittingCode, setSubmittingCode] = useState(null);

  // Proctoring states
  const [tabViolations, setTabViolations] = useState(0);
  const [fullscreenViolations, setFullscreenViolations] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(typeof document !== 'undefined' && document.fullscreenElement));
  const [showViolationModal, setShowViolationModal] = useState(false);
  const [pasteWarning, setPasteWarning] = useState('');
  const [proctorWarning, setProctorWarning] = useState(null);
  const [isFinished, setIsFinished] = useState(false);
  const [isSubmittingTest, setIsSubmittingTest] = useState(false);
  const [redirectCountdown, setRedirectCountdown] = useState(5);
  const [hardwareBypassed, setHardwareBypassed] = useState(false);

  const cameraVideoRef = useRef(null);
  const proctorStartedRef = useRef(false);

  // Companion Python Proctoring Hook (http://localhost:8765)
  const {
    status: pythonProctorStatus,
    errorMsg: pythonProctorError,
    startProctoring,
    stopProctoring
  } = useProctoring(
    attempt?.id,
    'APTITUDE',
    (msg, eventType) => {
      setPasteWarning(msg);
      setProctorWarning({ message: msg, type: eventType });
    }
  );

  // Camera & Mic Hardware Monitor (releases video so Python companion has exclusive camera access)
  const {
    hasPermissions: hardwarePermissions,
    hardwareError,
    isHardwareLost,
    requestPermissions,
    stream: hardwareStream
  } = useHardwareMonitor(!isFinished && !loading && !hardwareBypassed, { holdVideo: false });

  const [proctorFrameTs, setProctorFrameTs] = useState(Date.now());
  const [proctorFrameError, setProctorFrameError] = useState(false);

  useEffect(() => {
    if (pythonProctorStatus !== 'active') return;
    setProctorFrameError(false);
    const interval = setInterval(() => {
      setProctorFrameTs(Date.now());
    }, 500);
    return () => clearInterval(interval);
  }, [pythonProctorStatus]);

  // Bind fallback hardware webcam stream to video element if ever active
  useEffect(() => {
    if (cameraVideoRef.current && hardwareStream) {
      cameraVideoRef.current.srcObject = hardwareStream;
    }
  }, [hardwareStream]);

  // Start proctoring companion when session is active
  useEffect(() => {
    if (!loading && !isFinished && !hardwareBypassed && attempt?.id && !proctorStartedRef.current) {
      proctorStartedRef.current = true;
      startProctoring();
    }
  }, [loading, isFinished, hardwareBypassed, attempt?.id]);

  // Stop proctoring on finish or bypass
  useEffect(() => {
    if ((isFinished || hardwareBypassed) && proctorStartedRef.current) {
      proctorStartedRef.current = false;
      stopProctoring();
    }
  }, [isFinished, hardwareBypassed]);

  const enterFullscreen = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(Boolean(document.fullscreenElement));
    } catch (err) {
      console.warn('Fullscreen entry failed', err);
    }
  };

  const handleBlockPaste = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setPasteWarning('Pasting answers is strictly disabled during this proctored assessment. Please type your answer directly.');
    setTimeout(() => setPasteWarning(''), 6000);
  };

  // Fetch session data
  useEffect(() => {
    let mounted = true;

    const fetchSession = async () => {
      try {
        setLoading(true);
        let res;
        if (!attemptId || attemptId === 'start' || attemptId.length > 20) {
          res = await api.get(`/student/resume-aptitude/session/${attemptId}`);
        } else {
          res = await api.post('/student/resume-aptitude/start', { jobId: attemptId });
        }

        if (!mounted) return;
        const data = res.data;
        setAttempt(data.attempt);
        setVisibleQuestions(data.visibleQuestions || data.attempt?.questions || []);
        setRemainingSeconds(data.remainingSeconds || 2700);

        // Pre-fill answers map
        const initialAnswers = {};
        const initialStatus = {};
        const initialCodes = {};
        const initialSubmitResults = {};

        (data.attempt?.answers || []).forEach(a => {
          if (!a.questionId) return;
          initialAnswers[a.questionId] = a.studentAnswer || '';
          if (a.studentAnswer) initialStatus[a.questionId] = 'saved';
          // Restore code for DSA_CODE answers
          const q = (data.attempt?.questions || []).find(q => q.id === a.questionId);
          if (q?.category === 'DSA_CODE') {
            initialCodes[a.questionId] = a.studentAnswer || q.starterCode || '';
            if (a.testCasesResult) {
              initialSubmitResults[a.questionId] = { testCasesResult: a.testCasesResult, isCorrect: a.isCorrect };
            }
          }
        });

        // Set starter code & default language for DSA questions
        const initialLangs = {};
        (data.attempt?.questions || []).forEach(q => {
          if (q.category === 'DSA_CODE') {
            initialLangs[q.id] = q.language === 'java' ? 'java' : 'python';
            if (!initialCodes[q.id]) {
              initialCodes[q.id] = initialLangs[q.id] === 'java'
                ? (q.starterCodeJava || q.starterCode || '')
                : (q.starterCodePython || q.starterCode || '');
            }
          }
        });
        setLangMap(initialLangs);

        setAnswersMap(initialAnswers);
        setSaveStatusMap(initialStatus);
        setCodeMap(initialCodes);
        setSubmitResults(initialSubmitResults);
        attemptIdRef.current = data.attempt?.id || null;

        // Seed latestDraftRef from server state (and restore any newer local backup)
        const seededDrafts = { ...initialAnswers, ...initialCodes };
        let localBackup = {};
        try {
          const raw = localStorage.getItem(`resume-aptitude-draft:${data.attempt?.id}`);
          if (raw) localBackup = JSON.parse(raw) || {};
        } catch { /* ignore storage errors */ }

        Object.entries(localBackup).forEach(([qId, val]) => {
          if (typeof val === 'string' && val.trim() && val !== seededDrafts[qId]) {
            const q = (data.attempt?.questions || []).find(item => item.id === qId);
            if (!q) return;
            seededDrafts[qId] = val;
            if (q.category === 'DSA_CODE') {
              initialCodes[qId] = val;
            } else {
              initialAnswers[qId] = val;
            }
            initialStatus[qId] = 'unsaved';
          }
        });

        latestDraftRef.current = seededDrafts;
        setAnswersMap({ ...initialAnswers });
        setCodeMap({ ...initialCodes });
        setSaveStatusMap({ ...initialStatus });

        // Initialize sqlDraft if first visible question is SQL
        const firstQ = (data.visibleQuestions || data.attempt?.questions || [])[0];
        if (firstQ?.category === 'SQL') {
          setSqlDraft(seededDrafts[firstQ.id] || '');
        }
      } catch (err) {
        if (mounted) {
          setError(err.response?.data?.message || 'Failed to initialize aptitude session');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchSession();
    return () => { mounted = false; };
  }, [attemptId]);

  // Persist local draft backup so refreshes never lose unsaved typing
  const persistLocalBackup = (qId, value) => {
    const activeAttemptId = attemptIdRef.current || attempt?.id;
    if (!activeAttemptId) return;
    try {
      const key = `resume-aptitude-draft:${activeAttemptId}`;
      const existing = JSON.parse(localStorage.getItem(key) || '{}');
      existing[qId] = value;
      localStorage.setItem(key, JSON.stringify(existing));
    } catch { /* ignore quota / private mode errors */ }
  };

  // Clear local draft backup once the test is finished
  useEffect(() => {
    if (!isFinished) return;
    const activeAttemptId = attemptIdRef.current || attempt?.id;
    if (activeAttemptId) {
      try { localStorage.removeItem(`resume-aptitude-draft:${activeAttemptId}`); } catch {}
    }
    Object.values(autosaveTimerRef.current).forEach(clearTimeout);
    autosaveTimerRef.current = {};
  }, [isFinished, attempt?.id]);

  // Cleanup pending debounce timers on unmount
  useEffect(() => {
    return () => {
      Object.values(autosaveTimerRef.current).forEach(clearTimeout);
    };
  }, []);

  // Keep SQL editor in sync whenever the active question changes (tab click, Prev, or Next)
  useEffect(() => {
    const activeQ = visibleQuestions[currentIdx];
    if (activeQ?.category === 'SQL') {
      const draft = latestDraftRef.current[activeQ.id] ?? answersMap[activeQ.id] ?? '';
      setSqlDraft(draft);
      setSqlExecResult(null);
    }
    // Intentionally only re-sync on question switch, never on save/refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx, visibleQuestions[currentIdx]?.id]);

  // Serialized, revision-checked save (NEVER overwrites newer local typing with stale responses)
  const saveAnswerToServer = async (q, textValue, { isAutosave = false } = {}) => {
    const activeAttemptId = attemptIdRef.current || attempt?.id;
    if (!activeAttemptId || !q) return;

    const latestValue = textValue !== undefined
      ? textValue
      : (latestDraftRef.current[q.id] ?? (q.category === 'SQL' ? sqlDraft : q.category === 'DSA_CODE' ? (codeMap[q.id] || '') : (answersMap[q.id] || '')));

    if (!latestValue || !latestValue.trim()) return;

    // If a request is already in-flight for this question, queue a follow-up with the latest draft
    if (inFlightRef.current[q.id]) {
      pendingRef.current[q.id] = q;
      return;
    }

    const sentRev = revisionRef.current[q.id] || 0;
    inFlightRef.current[q.id] = true;
    setSaveStatusMap(prev => ({ ...prev, [q.id]: 'saving' }));
    if (!isAutosave) setSubmittingQ(q.id);

    try {
      await api.post(`/student/resume-aptitude/session/${activeAttemptId}/submit-answer`, {
        questionId: q.id,
        studentAnswer: latestValue
      });

      // Only mark as 'saved' if the user hasn't typed anything newer while this save was in-flight
      if ((revisionRef.current[q.id] || 0) === sentRev) {
        setSaveStatusMap(prev => ({ ...prev, [q.id]: 'saved' }));
      } else {
        setSaveStatusMap(prev => ({ ...prev, [q.id]: 'unsaved' }));
      }

      // Only refresh visibleQuestions for explicit Save or Project Ladder updates
      if (!isAutosave || q.category === 'PROJECT_LADDER') {
        const res = await api.get(`/student/resume-aptitude/session/${activeAttemptId}`);
        setVisibleQuestions(res.data.visibleQuestions || []);
        setAttempt(res.data.attempt);
      }
    } catch (err) {
      console.error('Autosave error', err);
      setSaveStatusMap(prev => ({ ...prev, [q.id]: 'unsaved' }));
    } finally {
      inFlightRef.current[q.id] = false;
      if (!isAutosave) setSubmittingQ(null);

      // Flush the latest draft immediately if newer edits arrived while saving
      const queuedQ = pendingRef.current[q.id];
      if (queuedQ) {
        delete pendingRef.current[q.id];
        if ((revisionRef.current[q.id] || 0) !== sentRev) {
          saveAnswerToServer(queuedQ, undefined, { isAutosave: true });
        }
      }
    }
  };

  // Debounced autosave scheduler (per question)
  const scheduleAutosave = (q, value, delayMs = 1200) => {
    if (!q?.id) return;
    if (autosaveTimerRef.current[q.id]) {
      clearTimeout(autosaveTimerRef.current[q.id]);
    }
    if (!value || !value.trim()) return;
    autosaveTimerRef.current[q.id] = setTimeout(() => {
      delete autosaveTimerRef.current[q.id];
      saveAnswerToServer(q, undefined, { isAutosave: true });
    }, delayMs);
  };

  const flushQuestionAutosave = (q) => {
    if (!q?.id) return;
    if (autosaveTimerRef.current[q.id]) {
      clearTimeout(autosaveTimerRef.current[q.id]);
      delete autosaveTimerRef.current[q.id];
      saveAnswerToServer(q, undefined, { isAutosave: true });
    }
  };

  // Short-answer input with race-free debounced autosave
  const handleInputChange = (q, value) => {
    revisionRef.current[q.id] = (revisionRef.current[q.id] || 0) + 1;
    latestDraftRef.current[q.id] = value;
    persistLocalBackup(q.id, value);
    setAnswersMap(prev => ({ ...prev, [q.id]: value }));
    setSaveStatusMap(prev => ({ ...prev, [q.id]: 'unsaved' }));
    scheduleAutosave(q, value);
  };

  // SQL input with race-free debounced autosave
  const handleSqlDraftChange = (q, value) => {
    revisionRef.current[q.id] = (revisionRef.current[q.id] || 0) + 1;
    latestDraftRef.current[q.id] = value;
    persistLocalBackup(q.id, value);
    setSqlDraft(value);
    setAnswersMap(prev => ({ ...prev, [q.id]: value }));
    setSaveStatusMap(prev => ({ ...prev, [q.id]: 'unsaved' }));
    scheduleAutosave(q, value);
  };

  const handleSubmitAnswer = async (q) => {
    if (autosaveTimerRef.current[q.id]) {
      clearTimeout(autosaveTimerRef.current[q.id]);
      delete autosaveTimerRef.current[q.id];
    }
    const studentAnswer = latestDraftRef.current[q.id] ?? (q.category === 'SQL' ? sqlDraft : (answersMap[q.id] || ''));
    await saveAnswerToServer(q, studentAnswer, { isAutosave: false });
  };

  // SQL Sandbox execution
  const handleRunSqlSandbox = async (qId) => {
    if (!sqlDraft.trim()) return;
    setExecutingSql(true);
    setSqlExecResult(null);
    try {
      const { data } = await api.post(`/student/resume-aptitude/session/${attempt.id}/execute-sql`, {
        questionId: qId,
        query: sqlDraft
      });
      setSqlExecResult(data);
    } catch (err) {
      setSqlExecResult({
        success: false,
        isCorrect: false,
        error: err.response?.data?.message || err.message || 'SQL execution failed'
      });
    } finally {
      setExecutingSql(false);
    }
  };

  // DSA Code: update code state + race-free debounced draft autosave
  const handleCodeChange = (q, value) => {
    revisionRef.current[q.id] = (revisionRef.current[q.id] || 0) + 1;
    latestDraftRef.current[q.id] = value;
    persistLocalBackup(q.id, value);
    setCodeMap(prev => ({ ...prev, [q.id]: value }));
    setSaveStatusMap(prev => ({ ...prev, [q.id]: 'unsaved' }));
    scheduleAutosave(q, value, 1500);
  };

  const getSelectedLang = (q) => {
    if (!q) return 'python';
    return langMap[q.id] || (q.language === 'java' ? 'java' : 'python');
  };

  const getStarterForLang = (q, lang) => {
    if (!q) return '';
    if (lang === 'java') return q.starterCodeJava || q.starterCode || '';
    return q.starterCodePython || q.starterCode || '';
  };

  const handleLanguageSwitch = (q, nextLang) => {
    if (!q) return;
    const prevLang = getSelectedLang(q);
    if (prevLang === nextLang) return;
    const currentCode = codeMap[q.id] || '';
    const prevStarter = getStarterForLang(q, prevLang);
    setLangMap(prev => ({ ...prev, [q.id]: nextLang }));
    setRunResults(prev => ({ ...prev, [q.id]: null }));

    // Replace with the new language's starter code if empty or still unmodified starter code
    if (!currentCode.trim() || currentCode.trim() === prevStarter.trim()) {
      const nextStarter = getStarterForLang(q, nextLang);
      handleCodeChange(q, nextStarter);
    }
  };

  // DSA Code: Run against sample test cases
  const handleRunCode = async (q) => {
    const code = codeMap[q.id] || '';
    if (!code.trim()) return;
    const language = getSelectedLang(q);
    setRunningCode(q.id);
    setRunResults(prev => ({ ...prev, [q.id]: null }));
    try {
      const { data } = await api.post(`/student/resume-aptitude/session/${attempt.id}/run-code`, {
        questionId: q.id,
        code,
        language
      });
      setRunResults(prev => ({ ...prev, [q.id]: data }));
    } catch (err) {
      setRunResults(prev => ({
        ...prev,
        [q.id]: { error: err.response?.data?.message || 'Execution failed' }
      }));
    } finally {
      setRunningCode(null);
    }
  };

  // DSA Code: Submit final code — evaluates hidden test cases
  const handleSubmitCode = async (q) => {
    const code = codeMap[q.id] || '';
    if (!code.trim()) return;
    const language = getSelectedLang(q);
    setSubmittingCode(q.id);
    try {
      const { data } = await api.post(`/student/resume-aptitude/session/${attempt.id}/submit-code`, {
        questionId: q.id,
        code,
        language
      });
      setSubmitResults(prev => ({ ...prev, [q.id]: data }));
      setSaveStatusMap(prev => ({ ...prev, [q.id]: 'saved' }));
      setRunResults(prev => ({ ...prev, [q.id]: { sampleResults: data.sampleResults } }));
    } catch (err) {
      alert(err.response?.data?.message || 'Code submission failed');
    } finally {
      setSubmittingCode(null);
    }
  };

  // Server-authoritative countdown timer
  useEffect(() => {
    if (loading || isFinished || remainingSeconds <= 0) return;

    const timer = setInterval(() => {
      setRemainingSeconds(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          handleAutoSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [loading, isFinished, remainingSeconds]);

  // Proctoring: Tab switch, Fullscreen enforcement & Global Paste blocker
  useEffect(() => {
    if (isFinished || loading) return;

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setFullscreenViolations(prev => {
          const updated = prev + 1;
          setPasteWarning(`Fullscreen exited! Proctor warning (${updated}/${MAX_VIOLATIONS}). Please remain in fullscreen.`);
          if (updated >= MAX_VIOLATIONS) {
            handleAutoSubmit('Disqualified: Exceeded maximum fullscreen exits.');
          }
          return updated;
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setTabViolations(prev => {
          const updated = prev + 1;
          setShowViolationModal(true);
          if (updated >= MAX_VIOLATIONS) handleAutoSubmit('Disqualified: Max tab violations exceeded.');
          return updated;
        });
      }
    };

    const handleGlobalPaste = (e) => {
      e.preventDefault();
      e.stopPropagation();
      setPasteWarning('Pasting answers is strictly disabled during this proctored assessment. Please type directly.');
      setTimeout(() => setPasteWarning(''), 6000);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('paste', handleGlobalPaste);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('paste', handleGlobalPaste);
    };
  }, [isFinished, loading]);

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleFinishTest = async () => {
    setIsSubmittingTest(true);
    try {
      // Cancel pending debounce timers and flush any unsaved drafts before final submit
      Object.values(autosaveTimerRef.current).forEach(clearTimeout);
      autosaveTimerRef.current = {};

      const activeAttemptId = attemptIdRef.current || attempt?.id;
      const unsavedQuestions = visibleQuestions.filter(q => {
        const val = latestDraftRef.current[q.id];
        return saveStatusMap[q.id] === 'unsaved' && typeof val === 'string' && val.trim();
      });

      await Promise.all(unsavedQuestions.map(q =>
        api.post(`/student/resume-aptitude/session/${activeAttemptId}/submit-answer`, {
          questionId: q.id,
          studentAnswer: latestDraftRef.current[q.id]
        }).catch(() => {})
      ));

      await api.post(`/student/resume-aptitude/session/${activeAttemptId}/submit`);
      setIsFinished(true);
    } catch (err) {
      console.error('Submission failed', err);
    } finally {
      setIsSubmittingTest(false);
    }
  };

  const handleAutoSubmit = async (reason = 'Timer expired') => {
    setIsFinished(true);
    try { await api.post(`/student/resume-aptitude/session/${attempt?.id}/submit`); } catch (e) {}
  };

  // Auto-redirect to student dashboard 5s after test finishes
  useEffect(() => {
    if (!isFinished) return;
    setRedirectCountdown(5);
    const interval = setInterval(() => {
      setRedirectCountdown(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          navigate('/student');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isFinished]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 bg-card border border-border rounded-3xl shadow-xl text-center space-y-6 animate-in fade-in duration-300">
        <div className="relative w-20 h-20 mx-auto">
          <div className="absolute inset-0 rounded-full border-4 border-primary/20 animate-ping opacity-40" />
          <div className="relative w-20 h-20 rounded-full bg-primary/10 border-2 border-primary/40 flex items-center justify-center text-primary shadow-inner">
            <Sparkles size={36} className="animate-spin text-primary" style={{ animationDuration: '6s' }} />
          </div>
        </div>

        <div>
          <h2 className="text-xl font-bold text-foreground">AI Assessment Engine Initializing</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto leading-relaxed">
            Synthesizing personalized challenges and an adaptive Project Ladder based on your verified resume and target Job Description.
          </p>
        </div>

        <div className="space-y-3 max-w-md mx-auto text-left text-xs bg-muted/30 p-4 rounded-2xl border border-border/60">
          <div className="flex items-center gap-2.5 text-foreground font-semibold">
            <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
            <span>Analyzing candidate projects, tech stack & competencies</span>
          </div>
          <div className="flex items-center gap-2.5 text-foreground font-semibold">
            <CheckCircle2 size={15} className="text-emerald-500 shrink-0" />
            <span>Extracting core Job Description criteria & expectations</span>
          </div>
          <div className="flex items-center gap-2.5 text-primary font-semibold animate-pulse">
            <Clock size={15} className="text-primary shrink-0" />
            <span>Generating dynamic 3-level Project Ladder tailored to your real work</span>
          </div>
          <div className="flex items-center gap-2.5 text-muted-foreground font-medium">
            <div className="w-3.5 h-3.5 rounded-full border border-muted-foreground/40 shrink-0 ml-0.5" />
            <span>Calibrating accessible real-world question difficulty</span>
          </div>
        </div>

        <div className="text-[11px] text-muted-foreground italic">
          Please stay on this page. Your customized proctored assessment is loading...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto bg-card border rounded-2xl p-8 text-center space-y-4 my-10">
        <AlertTriangle size={36} className="text-destructive mx-auto" />
        <h2 className="text-xl font-bold">Aptitude Session Error</h2>
        <p className="text-muted-foreground text-sm">{error}</p>
        <button onClick={() => navigate('/student/tests')} className="px-4 py-2 bg-primary text-primary-foreground rounded-xl text-sm font-semibold">
          Back to Tests
        </button>
      </div>
    );
  }

  if (isFinished) {
    return (
      <div className="max-w-2xl mx-auto bg-card border rounded-2xl p-10 text-center space-y-6 my-10 shadow-lg animate-in fade-in duration-300">
        <div className="w-16 h-16 bg-emerald-500/10 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
          <CheckCircle2 size={36} />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-foreground">Assessment Completed Successfully!</h2>
          <p className="text-muted-foreground text-sm mt-1">
            Your responses have been recorded and securely submitted for evaluation.
          </p>
        </div>

        <div className="p-4 bg-muted/40 rounded-xl text-left space-y-2 text-sm border border-border/60">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Session Status:</span>
            <span className="font-semibold text-emerald-600">COMPLETED & SUBMITTED</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Round Duration:</span>
            <span className="font-semibold">45 Minutes</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Total Questions:</span>
            <span className="font-semibold">15</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Evaluation Status:</span>
            <span className="font-semibold text-primary">Results Will Be Declared Soon</span>
          </div>
        </div>

        <div className="bg-primary/5 border border-primary/20 rounded-2xl px-5 py-4 text-xs text-foreground leading-relaxed text-left space-y-1.5">
          <p className="font-bold flex items-center gap-1.5 text-primary">
            <span>Next Steps:</span>
          </p>
          <p className="text-muted-foreground">
            Results will be declared soon. Once the hiring team reviews your assessment performance and assigns you to the technical interview round, the interview session will be unlocked directly on your dashboard.
          </p>
        </div>

        <div className="pt-2 space-y-3">
          <p className="text-xs text-muted-foreground text-center">
            Redirecting to your dashboard in <span className="font-bold text-primary">{redirectCountdown}s</span>...
          </p>
          <button
            onClick={() => navigate('/student')}
            className="w-full px-6 py-3.5 bg-primary text-primary-foreground rounded-xl font-bold text-sm hover:bg-primary/90 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
          >
            Go to Dashboard Now
          </button>
        </div>
      </div>
    );
  }

  const currentQ = visibleQuestions[currentIdx] || visibleQuestions[0];
  const skillExtraction = attempt?.skillExtraction || {};

  // Helper: save status badge
  const SaveStatusBadge = ({ qId }) => {
    const status = saveStatusMap[qId];
    if (status === 'saved') return <span className="text-emerald-600 text-xs font-semibold flex items-center gap-1"><CheckCircle2 size={13} /> Saved</span>;
    if (status === 'saving') return <span className="text-primary text-xs font-semibold flex items-center gap-1 animate-pulse"><Sparkles size={13} /> Saving...</span>;
    if (status === 'unsaved') return <span className="text-amber-600 text-xs font-semibold flex items-center gap-1"><Clock size={13} /> Unsaved</span>;
    return null;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 p-4 lg:p-6">
      {/* Fullscreen Required Modal Overlay */}
      {!isFullscreen && !loading && !isFinished && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-card border border-border max-w-md w-full p-6 rounded-2xl shadow-2xl text-center space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 bg-amber-500/10 text-amber-500 rounded-2xl flex items-center justify-center mx-auto">
              <Lock size={28} />
            </div>
            <h2 className="text-xl font-bold">Fullscreen Proctoring Required</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              This role-specific aptitude assessment is strictly proctored. You must remain in full-screen mode to read and answer questions.
            </p>
            {fullscreenViolations > 0 && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-xl text-xs text-destructive font-semibold">
                Warning: Fullscreen exited {fullscreenViolations}/{MAX_VIOLATIONS} times. Exceeding the limit will auto-submit your test.
              </div>
            )}
            <button
              onClick={enterFullscreen}
              className="w-full py-3 bg-primary text-primary-foreground font-bold text-sm rounded-xl hover:bg-primary/90 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock size={16} /> Enter Fullscreen & Continue
            </button>
          </div>
        </div>
      )}

      {/* Floating Real-Time Proctoring Alert Toast */}
      {proctorWarning && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 max-w-lg w-full px-4 animate-in fade-in slide-in-from-top-4 duration-200">
          <div className="p-4 bg-destructive text-destructive-foreground rounded-2xl shadow-2xl flex items-center justify-between gap-3 border-2 border-white/20">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/20 rounded-xl shrink-0">
                <ShieldAlert size={20} className="animate-pulse" />
              </div>
              <div>
                <div className="font-extrabold text-xs uppercase tracking-wider">AI Proctoring Alert</div>
                <div className="text-xs font-semibold">{proctorWarning.message || proctorWarning}</div>
              </div>
            </div>
            <button onClick={() => setProctorWarning(null)} className="p-1 hover:bg-white/20 rounded-lg transition-colors shrink-0">
              <XCircle size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Paste & Proctor Alert Banner */}
      {pasteWarning && (
        <div className="p-3.5 bg-amber-500/15 border border-amber-500/30 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-between gap-2 shadow-sm animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2">
            <ShieldAlert size={16} className="text-amber-500 shrink-0" />
            <span>{pasteWarning}</span>
          </div>
          <button onClick={() => setPasteWarning('')} className="p-1 hover:bg-amber-500/20 rounded-lg transition-colors">
            <XCircle size={14} />
          </button>
        </div>
      )}

      {/* Violation Modal */}
      {showViolationModal && (
        <ViolationModal
          violations={tabViolations}
          maxViolations={MAX_VIOLATIONS}
          onClose={() => setShowViolationModal(false)}
        />
      )}

      {/* Header */}
      <div className="bg-card border border-border rounded-2xl p-4 sticky top-4 z-20 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-bold text-lg flex items-center gap-2">
              <Sparkles size={20} className="text-primary" /> Role-Specific Aptitude Round
            </h1>
            {(attempt?.companyName || attempt?.job?.companyName) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-primary/10 text-primary border border-primary/20 rounded-lg text-xs font-bold">
                <Building2 size={12} /> {attempt?.companyName || attempt?.job?.companyName}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            15 Questions · 2 DSA Code + 3 SQL + 2 Theory + 8 Project Ladder · 45 minutes
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold bg-muted/60">
            <span className={`w-2 h-2 rounded-full ${
              pythonProctorStatus === 'active' 
                ? 'bg-green-500 animate-pulse' 
                : pythonProctorStatus === 'issue'
                ? 'bg-amber-500 animate-pulse'
                : 'bg-muted-foreground'
            }`} />
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {pythonProctorStatus === 'active' 
                ? 'AI Monitor On' 
                : pythonProctorStatus === 'issue'
                ? 'Proctor Standby'
                : 'Proctoring Ready'}
            </span>
          </div>

          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${isFullscreen ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-amber-500/10 text-amber-600 border-amber-500/20'}`}>
            <Lock size={13} />
            <span>{isFullscreen ? 'Fullscreen Active' : 'Windowed'}</span>
          </div>

          <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono text-sm font-bold ${remainingSeconds < 300 ? 'bg-destructive/10 text-destructive border border-destructive/20 animate-pulse' : 'bg-primary/10 text-primary'}`}>
            <Clock size={16} />
            <span>{formatTimer(remainingSeconds)}</span>
          </div>

          <button
            onClick={handleFinishTest}
            disabled={isSubmittingTest}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {isSubmittingTest ? 'Submitting...' : 'Finish & Submit'}
          </button>
        </div>
      </div>

      {/* Skill Gap Overview */}
      {skillExtraction && (
        <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1.5">
            <Layers size={14} className="text-primary" /> Candidate Skill Gap & Project Topic Analysis
          </h2>
          <div className="grid md:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-muted-foreground mb-1.5 font-medium">Matched Skills (JD & Resume):</p>
              <div className="flex flex-wrap gap-1">
                {(skillExtraction.matchedSkills || []).map(s => (
                  <span key={s} className="px-2 py-0.5 bg-emerald-500/10 text-emerald-600 rounded-full font-medium">{s}</span>
                ))}
              </div>
            </div>
            <div>
              <p className="text-muted-foreground mb-1.5 font-medium">Claimed Unverified Skills:</p>
              <div className="flex flex-wrap gap-1">
                {(skillExtraction.claimedUnverifiedSkills || []).map(s => (
                  <span key={s} className="px-2 py-0.5 bg-amber-500/10 text-amber-600 rounded-full font-medium">{s}</span>
                ))}
              </div>
            </div>
            <div>
              <p className="text-muted-foreground mb-1.5 font-medium">Core Project Topics (Ladder):</p>
              <div className="flex flex-wrap gap-1">
                {(skillExtraction.coreTopics || []).map(t => (
                  <span key={t} className="px-2 py-0.5 bg-primary/10 text-primary rounded-full font-bold uppercase">{t}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Question Selector Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {visibleQuestions.map((q, idx) => {
          const isAnswered = Boolean(answersMap[q.id] || (q.category === 'DSA_CODE' && submitResults[q.id]));
          const isCurrent = idx === currentIdx;
          const isLocked = q.isStopped || !q.isUnlocked;
          const catColor = q.category === 'DSA_CODE' ? 'text-violet-600'
            : q.category === 'SQL' ? 'text-blue-600'
            : q.category === 'CORE_CS' ? 'text-orange-600'
            : 'text-emerald-600';

          return (
            <button
              key={q.id}
              onClick={() => {
                if (!isLocked) {
                  flushQuestionAutosave(visibleQuestions[currentIdx]);
                  setCurrentIdx(idx);
                }
              }}
              disabled={isLocked}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-all ${
                isCurrent
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : isAnswered
                  ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                  : isLocked
                  ? 'bg-muted text-muted-foreground opacity-50 cursor-not-allowed'
                  : 'bg-card border text-foreground hover:bg-muted'
              }`}
            >
              {isLocked ? <Lock size={12} /> : <span>Q{idx + 1}</span>}
              <span className={`text-[10px] opacity-80 ${isCurrent ? 'text-primary-foreground' : catColor}`}>
                ({q.category === 'DSA_CODE' ? 'CODE' : q.category === 'PROJECT_LADDER' ? 'JD' : q.category})
              </span>
            </button>
          );
        })}
      </div>

      {/* Question Card */}
      {currentQ && (
        <div className="bg-card border border-border rounded-2xl p-6 space-y-6">
          {/* Question Header */}
          <div className="flex items-center justify-between gap-4 flex-wrap pb-4 border-b border-border">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2.5 py-1 text-xs font-bold rounded-lg uppercase ${
                currentQ.category === 'DSA_CODE' ? 'bg-violet-500/10 text-violet-600'
                : currentQ.category === 'SQL' ? 'bg-blue-500/10 text-blue-600'
                : currentQ.category === 'CORE_CS' ? 'bg-orange-500/10 text-orange-600'
                : 'bg-emerald-500/10 text-emerald-600'
              }`}>
                {currentQ.category === 'DSA_CODE' ? '💻 Code Challenge' : currentQ.category}
              </span>
              <span className="text-xs text-muted-foreground font-medium">Topic: {currentQ.topic}</span>
              {currentQ.category === 'DSA_CODE' && (
                <span className="px-2 py-0.5 bg-primary/10 text-primary text-xs font-bold rounded-full uppercase">
                  {getSelectedLang(currentQ)}
                </span>
              )}
              {currentQ.level && (
                <span className="px-2 py-0.5 bg-violet-500/10 text-violet-600 text-xs font-bold rounded-full">
                  Level {currentQ.level} {currentQ.level === 1 ? '· Basic' : currentQ.level === 2 ? '· Intermediate' : '· Advanced'}
                </span>
              )}
              {currentQ.difficulty && (
                <span className={`px-2.5 py-0.5 text-xs font-bold rounded-full uppercase tracking-wider flex items-center gap-1 ${
                  currentQ.difficulty === 'EASY'
                    ? 'bg-emerald-500/15 text-emerald-600 border border-emerald-500/30'
                    : currentQ.difficulty === 'MEDIUM'
                    ? 'bg-amber-500/15 text-amber-600 border border-amber-500/30'
                    : 'bg-rose-500/15 text-rose-600 border border-rose-500/30'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    currentQ.difficulty === 'EASY' ? 'bg-emerald-500' : currentQ.difficulty === 'MEDIUM' ? 'bg-amber-500' : 'bg-rose-500'
                  }`} />
                  {currentQ.difficulty}
                </span>
              )}
            </div>
            <span className="text-xs text-muted-foreground font-medium">Marks: {currentQ.marks}</span>
          </div>

          {/* Statement */}
          <div>
            {currentQ.title && <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">{currentQ.title}</p>}
            <h3 className="text-base font-semibold leading-relaxed text-foreground">{currentQ.statement}</h3>
            {currentQ.constraints && (
              <div className="mt-3 p-3 bg-muted/40 rounded-xl text-xs text-muted-foreground font-mono whitespace-pre-wrap">
                {currentQ.constraints}
              </div>
            )}
          </div>

          {/* ── DSA CODE QUESTION ── */}
          {currentQ.category === 'DSA_CODE' ? (
            <div className="space-y-4">
              {/* Sample Test Cases */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Sample Test Cases (Visible)</p>
                {(currentQ.sampleTestCases || []).map((tc, i) => {
                  const runR = (runResults[currentQ.id]?.sampleResults || [])[i];
                  return (
                    <div key={i} className={`p-3 rounded-xl border text-xs font-mono space-y-1 ${
                      runR ? (runR.passed ? 'bg-emerald-500/8 border-emerald-500/20' : 'bg-destructive/8 border-destructive/20') : 'bg-muted/30 border-border'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground font-semibold">Test Case {i + 1}{tc.description ? ` – ${tc.description}` : ''}</span>
                        {runR && (runR.passed
                          ? <span className="text-emerald-600 font-bold flex items-center gap-1"><CheckCheck size={12} /> Passed</span>
                          : <span className="text-destructive font-bold flex items-center gap-1"><XCircle size={12} /> Failed</span>
                        )}
                      </div>
                      <div><span className="text-muted-foreground">Input: </span><span>{tc.input || '(empty)'}</span></div>
                      <div><span className="text-muted-foreground">Expected: </span><span className="text-emerald-600">{tc.expectedOutput}</span></div>
                      {runR && <div><span className="text-muted-foreground">Got: </span><span className={runR.passed ? 'text-emerald-600' : 'text-destructive'}>{runR.actualOutput || runR.error || '(no output)'}</span></div>}
                    </div>
                  );
                })}
                <p className="text-xs text-muted-foreground italic">+ 5 hidden test cases evaluated on submission.</p>
              </div>

              {/* Hidden Test Case Results (after submit) */}
              {submitResults[currentQ.id] && (
                <div className={`p-4 rounded-xl border text-xs space-y-2 ${submitResults[currentQ.id].isCorrect ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-amber-500/10 border-amber-500/20'}`}>
                  <p className="font-bold flex items-center gap-1.5">
                    {submitResults[currentQ.id].isCorrect
                      ? <span className="text-emerald-600 flex items-center gap-1"><CheckCheck size={15} /> All Hidden Tests Passed!</span>
                      : <span className="text-amber-600 flex items-center gap-1"><AlertTriangle size={15} /> Partial / Incomplete</span>
                    }
                  </p>
                  <div className="flex gap-6 text-muted-foreground">
                    <span>Visible: <strong className="text-foreground">{submitResults[currentQ.id].testCasesResult?.samplePassed}/{submitResults[currentQ.id].testCasesResult?.sampleTotal}</strong> passed</span>
                    <span>Hidden: <strong className="text-foreground">{submitResults[currentQ.id].testCasesResult?.hiddenPassed}/{submitResults[currentQ.id].testCasesResult?.hiddenTotal}</strong> passed</span>
                  </div>
                </div>
              )}

              {/* Code Editor */}
              <div>
                <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                      <Code size={13} /> Your Solution
                    </label>
                    <div className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5">
                      {[
                        { id: 'python', label: 'Python' },
                        { id: 'java', label: 'Java' }
                      ].map(lang => {
                        const active = getSelectedLang(currentQ) === lang.id;
                        return (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() => handleLanguageSwitch(currentQ, lang.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                              active
                                ? 'bg-primary text-primary-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {lang.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <SaveStatusBadge qId={currentQ.id} />
                    <button
                      type="button"
                      onClick={() => handleCodeChange(currentQ, getStarterForLang(currentQ, getSelectedLang(currentQ)))}
                      className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors cursor-pointer"
                      title="Reset to starter code"
                    >
                      <RotateCcw size={11} /> Reset
                    </button>
                  </div>
                </div>
                <textarea
                  rows={14}
                  value={codeMap[currentQ.id] || ''}
                  onChange={e => handleCodeChange(currentQ, e.target.value)}
                  onPaste={handleBlockPaste}
                  className="w-full p-3 font-mono text-sm rounded-xl bg-background border border-input focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
                  placeholder="Write your solution here (Pasting disabled)..."
                  spellCheck={false}
                />
              </div>

              {/* Actions */}
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => handleRunCode(currentQ)}
                  disabled={runningCode === currentQ.id || !(codeMap[currentQ.id] || '').trim()}
                  className="px-4 py-2 bg-secondary text-secondary-foreground rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Play size={13} />
                  {runningCode === currentQ.id ? 'Running...' : 'Run Code (Sample Tests)'}
                </button>

                <button
                  onClick={() => handleSubmitCode(currentQ)}
                  disabled={submittingCode === currentQ.id || !(codeMap[currentQ.id] || '').trim()}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Terminal size={13} />
                  {submittingCode === currentQ.id ? 'Evaluating...' : 'Submit Code & Evaluate (All Tests)'}
                </button>
              </div>
            </div>

          ) : currentQ.category === 'SQL' ? (
            /* SQL Sandbox with Interactive Schema Table & Results Grid */
            <div className="space-y-5">
              {/* Database Schema & Sample Data Tables */}
              {currentQ.tableSchema && currentQ.tableSchema.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Database size={16} className="text-blue-500" />
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Database Schema & Sample Table Records
                    </span>
                    <span className="text-[11px] text-muted-foreground font-normal">
                      (Write your query referencing these table structures)
                    </span>
                  </div>

                  <div className="grid gap-4">
                    {currentQ.tableSchema.map((tbl, tIdx) => (
                      <div key={tIdx} className="bg-muted/20 border border-border rounded-xl p-4 space-y-3 shadow-sm">
                        <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-border/60">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold bg-blue-500/10 text-blue-600 px-2.5 py-1 rounded-md border border-blue-500/20">
                              TABLE: {tbl.tableName}
                            </span>
                            {tbl.description && (
                              <span className="text-xs text-muted-foreground italic">({tbl.description})</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] text-muted-foreground font-sans">Click to insert:</span>
                            {tbl.columns.map((col, cIdx) => (
                              <button
                                key={cIdx}
                                type="button"
                                onClick={() => {
                                  setSqlDraft(prev => (prev ? `${prev} ${col.name}` : col.name));
                                }}
                                title={`Click to insert column "${col.name}" into query`}
                                className="text-[11px] font-mono px-2 py-0.5 bg-background hover:bg-primary/10 hover:border-primary/40 border border-border rounded text-foreground transition-all flex items-center gap-1 cursor-pointer active:scale-95"
                              >
                                <b>{col.name}</b> <span className="text-muted-foreground text-[10px]">{col.type}</span>
                                {col.isPrimary && <span className="text-amber-500 font-bold" title="Primary Key">[PK]</span>}
                                {col.isForeign && <span className="text-blue-500 font-bold" title="Foreign Key">[FK]</span>}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Sample Rows Table */}
                        {tbl.sampleData && tbl.sampleData.length > 0 && (
                          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-inner">
                            <table className="w-full text-xs font-mono text-left border-collapse">
                              <thead>
                                <tr className="bg-muted/50 border-b border-border text-muted-foreground text-[11px]">
                                  {tbl.columns.map((c, i) => (
                                    <th key={i} className="px-3 py-1.5 font-bold uppercase">{c.name}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/40">
                                {tbl.sampleData.map((row, rIdx) => (
                                  <tr key={rIdx} className="hover:bg-muted/20 transition-colors">
                                    {tbl.columns.map((c, cIdx) => (
                                      <td key={cIdx} className="px-3 py-1.5 text-foreground">
                                        {row[c.name] === null || row[c.name] === undefined ? (
                                          <span className="text-muted-foreground italic">NULL</span>
                                        ) : (
                                          String(row[c.name])
                                        )}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SQL Query Editor */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                    <Terminal size={14} className="text-primary" /> SQL Query Input
                    <span className="text-[10px] text-muted-foreground font-normal">(Press Ctrl+Enter to Run)</span>
                  </label>
                  <SaveStatusBadge qId={currentQ.id} />
                </div>
                <textarea
                  rows={6}
                  value={sqlDraft}
                  onChange={e => handleSqlDraftChange(currentQ, e.target.value)}
                  onPaste={handleBlockPaste}
                  onKeyDown={e => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleRunSqlSandbox(currentQ.id);
                    }
                  }}
                  placeholder="SELECT department, AVG(salary) AS avg_sal FROM employees GROUP BY department... (Pasting disabled)"
                  className="w-full p-3 font-mono text-sm rounded-xl bg-background border border-input focus:outline-none focus:ring-2 focus:ring-primary/40 leading-relaxed"
                  spellCheck={false}
                />
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => handleRunSqlSandbox(currentQ.id)}
                  disabled={executingSql || !sqlDraft.trim()}
                  className="px-4 py-2 bg-secondary text-secondary-foreground rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors shadow-sm"
                >
                  <Play size={14} /> {executingSql ? 'Executing Sandbox...' : 'Run Query in Sandbox'}
                </button>
                <button
                  onClick={() => handleSubmitAnswer(currentQ)}
                  disabled={submittingQ === currentQ.id || !sqlDraft.trim()}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors shadow-sm"
                >
                  <Send size={14} /> {submittingQ === currentQ.id ? 'Saving...' : 'Save Query Answer'}
                </button>
              </div>

              {/* Query Output Result Sandbox */}
              {sqlExecResult && (
                <div className={`p-4 rounded-xl border text-xs space-y-3 ${sqlExecResult.isCorrect ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-destructive/10 border-destructive/30'}`}>
                  <p className="font-bold flex items-center gap-1.5 text-sm">
                    {sqlExecResult.isCorrect
                      ? <span className="text-emerald-600 flex items-center gap-1.5"><CheckCircle2 size={16} /> Query Passed! Output Matches Reference</span>
                      : <span className="text-destructive flex items-center gap-1.5"><AlertTriangle size={16} /> Output Mismatch or Syntax Error</span>
                    }
                  </p>
                  {sqlExecResult.error ? (
                    <p className="font-mono text-destructive bg-background p-3 rounded-lg border border-destructive/20">{sqlExecResult.error}</p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-muted-foreground font-semibold">Execution Output ({sqlExecResult.rowCount} rows returned):</p>
                      {Array.isArray(sqlExecResult.actualOutput) && sqlExecResult.actualOutput.length > 0 ? (
                        <div className="overflow-x-auto rounded-lg border border-border bg-background shadow-inner">
                          <table className="w-full text-xs font-mono text-left border-collapse">
                            <thead>
                              <tr className="bg-muted/50 border-b border-border text-muted-foreground">
                                {Object.keys(sqlExecResult.actualOutput[0]).map((k, i) => (
                                  <th key={i} className="px-3 py-1.5 font-bold uppercase">{k}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/40">
                              {sqlExecResult.actualOutput.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-muted/20">
                                  {Object.values(row).map((val, vIdx) => (
                                    <td key={vIdx} className="px-3 py-1.5 text-foreground">{String(val)}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-muted-foreground italic">Query returned 0 rows.</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

          ) : (
            /* Short-Answer (Core CS + Project Ladder) */
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Short-Answer (1–4 words)
                  </label>
                  <SaveStatusBadge qId={currentQ.id} />
                </div>
                <div className="relative max-w-lg">
                  <input
                    type="text"
                    value={answersMap[currentQ.id] || ''}
                    onChange={e => handleInputChange(currentQ, e.target.value)}
                    onPaste={handleBlockPaste}
                    placeholder="e.g. O(log n) or Hash Map (Pasting disabled)"
                    className="w-full px-4 py-2.5 text-sm rounded-xl bg-background border border-input focus:outline-none focus:ring-2 focus:ring-primary/40 pr-20"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono">
                    {((answersMap[currentQ.id] || '').trim().split(/\s+/).filter(Boolean)).length}/4 words
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5">
                  Click "Save Answer" to record your response. Flexible matching: "hash map" = "hashmap" = "hash-map". Case-insensitive.
                </p>
              </div>

              <button
                onClick={() => handleSubmitAnswer(currentQ)}
                disabled={submittingQ === currentQ.id || !(answersMap[currentQ.id] || '').trim()}
                className="px-5 py-2.5 bg-primary text-primary-foreground rounded-xl text-xs font-semibold flex items-center gap-2 disabled:opacity-50 transition-colors"
              >
                <Send size={14} /> {submittingQ === currentQ.id ? 'Saving...' : 'Save Answer'}
              </button>
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between pt-4 border-t border-border">
            <button
              onClick={() => {
                flushQuestionAutosave(visibleQuestions[currentIdx]);
                setCurrentIdx(Math.max(0, currentIdx - 1));
              }}
              disabled={currentIdx === 0}
              className="px-4 py-2 rounded-xl border text-xs font-medium flex items-center gap-1 disabled:opacity-40"
            >
              <ChevronLeft size={14} /> Previous
            </button>

            <span className="text-xs text-muted-foreground">
              {currentIdx + 1} / {visibleQuestions.length}
            </span>

            <button
              onClick={() => {
                flushQuestionAutosave(visibleQuestions[currentIdx]);
                setCurrentIdx(Math.min(visibleQuestions.length - 1, currentIdx + 1));
              }}
              disabled={currentIdx >= visibleQuestions.length - 1}
              className="px-4 py-2 rounded-xl bg-muted text-foreground hover:bg-muted/80 text-xs font-medium flex items-center gap-1 disabled:opacity-40"
            >
              Next Question <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Floating Camera Proctoring Picture-in-Picture Feed */}
      {!loading && !isFinished && !hardwareBypassed && (
        <div className="fixed bottom-5 right-5 z-40 bg-zinc-950/90 border-2 border-primary/40 rounded-2xl p-2 shadow-2xl backdrop-blur-md w-44 md:w-52">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-black flex items-center justify-center">
            {pythonProctorStatus === 'active' && !proctorFrameError ? (
              <img
                src={`http://localhost:8765/frame?t=${proctorFrameTs}`}
                alt="AI Proctor Live Stream"
                className="w-full h-full object-cover rounded-xl"
                onError={() => setProctorFrameError(true)}
              />
            ) : (
              <video
                ref={cameraVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover scale-x-[-1] rounded-xl"
              />
            )}
            <div className="absolute top-1.5 left-1.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-sm border border-emerald-500/40">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">REC</span>
            </div>
            {pythonProctorStatus === 'active' && (
              <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-primary/80 text-[9px] font-mono font-bold text-white">
                AI PROCTOR
              </div>
            )}
          </div>
          <div className="mt-1.5 flex flex-col items-center gap-1.5">
            <p className="text-[10px] font-medium text-zinc-400 flex items-center justify-center gap-1">
              <ShieldCheck size={11} className="text-primary" /> Camera Proctor Active
            </p>
            <button
              type="button"
              onClick={() => setHardwareBypassed(true)}
              className="w-full py-1 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[10px] font-semibold transition-all cursor-pointer"
            >
              Bypass Cam &amp; Audio
            </button>
          </div>
        </div>
      )}

      {/* Subtle indicator when camera & audio are bypassed */}
      {!loading && !isFinished && hardwareBypassed && (
        <div className="fixed bottom-5 right-5 z-40 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[11px] font-semibold flex items-center gap-1.5 shadow-lg backdrop-blur-md">
          <ShieldAlert size={13} />
          <span>Cam &amp; Audio Bypassed</span>
        </div>
      )}

      {/* Hardware Lost Reconnect Modal */}
      {isHardwareLost && !isFinished && !hardwareBypassed && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-card border border-destructive/40 max-w-md w-full p-6 rounded-2xl shadow-2xl text-center space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 bg-destructive/10 text-destructive rounded-2xl flex items-center justify-center mx-auto">
              <AlertTriangle size={28} />
            </div>
            <h2 className="text-xl font-bold text-destructive">Camera / Mic Disconnected</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Your camera or microphone stream was interrupted. You must keep active camera monitoring to continue your assessment.
            </p>
            <button
              onClick={requestPermissions}
              className="w-full py-3 bg-primary text-primary-foreground font-bold text-sm rounded-xl hover:bg-primary/90 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              Reconnect Hardware Devices
            </button>
            <button
              type="button"
              onClick={() => setHardwareBypassed(true)}
              className="w-full py-2.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-bold text-sm rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldAlert size={16} /> Bypass Camera &amp; Audio
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResumeAptitudeTestInterface;
