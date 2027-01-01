'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  LogOut,
  KeyRound,
  Play,
  BookOpen,
  Radio,
  Camera,
  Headphones,
  MessageCircle,
  PhoneCall,
  Send,
  Lock,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Copy,
  Upload,
  X,
  ExternalLink,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabaseClient';
import { normalizeDigits } from '@/lib/normalizeDigits';
import { shuffleArray } from '@/lib/examShuffle';



interface StudentProfile {
  id: string;
  name: string;
  phone: string;
  grade: string;
  group_id: string | null;
  active: boolean;
}

interface TeacherSettings {
  teacher_name: string;
  subject: string;
  show_free_videos: boolean;
  show_paid_videos: boolean;
  show_live: boolean;
  show_books: boolean;
  allow_exams: boolean;
  allow_direct_chat: boolean;
  allow_direct_calls: boolean;
  payment_phone?: string;
  payment_instructions?: string;
}

interface ContentItem {
  id: string;
  kind: 'video' | 'live' | 'book' | 'captured' | 'audio';
  title: string;
  description: string | null;
  meta: string | null;
  file_url: string | null;
  is_paid: boolean;
  price: number;
  target_scope: 'grade' | 'group' | 'student';
  target_id: string;
  is_live_now: boolean;
}

interface PaymentReq {
  id: string;
  content_id: string;
  status: 'pending' | 'approved' | 'rejected';
  amount: number;
}

interface DirectMessage {
  id: string;
  sender: 'teacher' | 'student';
  body: string;
  created_at: string;
}

interface ExamQuestion {
  id: string;
  question_text: string;
  options: { text: string; isCorrect: boolean }[];
}

interface ActiveExam {
  sessionId: string;
  examTitle: string;
  durationMin: number;
  questions: ExamQuestion[];
  secondsLeft: number;
}

const DEFAULT_SETTINGS: TeacherSettings = {
  teacher_name: 'المعلم',
  subject: '',
  show_free_videos: true,
  show_paid_videos: true,
  show_live: true,
  show_books: true,
  allow_exams: true,
  allow_direct_chat: true,
  allow_direct_calls: true,
  payment_phone: '',
  payment_instructions:
    'حوّل قيمة الكورس على الرقم الموضح (فودافون كاش أو إنستاباي) ثم أدخل بيانات التحويل وارفع صورة الإيصال.',
};

const KIND_LABELS: Record<ContentItem['kind'], string> = {
  video: 'فيديو شرح',
  audio: 'صوت MP3',
  book: 'كتاب PDF',
  live: 'بث مباشر',
  captured: 'تصوير / سبورة',
};

export default function StudentPage() {
  const router = useRouter();
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [groupName, setGroupName] = useState('');
  const [settings, setSettings] = useState<TeacherSettings>(DEFAULT_SETTINGS);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
  const [payments, setPayments] = useState<PaymentReq[]>([]);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [tab, setTab] = useState<'lessons' | 'exam' | 'messages'>('lessons');
  const [kindFilter, setKindFilter] = useState<'all' | ContentItem['kind']>('all');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payment modal
  const [payItem, setPayItem] = useState<ContentItem | null>(null);
  const [payMethod, setPayMethod] = useState('فودافون كاش');
  const [payPhone, setPayPhone] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payReceiptFile, setPayReceiptFile] = useState<File | null>(null);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payModalErr, setPayModalErr] = useState('');

  // Live two-screen state (big teacher + small self preview + presence)
  const [liveItem, setLiveItem] = useState<ContentItem | null>(null);
  const [showSelfPreview, setShowSelfPreview] = useState(true);
  const [selfCamNote, setSelfCamNote] = useState('');
  const studentSelfVideoRef = useRef<HTMLVideoElement | null>(null);
  const studentSelfStreamRef = useRef<MediaStream | null>(null);

  // Exam state
  const [examCode, setExamCode] = useState('');
  const [examLoading, setExamLoading] = useState(false);
  const [activeExam, setActiveExam] = useState<ActiveExam | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [warnings, setWarnings] = useState(0);
  const [examResult, setExamResult] = useState<{ score: number; total: number; title: string } | null>(null);
  const [submittingExam, setSubmittingExam] = useState(false);

  const activeExamRef = useRef<ActiveExam | null>(null);
  activeExamRef.current = activeExam;
  const answersRef = useRef<Record<string, number>>({});
  answersRef.current = answers;

  const flash = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const loadData = useCallback(async (st: StudentProfile) => {
    if (!isSupabaseConfigured) return;

    const [settingsRes, contentRes, unlockRes, payRes, msgRes] = await Promise.all([
      supabase.from('teacher_settings').select('teacher_name, subject, show_free_videos, show_paid_videos, show_live, show_books, allow_exams, allow_direct_chat, allow_direct_calls, payment_phone, payment_instructions').eq('id', 1).single(),
      supabase.from('contents').select('*').order('created_at', { ascending: false }),
      supabase.from('student_content_unlocks').select('content_id').eq('student_id', st.id),
      supabase
        .from('payment_requests')
        .select('id, content_id, status, amount')
        .eq('student_id', st.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('direct_messages')
        .select('id, sender, body, created_at')
        .eq('student_id', st.id)
        .order('created_at', { ascending: true }),
    ]);

    if (settingsRes.data) setSettings({ ...DEFAULT_SETTINGS, ...settingsRes.data });

    if (st.group_id) {
      const grp = await supabase.from('groups').select('name').eq('id', st.group_id).single();
      if (grp.data) setGroupName(grp.data.name);
    }

    if (contentRes.data) {
      const mine = (contentRes.data as ContentItem[]).filter((c) => {
        if (c.target_scope === 'grade') return c.target_id === st.grade;
        if (c.target_scope === 'group') return st.group_id !== null && c.target_id === st.group_id;
        if (c.target_scope === 'student') return c.target_id === st.id;
        return false;
      });
      setContents(mine);
    }

    if (unlockRes.data) {
      setUnlockedIds(new Set(unlockRes.data.map((u: { content_id: string }) => u.content_id)));
    }
    if (payRes.data) setPayments(payRes.data as PaymentReq[]);
    if (msgRes.data) setMessages(msgRes.data as DirectMessage[]);
  }, []);

  useEffect(() => {
    const role = sessionStorage.getItem('tp_role');
    const raw = sessionStorage.getItem('tp_student');
    if (role !== 'student' || !raw) {
      router.replace('/login?tab=student');
      return;
    }
    try {
      const st = JSON.parse(raw) as StudentProfile;
      setStudent(st);
      loadData(st);
    } catch {
      router.replace('/');
    }
  }, [router, loadData]);

  // Realtime updates for settings, content, unlocks, messages
  useEffect(() => {
    if (!isSupabaseConfigured || !student) return;
    const channel = supabase
      .channel(`student-live-${student.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teacher_settings' }, () => loadData(student))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contents' }, () => loadData(student))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_content_unlocks', filter: `student_id=eq.${student.id}` },
        () => loadData(student)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payment_requests', filter: `student_id=eq.${student.id}` },
        () => loadData(student)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `student_id=eq.${student.id}` },
        () => loadData(student)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [student, loadData]);

  // Countdown timer during active exam
  useEffect(() => {
    if (!activeExam) return;
    const interval = setInterval(() => {
      setActiveExam((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) {
          clearInterval(interval);
          void handleSubmitExam();
          return { ...prev, secondsLeft: 0 };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeExam?.sessionId]);

  // Live tab-switch warning detection during exam
  useEffect(() => {
    if (!activeExam || !isSupabaseConfigured) return;
    const bumpWarning = async () => {
      if (!activeExamRef.current) return;
      setWarnings((prev) => {
        const next = prev + 1;
        void supabase
          .from('exam_sessions')
          .update({ tab_warnings: next })
          .eq('id', activeExamRef.current!.sessionId);
        return next;
      });
    };
    const onVisibility = () => {
      if (document.hidden) void bumpWarning();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeExam?.sessionId]);

  async function handleStartExam(e: React.FormEvent) {
    e.preventDefault();
    if (!student || !isSupabaseConfigured) return;
    const cleaned = normalizeDigits(examCode).replace(/\s+/g, '').toUpperCase();
    if (!cleaned) {
      flash('err', 'أدخل كود الامتحان أولاً.');
      return;
    }

    setExamLoading(true);
    setExamResult(null);
    try {
      const { data: codeRow, error: codeErr } = await supabase
        .from('exam_codes')
        .select('id, code, student_id, group_id, exam_id, used')
        .ilike('code', cleaned)
        .eq('student_id', student.id)
        .single();

      if (codeErr || !codeRow) {
        flash('err', 'كود الامتحان غير صحيح أو غير مخصص لحسابك.');
        return;
      }
      if (codeRow.used) {
        flash('err', 'هذا الكود تم استخدامه مسبقاً وأُغلق بعد تسليم الامتحان. اطلب كوداً جديداً من المعلم.');
        return;
      }

      const [examRes, qRes] = await Promise.all([
        supabase.from('exams').select('*').eq('id', codeRow.exam_id).single(),
        supabase.from('exam_questions').select('*').eq('exam_id', codeRow.exam_id).order('sort_order'),
      ]);

      if (examRes.error || !examRes.data || !qRes.data || qRes.data.length === 0) {
        flash('err', 'هذا الامتحان لا يحتوي على أسئلة بعد. تواصل مع المعلم.');
        return;
      }

      const exam = examRes.data;
      let rawQs = qRes.data as {
        id: string;
        question_text: string;
        options: string[];
        correct_index: number;
      }[];
      if (exam.shuffle_questions) rawQs = shuffleArray(rawQs);

      const formatted: ExamQuestion[] = rawQs.map((q) => {
        const opts = (q.options || []).map((text, idx) => ({
          text,
          isCorrect: idx === q.correct_index,
        }));
        return {
          id: q.id,
          question_text: q.question_text,
          options: exam.shuffle_options ? shuffleArray(opts) : opts,
        };
      });

      // Check existing session or create new
      let sessionId = '';
      let initialSecondsLeft = (exam.duration_min || 15) * 60;
      const existing = await supabase
        .from('exam_sessions')
        .select('id, status, tab_warnings, started_at')
        .eq('code_id', codeRow.id)
        .maybeSingle();

      if (existing.data) {
        if (existing.data.status === 'submitted') {
          flash('err', 'تم تسليم هذا الامتحان بالفعل بهذا الكود.');
          return;
        }
        sessionId = existing.data.id;
        setWarnings(existing.data.tab_warnings || 0);
        if (existing.data.started_at) {
          const elapsedSec = Math.floor((Date.now() - new Date(existing.data.started_at).getTime()) / 1000);
          initialSecondsLeft = Math.max(0, initialSecondsLeft - Math.max(0, elapsedSec));
        }
      } else {
        const created = await supabase
          .from('exam_sessions')
          .insert({
            exam_id: exam.id,
            group_id: codeRow.group_id,
            student_id: student.id,
            code_id: codeRow.id,
            status: 'in_progress',
            question_order: formatted.map((q) => q.id),
            answered_count: 0,
            total_questions: formatted.length,
            tab_warnings: 0,
          })
          .select('id')
          .single();

        if (created.error || !created.data) {
          flash('err', 'تعذر بدء جلسة الامتحان. حاول مرة أخرى.');
          return;
        }
        sessionId = created.data.id;
        setWarnings(0);
      }

      let restoredAnswers: Record<string, number> = {};
      try {
        const saved = localStorage.getItem(`ha_exam_answers_${sessionId}`);
        if (saved) restoredAnswers = JSON.parse(saved);
      } catch {
        restoredAnswers = {};
      }
      setAnswers(restoredAnswers);
      setActiveExam({
        sessionId,
        examTitle: exam.title,
        durationMin: exam.duration_min || 15,
        questions: formatted,
        secondsLeft: initialSecondsLeft,
      });
    } finally {
      setExamLoading(false);
    }
  }

  async function selectAnswer(qId: string, optIdx: number) {
    const next = { ...answersRef.current, [qId]: optIdx };
    setAnswers(next);
    if (activeExam) {
      try {
        localStorage.setItem(`ha_exam_answers_${activeExam.sessionId}`, JSON.stringify(next));
      } catch {}
    }
    if (activeExam && isSupabaseConfigured) {
      await supabase
        .from('exam_sessions')
        .update({ answered_count: Object.keys(next).length })
        .eq('id', activeExam.sessionId);
    }
  }

  async function handleSubmitExam() {
    const exam = activeExamRef.current;
    if (!exam || submittingExam) return;
    setSubmittingExam(true);
    try {
      let score = 0;
      const latestAnswers = answersRef.current;
      for (const q of exam.questions) {
        const chosenIdx = latestAnswers[q.id];
        if (chosenIdx !== undefined && q.options[chosenIdx]?.isCorrect) score += 1;
      }
      const total = exam.questions.length;

      if (isSupabaseConfigured) {
        const { error: rpcErr } = await supabase.rpc('submit_exam_with_code', {
          p_session_id: exam.sessionId,
          p_score: score,
          p_total: total,
        });
        if (rpcErr) {
          flash('err', `تعذر تسليم الامتحان: ${rpcErr.message}`);
          return;
        }
      }

      try {
        localStorage.removeItem(`ha_exam_answers_${exam.sessionId}`);
      } catch {}
      setExamResult({ score, total, title: exam.examTitle });
      setActiveExam(null);
      setExamCode('');
      flash('ok', 'تم تسليم الامتحان وإغلاق الكود نهائياً!');
    } finally {
      setSubmittingExam(false);
    }
  }

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!student || !payItem || !isSupabaseConfigured) return;
    setPayModalErr('');
    const senderPhone = normalizeDigits(payPhone).replace(/\s+/g, '');
    const refCode = normalizeDigits(payRef);
    if (!senderPhone && !refCode) {
      setPayModalErr('أدخل رقم الهاتف المحوّل منه أو رقم العملية أولاً.');
      return;
    }

    setPaySubmitting(true);
    try {
      let receiptUrl: string | null = null;
      let receiptNote = '';
      if (payReceiptFile) {
        try {
          const ext = (payReceiptFile.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
          const path = `receipts/${student.id}_${Date.now()}.${ext}`;
          const uploadPromise = supabase.storage
            .from('platform-media')
            .upload(path, payReceiptFile, { upsert: true });
          const timeoutPromise = new Promise<{ error: { message: string } }>((resolve) =>
            setTimeout(() => resolve({ error: { message: 'timeout' } }), 12000)
          );
          const upRes = await Promise.race([uploadPromise, timeoutPromise]);
          if (upRes.error) {
            receiptNote = ' (تم إرسال الطلب بدون صورة الإيصال بسبب بطء الشبكة)';
          } else {
            const { data: pub } = supabase.storage.from('platform-media').getPublicUrl(path);
            receiptUrl = pub.publicUrl;
          }
        } catch {
          receiptNote = ' (تعذر رفع الإيصال لكن تم إرسال بيانات التحويل)';
        }
      }

      const { error: insErr } = await supabase.from('payment_requests').insert({
        student_id: student.id,
        content_id: payItem.id,
        amount: Number(payItem.price) || 0,
        method: payMethod,
        sender_phone: senderPhone,
        reference_code: refCode,
        receipt_url: receiptUrl,
        status: 'pending',
      });

      if (insErr) {
        setPayModalErr(`تعذر إرسال طلب الدفع: ${insErr.message}`);
        return;
      }

      await supabase.from('direct_messages').insert({
        student_id: student.id,
        sender: 'student',
        body: `طلب تفعيل كورس مدفوع: "${payItem.title}" بمبلغ ${payItem.price} ج.م عبر ${payMethod} (من: ${senderPhone || '—'} / عملية: ${refCode || '—'}).${receiptNote}`,
      });

      flash('ok', `تم إرسال طلب الدفع للمعلم بنجاح!${receiptNote}`);
      setPayItem(null);
      setPayPhone('');
      setPayRef('');
      setPayReceiptFile(null);
      setPayModalErr('');
      await loadData(student);
    } catch (err) {
      setPayModalErr(`حدث خطأ أثناء الإرسال: ${err instanceof Error ? err.message : 'حاول مرة أخرى'}`);
    } finally {
      setPaySubmitting(false);
    }
  }

  function getStudentStreamId(stuId: string) {
    return `HAst${stuId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}`;
  }

  function buildStudentLiveUrl(baseUrl: string, stu: StudentProfile) {
    if (!baseUrl.includes('vdo.ninja')) return baseUrl;
    const streamId = getStudentStreamId(stu.id);
    const sep = baseUrl.includes('?') ? '&' : '?';
    const label = encodeURIComponent(stu.name);
    if (baseUrl.includes('push=')) return baseUrl;
    return `${baseUrl}${sep}push=${streamId}&label=${label}`;
  }

  async function openStudentLive(item: ContentItem) {
    setLiveItem(item);
    setShowSelfPreview(true);
    setSelfCamNote('');
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        studentSelfStreamRef.current = stream;
        if (studentSelfVideoRef.current) studentSelfVideoRef.current.srcObject = stream;
      }
    } catch {
      setSelfCamNote('لم يتم تفعيل المعاينة الصغيرة (قد يكون الهاتف يشغّل الكاميرا داخل البث فقط).');
    }
  }

  function closeStudentLive() {
    if (studentSelfStreamRef.current) {
      studentSelfStreamRef.current.getTracks().forEach((tr) => tr.stop());
      studentSelfStreamRef.current = null;
    }
    if (studentSelfVideoRef.current) studentSelfVideoRef.current.srcObject = null;
    setLiveItem(null);
  }

  useEffect(() => {
    if (!liveItem || !student || !isSupabaseConfigured) return;
    if (showSelfPreview && studentSelfVideoRef.current && studentSelfStreamRef.current) {
      studentSelfVideoRef.current.srcObject = studentSelfStreamRef.current;
    }
    const chName = `live-presence-${student.group_id || 'general'}`;
    const pChannel = supabase.channel(chName, {
      config: { presence: { key: student.id } },
    });
    pChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await pChannel.track({
          student_id: student.id,
          name: student.name,
          stream_id: getStudentStreamId(student.id),
          joined_at: new Date().toISOString(),
        });
      }
    });
    return () => {
      pChannel.untrack();
      supabase.removeChannel(pChannel);
    };
  }, [liveItem, student, showSelfPreview]);

  useEffect(() => {
    return () => {
      if (studentSelfStreamRef.current) {
        studentSelfStreamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!student || !msgText.trim() || !isSupabaseConfigured) return;
    const body = msgText.trim();
    setMsgText('');
    const { error } = await supabase.from('direct_messages').insert({
      student_id: student.id,
      sender: 'student',
      body,
    });
    if (error) flash('err', 'تعذر إرسال الرسالة.');
    else await loadData(student);
  }

  async function handleLogout() {
    try {
      await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {}
    sessionStorage.removeItem('tp_role');
    sessionStorage.removeItem('tp_student');
    router.replace('/');
  }

  const visibleContents = contents.filter((c) => {
    if (c.kind === 'video' || c.kind === 'captured' || c.kind === 'audio') {
      if (!c.is_paid && !settings.show_free_videos) return false;
      if (c.is_paid && !settings.show_paid_videos) return false;
    }
    if (c.kind === 'live' && !settings.show_live) return false;
    if (c.kind === 'book' && !settings.show_books) return false;
    if (kindFilter !== 'all' && c.kind !== kindFilter) return false;
    return true;
  });

  function getIcon(kind: ContentItem['kind']) {
    if (kind === 'video') return <Play className="w-4 h-4 text-indigo-300" />;
    if (kind === 'audio') return <Headphones className="w-4 h-4 text-amber-300" />;
    if (kind === 'book') return <BookOpen className="w-4 h-4 text-emerald-300" />;
    if (kind === 'live') return <Radio className="w-4 h-4 text-rose-300" />;
    return <Camera className="w-4 h-4 text-sky-300" />;
  }

  function formatTime(sec: number) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  if (!student) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 text-slate-300 text-sm">
        جاري تحميل شاشة الطالب...
      </main>
    );
  }

  return (
    <main className="min-h-screen pb-20">
      {/* Header */}
      <header className="sticky top-0 z-30 glass-card border-x-0 border-t-0 rounded-none px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-extrabold text-white">أهلاً يا {student.name}</h1>
            <p className="text-xs text-emerald-300">
              {student.grade} {groupName ? `• ${groupName}` : ''}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700/60 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            <LogOut className="w-3.5 h-3.5" />
            خروج
          </button>
        </div>
      </header>

      <div className="max-w-3xl mx-auto p-4 space-y-4">
        {notice && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-bold border ${
              notice.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Active Exam Mode */}
        {activeExam ? (
          <section className="glass-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/50 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-white">{activeExam.examTitle}</h2>
                <p className="text-xs text-slate-300">
                  أجبت على {Object.keys(answers).length} من {activeExam.questions.length} سؤال
                </p>
              </div>
              <div className="flex items-center gap-2">
                {warnings > 0 && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-200 text-xs font-bold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    خروج: {warnings}
                  </span>
                )}
                <span className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 text-xs font-extrabold">
                  <Clock className="w-3.5 h-3.5" />
                  {formatTime(activeExam.secondsLeft)}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {activeExam.questions.map((q, idx) => (
                <div key={q.id} className="rounded-2xl bg-slate-900/60 border border-slate-700/50 p-4 space-y-3">
                  <p className="text-sm font-bold text-white leading-relaxed">
                    {idx + 1}. {q.question_text}
                  </p>
                  <div className="grid gap-2">
                    {q.options.map((opt, optIdx) => {
                      const selected = answers[q.id] === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => selectAnswer(q.id, optIdx)}
                          className={`text-right px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${
                            selected
                              ? 'bg-indigo-600/80 border-indigo-400 text-white'
                              : 'bg-slate-800/70 border-slate-700/60 text-slate-200 hover:border-indigo-400/60'
                          }`}
                        >
                          {opt.text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleSubmitExam}
              disabled={submittingExam}
              className="w-full py-3 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-500 text-white font-extrabold text-sm shadow-lg"
            >
              {submittingExam ? 'جاري التسليم...' : 'تسليم الامتحان وإغلاق الكود نهائياً'}
            </button>
          </section>
        ) : (
          <>
            {/* Navigation tabs */}
            <nav className="grid grid-cols-3 gap-2">
              <button
                onClick={() => setTab('lessons')}
                className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                  tab === 'lessons'
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'glass-card text-slate-300'
                }`}
              >
                دروسي والكتب
              </button>
              {settings.allow_exams && (
                <button
                  onClick={() => setTab('exam')}
                  className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                    tab === 'exam'
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'glass-card text-slate-300'
                  }`}
                >
                  دخول الامتحان
                </button>
              )}
              {settings.allow_direct_chat && (
                <button
                  onClick={() => setTab('messages')}
                  className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                    tab === 'messages'
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'glass-card text-slate-300'
                  }`}
                >
                  الرسائل ({messages.length})
                </button>
              )}
            </nav>

            {/* Lessons Tab */}
            {tab === 'lessons' && (
              <section className="space-y-3">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {(['all', 'video', 'audio', 'book', 'live', 'captured'] as const).map((k) => (
                    <button
                      key={k}
                      onClick={() => setKindFilter(k)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap border ${
                        kindFilter === k
                          ? 'bg-indigo-500/30 border-indigo-400 text-white'
                          : 'bg-slate-900/50 border-slate-700/50 text-slate-300'
                      }`}
                    >
                      {k === 'all' ? 'الكل' : KIND_LABELS[k]}
                    </button>
                  ))}
                </div>

                {visibleContents.length === 0 ? (
                  <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-300">
                    لا توجد دروس أو ملفات مضافة لصفك أو مجموعتك حالياً.
                  </div>
                ) : (
                  visibleContents.map((item) => {
                    const isUnlocked = !item.is_paid || unlockedIds.has(item.id);
                    const latestPay = payments.find((p) => p.content_id === item.id);
                    const isPending = latestPay?.status === 'pending';
                    const isAudioUrl =
                      item.kind === 'audio' || (item.file_url && /\.(mp3|m4a|wav|ogg)(\?|$)/i.test(item.file_url));
                    const isVideoFile =
                      item.kind === 'video' && item.file_url && /\.(mp4|webm|mov)(\?|$)/i.test(item.file_url);

                    return (
                      <div key={item.id} className="glass-card rounded-2xl p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                              {getIcon(item.kind)}
                              <span>{KIND_LABELS[item.kind]}</span>
                              {item.is_live_now && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-500/30 text-rose-200 text-[10px]">
                                  مباشر الآن
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-extrabold text-white">{item.title}</h3>
                            {item.description && (
                              <p className="text-xs text-slate-300 leading-relaxed">{item.description}</p>
                            )}
                            {item.meta && <p className="text-[11px] text-slate-400">{item.meta}</p>}
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap ${
                              !item.is_paid
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : isUnlocked
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : 'bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            {!item.is_paid ? 'مجاني' : isUnlocked ? 'مفتوح ✓' : `${item.price} ج.م`}
                          </span>
                        </div>

                        {isUnlocked ? (
                          <div className="space-y-2">
                            {isVideoFile && item.file_url && (
                              <video
                                controls
                                preload="metadata"
                                src={item.file_url}
                                className="w-full rounded-xl bg-black max-h-64"
                              />
                            )}
                            {isAudioUrl && item.file_url && (
                              <audio controls src={item.file_url} className="w-full" />
                            )}
                            {item.kind === 'live' && item.file_url && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  onClick={() => openStudentLive(item)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-l from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-extrabold"
                                >
                                  <Radio className="w-4 h-4" /> دخول البث المباشر (شاشة المعلم + كاميرتي)
                                </button>
                                <a
                                  href={student ? buildStudentLiveUrl(item.file_url, student) : item.file_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-slate-100 text-xs font-bold"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" /> شاشة كاملة
                                </a>
                              </div>
                            )}
                            {item.file_url && item.kind !== 'live' && !isVideoFile && !isAudioUrl && (
                              <a
                                href={item.file_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-bold"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                {item.kind === 'book' ? 'فتح / تحميل الكتاب PDF' : 'فتح المحتوى'}
                              </a>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-700/50">
                            <span className="flex items-center gap-1.5 text-xs text-amber-200 font-bold">
                              <Lock className="w-3.5 h-3.5" />
                              {isPending
                                ? 'طلب الدفع قيد المراجعة من المعلم'
                                : 'كورس مدفوع — افتحه بالتحويل الإلكتروني'}
                            </span>
                            {!isPending && (
                              <button
                                onClick={() => setPayItem(item)}
                                className="px-3.5 py-2 rounded-xl bg-gradient-to-l from-amber-500 to-orange-500 text-slate-950 font-extrabold text-xs"
                              >
                                اشترك ({item.price} ج.م)
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {settings.allow_direct_calls && settings.payment_phone && (
                  <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2 text-xs text-slate-200">
                    <span className="flex items-center gap-2 font-bold">
                      <PhoneCall className="w-4 h-4 text-emerald-300" />
                      التواصل المباشر مع الأستاذ
                    </span>
                    <a
                      href={`tel:${normalizeDigits(settings.payment_phone)}`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/80 text-white font-bold"
                    >
                      اتصال
                    </a>
                  </div>
                )}
              </section>
            )}

            {/* Exam Tab */}
            {tab === 'exam' && settings.allow_exams && (
              <section className="glass-card rounded-3xl p-5 space-y-4">
                <div className="flex items-center gap-2 text-indigo-200">
                  <KeyRound className="w-5 h-5" />
                  <h2 className="text-base font-extrabold text-white">دخول الامتحان بكود الجلسة الفردي</h2>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  أدخل كود الامتحان الذي وصلك من المعلم في تبويب «الرسائل». الكود صالح لامتحان{' '}
                  <strong>واحد فقط</strong> ويُغلق نهائياً بعد التسليم. يمكنك الكتابة بأرقام عربية أو إنجليزية.
                </p>

                <form onSubmit={handleStartExam} className="space-y-3">
                  <input
                    type="text"
                    value={examCode}
                    onChange={(e) => setExamCode(e.target.value)}
                    placeholder="EX-XXXX"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700/60 px-4 py-3 text-sm font-extrabold text-white text-center tracking-widest focus:outline-none focus:border-indigo-400"
                    required
                  />
                  <button
                    type="submit"
                    disabled={examLoading}
                    className="w-full py-3 rounded-xl bg-gradient-to-l from-indigo-600 to-blue-500 text-white font-bold text-sm"
                  >
                    {examLoading ? 'جاري التحقق...' : 'التحقق وبدء الامتحان'}
                  </button>
                </form>

                {examResult && (
                  <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 p-4 text-center space-y-1">
                    <CheckCircle2 className="w-8 h-8 text-emerald-300 mx-auto" />
                    <p className="text-sm font-extrabold text-white">تم تسليم: {examResult.title}</p>
                    <p className="text-lg font-extrabold text-emerald-200">
                      درجتك: {examResult.score} / {examResult.total}
                    </p>
                    <p className="text-[11px] text-slate-300">تم إغلاق هذا الكود نهائياً.</p>
                  </div>
                )}
              </section>
            )}

            {/* Messages Tab */}
            {tab === 'messages' && settings.allow_direct_chat && (
              <section className="glass-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-white font-extrabold text-sm">
                  <MessageCircle className="w-4 h-4 text-indigo-300" />
                  صندوق الرسائل وأكواد الامتحانات
                </div>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">لا توجد رسائل بعد.</p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed border ${
                          m.sender === 'teacher'
                            ? 'bg-indigo-500/15 border-indigo-400/30 text-indigo-100'
                            : 'bg-slate-800/70 border-slate-700/60 text-slate-200'
                        }`}
                      >
                        <p className="font-bold text-[10px] mb-1 opacity-75">
                          {m.sender === 'teacher' ? 'الأستاذ' : 'أنت'}
                        </p>
                        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="flex gap-2">
                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder="اكتب رسالتك للأستاذ..."
                    className="flex-1 rounded-xl bg-slate-900/70 border border-slate-700/60 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-indigo-400"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    إرسال
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </div>

      {/* Electronic Transfer Modal */}
      {payItem && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md glass-card rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">الاشتراك بالتحويل الإلكتروني</h3>
              <button onClick={() => { setPayItem(null); setPayModalErr(''); }} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 p-3.5 space-y-2 text-xs">
              <p className="font-extrabold text-white">
                {payItem.title} — <span className="text-amber-300">{payItem.price} ج.م</span>
              </p>
              <p className="text-slate-200 leading-relaxed">{settings.payment_instructions}</p>
              {settings.payment_phone ? (
                <div className="flex items-center justify-between gap-2 bg-slate-900/70 rounded-xl px-3 py-2">
                  <span className="font-extrabold text-emerald-300 tracking-wide">
                    {settings.payment_phone}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(settings.payment_phone || '');
                      flash('ok', 'تم نسخ رقم التحويل.');
                    }}
                    className="flex items-center gap-1 text-[11px] font-bold text-indigo-200"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    نسخ
                  </button>
                </div>
              ) : (
                <p className="text-rose-200 font-bold">
                  لم يُضف المعلم رقم التحويل بعد. تواصل مع الأستاذ من تبويب الرسائل.
                </p>
              )}
            </div>

            <form onSubmit={handleSubmitPayment} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">طريقة التحويل</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2.5 text-xs text-white"
                >
                  <option value="فودافون كاش">فودافون كاش</option>
                  <option value="إنستاباي">إنستاباي (InstaPay)</option>
                  <option value="أورنج كاش">أورنج كاش</option>
                  <option value="اتصالات كاش">اتصالات كاش</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  رقم الهاتف المحوّل منه (عربي أو إنجليزي)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={payPhone}
                  onChange={(e) => setPayPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2.5 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  رقم العملية / المرجع (اختياري)
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="أدخل رقم العملية إن وجد"
                  className="w-full rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2.5 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  صورة إيصال التحويل من الجهاز (اختياري)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 bg-slate-900/50 py-3 px-3 text-xs text-slate-200 cursor-pointer hover:border-indigo-400">
                  <Upload className="w-4 h-4 text-indigo-300" />
                  {payReceiptFile ? payReceiptFile.name : 'اختر صورة الإيصال'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setPayReceiptFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              {payModalErr && (
                <div className="rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 px-3 py-2 text-xs font-bold">
                  {payModalErr}
                </div>
              )}

              <button
                type="submit"
                disabled={paySubmitting}
                className="w-full py-3 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-500 text-white font-extrabold text-xs"
              >
                {paySubmitting ? 'جاري الإرسال...' : 'إرسال طلب التفعيل للمعلم'}
              </button>
            </form>
          </div>
        </div>
      )}
      {/* ==================== نافذة البث المباشر بشاشتين (المعلم + كاميرتي الصغيرة) ==================== */}
      {liveItem && student && liveItem.file_url && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex flex-col p-3 sm:p-4 gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-extrabold text-sm text-white flex items-center gap-1.5">
                <Radio className="w-4 h-4 text-rose-400" /> {liveItem.title}
              </h3>
              <p className="text-[11px] text-emerald-300">
                أنت ظاهر الآن للمعلم ضمن المتصلين باللايف باسم: {student.name}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowSelfPreview((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold text-slate-100"
              >
                {showSelfPreview ? 'إخفاء كاميرتي الصغيرة' : 'إظهار كاميرتي الصغيرة'}
              </button>
              <button
                onClick={closeStudentLive}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1"
              >
                <X className="w-4 h-4" /> خروج من البث
              </button>
            </div>
          </div>

          <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-slate-900 border border-slate-700/70">
            {/* الشاشة الكبيرة: المعلم والبث */}
            <iframe
              src={buildStudentLiveUrl(liveItem.file_url, student)}
              allow="camera; microphone; fullscreen; display-capture; autoplay"
              className="w-full h-full border-0"
              title="شاشة المعلم"
            />

            {/* الشاشة الصغيرة: معاينة كاميرا الطالب للتأكد من صورته */}
            {showSelfPreview && (
              <div className="absolute bottom-3 left-3 w-32 sm:w-44 rounded-xl overflow-hidden bg-slate-950 border-2 border-emerald-400/80 shadow-2xl">
                <div className="bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-emerald-200 flex items-center justify-between">
                  <span>صورتك الآن</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                </div>
                {selfCamNote ? (
                  <p className="p-2 text-[9px] text-amber-200 leading-relaxed">{selfCamNote}</p>
                ) : (
                  <video
                    ref={studentSelfVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full aspect-[4/3] object-cover scale-x-[-1]"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
