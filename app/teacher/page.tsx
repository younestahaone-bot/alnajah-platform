'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabaseClient';
import {
  Layers,
  LayoutGrid,
  KeyRound,
  Radar,
  SlidersHorizontal,
  LogOut,
  Send,
  RefreshCw,
  Plus,
  Trash2,
  UserPlus,
  Radio,
  AlertTriangle,
  Save,
  Video,
  BookOpen,
  Camera,
  Settings,
  X,
  Lock,
  Headphones,
  Upload,
  Wallet,
  CheckCircle2,
  XCircle,
  MessageCircle,
  Mic,
  MicOff,
  VideoOff,
  PhoneOff,
  ExternalLink,
} from 'lucide-react';

const GRADES = [
  'أولى إعدادي',
  'ثانية إعدادي',
  'ثالثة إعدادي',
  'أولى ثانوي',
  'ثانية ثانوي',
  'ثالثة ثانوي',
] as const;

function normalizeDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .trim();
}

type ContentKind = 'video' | 'live' | 'book' | 'captured' | 'audio';
type TargetScope = 'grade' | 'group' | 'student';
type TabId = 'monitor' | 'live' | 'messages' | 'groups' | 'content' | 'exams' | 'payments' | 'controls';

interface DirectMessage {
  id: string;
  student_id: string;
  sender: 'teacher' | 'student';
  body: string;
  created_at: string;
}

interface PaymentRequest {
  id: string;
  student_id: string;
  content_id: string;
  amount: number;
  method: string;
  sender_phone: string;
  reference_code: string;
  receipt_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

interface TeacherSettings {
  id: number;
  teacher_name: string;
  subject: string;
  platform_code: string;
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

interface Group {
  id: string;
  name: string;
  grade: string;
  days: string;
  time_from: string;
  time_to: string;
  session_number: number;
}

interface Student {
  id: string;
  name: string;
  phone: string;
  password?: string;
  group_id: string | null;
  grade: string;
  active: boolean;
}

interface ContentItem {
  id: string;
  kind: ContentKind;
  title: string;
  description: string | null;
  meta: string | null;
  file_url: string | null;
  is_paid: boolean;
  price: number;
  target_scope: TargetScope;
  target_id: string;
  is_live_now: boolean;
}

interface Exam {
  id: string;
  title: string;
  group_id: string;
  duration_min: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
}

interface ExamQuestion {
  id: string;
  exam_id: string;
  question_text: string;
  options: string[];
  correct_index: number;
  sort_order: number;
}

interface ExamCode {
  id: string;
  code: string;
  student_id: string;
  group_id: string;
  exam_id: string;
  session_number: number;
  sent_at: string | null;
  used: boolean;
}

interface LiveSession {
  id: string;
  exam_id: string;
  group_id: string;
  student_id: string;
  status: 'in_progress' | 'submitted';
  answered_count: number;
  total_questions: number;
  score: number | null;
  tab_warnings: number;
}

const DEFAULT_SETTINGS: TeacherSettings = {
  id: 1,
  teacher_name: 'أ. كريم عبدالرحمن',
  subject: 'الفيزياء',
  platform_code: '10',
  show_free_videos: true,
  show_paid_videos: true,
  show_live: true,
  show_books: true,
  allow_exams: true,
  allow_direct_chat: true,
  allow_direct_calls: true,
};

const KIND_LABELS: Record<ContentKind, string> = {
  video: 'فيديو شرح',
  live: 'بث لايف',
  book: 'كتاب / ملزمة PDF',
  captured: 'شرح مع تصوير',
  audio: 'صوت MP3',
};

const TOGGLE_ITEMS: { key: keyof Pick<
  TeacherSettings,
  | 'show_free_videos'
  | 'show_paid_videos'
  | 'show_live'
  | 'show_books'
  | 'allow_exams'
  | 'allow_direct_chat'
  | 'allow_direct_calls'
>; label: string; desc: string }[] = [
  { key: 'show_free_videos', label: 'الفيديوهات المجانية', desc: 'إظهار دروس الشرح المجانية للطلاب' },
  { key: 'show_paid_videos', label: 'الفيديوهات المدفوعة', desc: 'إظهار الدروس الخاصة والمدفوعة' },
  { key: 'show_live', label: 'البث المباشر (اللايف)', desc: 'السماح للطالب بدخول غرف البث المباشر' },
  { key: 'show_books', label: 'الكتب والملازم PDF', desc: 'إظهار قارئ الكتب والمذكرات للطلاب' },
  { key: 'allow_exams', label: 'دخول الامتحانات', desc: 'فتح خانة إدخال كود الامتحان للطالب' },
  { key: 'allow_direct_chat', label: 'الرسائل المباشرة', desc: 'تفعيل الشات الفردي بين الطالب والمعلم' },
  { key: 'allow_direct_calls', label: 'المكالمات المباشرة', desc: 'إظهار أزرار مكالمة الصوت والفيديو' },
];

export default function TeacherPage() {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('monitor');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState<'ok' | 'err'>('ok');
  const [loading, setLoading] = useState(false);

  const [settings, setSettings] = useState<TeacherSettings>(DEFAULT_SETTINGS);
  const [groups, setGroups] = useState<Group[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [codes, setCodes] = useState<ExamCode[]>([]);
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [payError, setPayError] = useState('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [activeChatStudentId, setActiveChatStudentId] = useState('');
  const [replyText, setReplyText] = useState('');
  const [liveGroupId, setLiveGroupId] = useState('');
  const [liveRoomActive, setLiveRoomActive] = useState(false);
  const [liveCamOn, setLiveCamOn] = useState(true);
  const [liveMicOn, setLiveMicOn] = useState(true);
  const [liveCustomUrl, setLiveCustomUrl] = useState('');
  const [liveMediaError, setLiveMediaError] = useState('');
  const [liveAttendees, setLiveAttendees] = useState<{ student_id: string; name: string; stream_id: string; joined_at: string }[]>([]);
  const [focusedStudentId, setFocusedStudentId] = useState<string>('');
  const selfVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfStreamRef = useRef<MediaStream | null>(null);
  const [cFile, setCFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Custom per-student exam code states
  const [customCodeStudentId, setCustomCodeStudentId] = useState('');
  const [customCodeExamId, setCustomCodeExamId] = useState('');
  const [customCodeValue, setCustomCodeValue] = useState('');

  // Password change modal states
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // Form states — Groups
  const [gName, setGName] = useState('');
  const [gGrade, setGGrade] = useState<string>(GRADES[3]);
  const [gDays, setGDays] = useState('');
  const [gFrom, setGFrom] = useState('4:00 م');
  const [gTo, setGTo] = useState('6:00 م');

  // Form states — Students
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sPassword, setSPassword] = useState('');
  const [sGroupId, setSGroupId] = useState('');

  // Form states — Content
  const [cKind, setCKind] = useState<ContentKind>('video');
  const [cTitle, setCTitle] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cMeta, setCMeta] = useState('');
  const [cUrl, setCUrl] = useState('');
  const [cPaid, setCPaid] = useState(false);
  const [cPrice, setCPrice] = useState('0');
  const [cScope, setCScope] = useState<TargetScope>('grade');
  const [cTargetId, setCTargetId] = useState<string>(GRADES[3]);

  // Form states — Exams & Questions
  const [eTitle, setETitle] = useState('');
  const [eGroupId, setEGroupId] = useState('');
  const [eDuration, setEDuration] = useState('15');
  const [eShuffleQ, setEShuffleQ] = useState(true);
  const [eShuffleO, setEShuffleO] = useState(true);

  const [qExamId, setQExamId] = useState('');
  const [qText, setQText] = useState('');
  const [qOpt0, setQOpt0] = useState('');
  const [qOpt1, setQOpt1] = useState('');
  const [qOpt2, setQOpt2] = useState('');
  const [qOpt3, setQOpt3] = useState('');
  const [qCorrect, setQCorrect] = useState(0);

  const showMsg = useCallback((msg: string, type: 'ok' | 'err' = 'ok') => {
    setNotice(msg);
    setNoticeType(type);
    setTimeout(() => setNotice(''), 5000);
  }, []);

  const loadAll = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    const [setRes, gRes, stRes, cRes, eRes, qRes, codeRes, sessRes, payRes, msgRes] = await Promise.all([
      supabase.from('teacher_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('groups').select('*').order('created_at', { ascending: false }),
      supabase.from('students').select('*').order('created_at', { ascending: false }),
      supabase.from('contents').select('*').order('created_at', { ascending: false }),
      supabase.from('exams').select('*').order('created_at', { ascending: false }),
      supabase.from('exam_questions').select('*').order('sort_order', { ascending: true }),
      supabase.from('exam_codes').select('*').order('created_at', { ascending: false }),
      supabase.from('exam_sessions').select('*').order('started_at', { ascending: false }),
      supabase.from('payment_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('direct_messages').select('*').order('created_at', { ascending: true }),
    ]);

    if (setRes.data) setSettings(setRes.data as TeacherSettings);
    if (gRes.data) {
      setGroups(gRes.data as Group[]);
      if (gRes.data.length > 0) {
        setSGroupId((prev) => prev || gRes.data[0].id);
        setEGroupId((prev) => prev || gRes.data[0].id);
      }
    }
    if (stRes.data) setStudents(stRes.data as Student[]);
    if (cRes.data) setContents(cRes.data as ContentItem[]);
    if (eRes.data) {
      setExams(eRes.data as Exam[]);
      if (eRes.data.length > 0) setQExamId((prev) => prev || eRes.data[0].id);
    }
    if (qRes.data) setQuestions(qRes.data as ExamQuestion[]);
    if (codeRes.data) setCodes(codeRes.data as ExamCode[]);
    if (sessRes.data) setSessions(sessRes.data as LiveSession[]);
    if (payRes.error) {
      setPayError(payRes.error.message);
    } else {
      setPayError('');
      setPayments((payRes.data || []) as PaymentRequest[]);
    }
    if (msgRes.data) {
      const mList = msgRes.data as DirectMessage[];
      setMessages(mList);
      if (mList.length > 0) {
        const lastSender = [...mList].reverse().find((m) => m.sender === 'student');
        if (lastSender) setActiveChatStudentId((prev) => prev || lastSender.student_id);
      }
    }
    if (gRes.data && gRes.data.length > 0) {
      setLiveGroupId((prev) => prev || gRes.data[0].id);
    }
    if (stRes.data && stRes.data.length > 0) {
      setCustomCodeStudentId((prev) => prev || stRes.data[0].id);
    }
    if (eRes.data && eRes.data.length > 0) {
      setCustomCodeExamId((prev) => prev || eRes.data[0].id);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    loadAll();

    const channel = supabase
      .channel('teacher-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_sessions' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contents' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teacher_settings' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, loadAll)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAll]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const chName = `live-presence-${liveGroupId || 'general'}`;
    const pChannel = supabase.channel(chName, {
      config: { presence: { key: 'teacher' } },
    });

    const syncAttendees = () => {
      const state = pChannel.presenceState<{
        student_id?: string;
        name?: string;
        stream_id?: string;
        joined_at?: string;
      }>();
      const map = new Map<string, { student_id: string; name: string; stream_id: string; joined_at: string }>();
      Object.values(state).forEach((entries) => {
        entries.forEach((e) => {
          if (e.student_id && e.name && e.stream_id) {
            map.set(e.student_id, {
              student_id: e.student_id,
              name: e.name,
              stream_id: e.stream_id,
              joined_at: e.joined_at || '',
            });
          }
        });
      });
      setLiveAttendees(Array.from(map.values()));
    };

    pChannel.on('presence', { event: 'sync' }, syncAttendees);
    pChannel.on('presence', { event: 'join' }, syncAttendees);
    pChannel.on('presence', { event: 'leave' }, syncAttendees);
    pChannel.subscribe();

    return () => {
      supabase.removeChannel(pChannel);
      setLiveAttendees([]);
    };
  }, [liveGroupId]);

  function ensureLive(): boolean {
    if (!isSupabaseConfigured) {
      showMsg('أضف مفاتيح Supabase في إعدادات Vercel ثم اعمل Redeploy لتفعيل الحفظ الحقيقي.', 'err');
      return false;
    }
    return true;
  }

  // --- Platform Settings & Teacher PIN Change ---
  async function handleChangeTeacherPin(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    const cur = normalizeDigits(currentPin);
    const nxt = normalizeDigits(newPin);
    const cnf = normalizeDigits(confirmPin);
    if (cur !== normalizeDigits(settings.platform_code)) {
      return showMsg('الرقم السري الحالي غير صحيح.', 'err');
    }
    if (nxt.length < 2) {
      return showMsg('اكتب رقماً سرياً جديداً (حرفين/رقمين على الأقل).', 'err');
    }
    if (nxt !== cnf) {
      return showMsg('تأكيد الرقم السري غير مطابق.', 'err');
    }
    const { error } = await supabase
      .from('teacher_settings')
      .update({
        platform_code: nxt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);
    if (error) return showMsg('تعذر تغيير الرقم السري: ' + error.message, 'err');
    setSettings((p) => ({ ...p, platform_code: nxt }));
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setSettingsOpen(false);
    showMsg('تم تغيير الرقم السري للمعلم بنجاح!');
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    const { error } = await supabase
      .from('teacher_settings')
      .update({
        teacher_name: settings.teacher_name.trim(),
        subject: settings.subject.trim(),
        payment_phone: normalizeDigits(settings.payment_phone || ''),
        payment_instructions: (settings.payment_instructions || '').trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);
    if (error) return showMsg('تعذر حفظ البيانات.', 'err');
    showMsg('تم حفظ بيانات المنصة!');
  }

  // --- Groups & Students ---
  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    if (!gName.trim() || !gDays.trim()) {
      showMsg('اكتب اسم المجموعة والأيام.', 'err');
      return;
    }
    const { error } = await supabase.from('groups').insert({
      name: gName.trim(),
      grade: gGrade,
      days: gDays.trim(),
      time_from: gFrom.trim(),
      time_to: gTo.trim(),
    });
    if (error) return showMsg('تعذر إضافة المجموعة: ' + error.message, 'err');
    setGName('');
    setGDays('');
    showMsg('تمت إضافة المجموعة بنجاح!');
    loadAll();
  }

  async function handleDeleteGroup(id: string) {
    if (!ensureLive()) return;
    const { error } = await supabase.from('groups').delete().eq('id', id);
    if (error) return showMsg('تعذر حذف المجموعة.', 'err');
    showMsg('تم حذف المجموعة.');
    loadAll();
  }

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    const group = groups.find((g) => g.id === sGroupId);
    if (!sName.trim() || !sPhone.trim() || !sPassword.trim() || !group) {
      showMsg('اكتب اسم الطالب ورقم هاتفه والرقم السري واختر المجموعة.', 'err');
      return;
    }
    const { error } = await supabase.from('students').insert({
      name: sName.trim(),
      phone: normalizeDigits(sPhone).replace(/\s+/g, ''),
      password: normalizeDigits(sPassword),
      group_id: group.id,
      grade: group.grade,
      active: true,
    });
    if (error) return showMsg('تعذر إضافة الطالب (تأكد من تشغيل SQL عمود password وأن الرقم غير مكرر).', 'err');
    setSName('');
    setSPhone('');
    setSPassword('');
    showMsg('تم تسجيل الطالب برقم هاتفه ورقمه السري بنجاح!');
    loadAll();
  }

  async function handleResetStudentPassword(id: string, name: string) {
    if (!ensureLive()) return;
    const nextPass = window.prompt(`اكتب الرقم السري الجديد للطالب ${name}:`, '1234');
    if (!nextPass || !nextPass.trim()) return;
    const { error } = await supabase
      .from('students')
      .update({ password: normalizeDigits(nextPass) })
      .eq('id', id);
    if (error) return showMsg('تعذر تحديث الرقم السري للطالب.', 'err');
    showMsg(`تم تحديث الرقم السري للطالب ${name}!`);
    loadAll();
  }

  async function handleDeleteStudent(id: string) {
    if (!ensureLive()) return;
    const { error } = await supabase.from('students').delete().eq('id', id);
    if (error) return showMsg('تعذر حذف الطالب.', 'err');
    showMsg('تم حذف الطالب.');
    loadAll();
  }

  // --- Content ---
  async function handleAddContent(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    if (!cTitle.trim() || !cTargetId.trim()) {
      showMsg('اكتب عنوان المحتوى وحدد الجهة المستهدفة.', 'err');
      return;
    }
    let finalUrl: string | null = cUrl.trim() || null;
    if (cFile) {
      setUploadingFile(true);
      try {
        const ext = cFile.name.split('.').pop() || 'bin';
        const safeName = `${cKind}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('platform-media')
          .upload(safeName, cFile, { upsert: true });
        if (upErr) {
          showMsg('تعذر رفع الملف من الجهاز: ' + upErr.message + ' (تأكد من تشغيل upgrade_v2.sql في Supabase)', 'err');
          return;
        }
        const { data: pub } = supabase.storage.from('platform-media').getPublicUrl(safeName);
        finalUrl = pub.publicUrl;
      } finally {
        setUploadingFile(false);
      }
    }
    const { error } = await supabase.from('contents').insert({
      kind: cKind,
      title: cTitle.trim(),
      description: cDesc.trim() || null,
      meta: cMeta.trim() || null,
      file_url: finalUrl,
      is_paid: cPaid,
      price: cPaid ? Number(normalizeDigits(cPrice)) || 0 : 0,
      target_scope: cScope,
      target_id: cTargetId,
      is_live_now: cKind === 'live',
    });
    if (error) return showMsg('تعذر إضافة المحتوى: ' + error.message, 'err');
    setCTitle('');
    setCDesc('');
    setCMeta('');
    setCUrl('');
    setCFile(null);
    showMsg('تم نشر المحتوى بنجاح!');
    loadAll();
  }

  // --- Custom per-student single-use exam code ---
  async function handleAssignCustomExamCode(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    if (!customCodeStudentId || !customCodeExamId) {
      return showMsg('اختر الطالب والامتحان أولاً.', 'err');
    }
    const st = students.find((s) => s.id === customCodeStudentId);
    const ex = exams.find((x) => x.id === customCodeExamId);
    if (!st || !ex) return showMsg('بيانات الطالب أو الامتحان غير مكتملة.', 'err');
    const cleaned = normalizeDigits(customCodeValue).replace(/\s+/g, '').toUpperCase();
    const finalCode = cleaned || `EX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    await supabase
      .from('exam_codes')
      .update({ used: true, used_at: new Date().toISOString() })
      .eq('student_id', st.id)
      .eq('exam_id', ex.id)
      .eq('used', false);

    const { error } = await supabase.from('exam_codes').insert({
      code: finalCode,
      student_id: st.id,
      group_id: st.group_id || ex.group_id,
      exam_id: ex.id,
      session_number: 1,
      sent_at: new Date().toISOString(),
      used: false,
    });
    if (error) return showMsg('تعذر تعيين الكود (ربما مستخدم سابقاً): ' + error.message, 'err');

    await supabase.from('direct_messages').insert({
      student_id: st.id,
      sender: 'teacher',
      body: `أهلاً يا ${st.name.split(' ')[0]}، كود دخول امتحان "${ex.title}" المخصص لك هو: ${finalCode} (صالح لامتحان واحد فقط ويُغلق تلقائياً بعد التسليم — منفصل عن رقمك السري الثابت للمنصة).`,
    });

    setCustomCodeValue('');
    showMsg(`تم تعيين الكود ${finalCode} وإرساله إلى ${st.name}!`);
    loadAll();
  }

  // --- Approve / Reject electronic transfer payment ---
  async function handleReviewPayment(req: PaymentRequest, decision: 'approved' | 'rejected') {
    if (!ensureLive()) return;
    if (decision === 'approved') {
      const { error: uErr } = await supabase
        .from('student_content_unlocks')
        .upsert({ student_id: req.student_id, content_id: req.content_id }, { onConflict: 'student_id,content_id' });
      if (uErr) return showMsg('تعذر فتح الكورس للطالب: ' + uErr.message, 'err');
    }
    const { error } = await supabase
      .from('payment_requests')
      .update({ status: decision, reviewed_at: new Date().toISOString() })
      .eq('id', req.id);
    if (error) return showMsg('تعذر تحديث حالة الطلب.', 'err');

    const contentTitle = contents.find((c) => c.id === req.content_id)?.title || 'الكورس';
    await supabase.from('direct_messages').insert({
      student_id: req.student_id,
      sender: 'teacher',
      body:
        decision === 'approved'
          ? `تم تأكيد التحويل وفتح كورس "${contentTitle}" لك بنجاح! يمكنك مشاهدته الآن.`
          : `عذراً، تعذر تأكيد التحويل لطلب فتح كورس "${contentTitle}". تواصل مع الأستاذ لمراجعة بيانات التحويل.`,
    });
    showMsg(decision === 'approved' ? 'تم تفعيل الكورس للطالب!' : 'تم رفض الطلب.');
    loadAll();
  }

  async function handleToggleLive(item: ContentItem) {
    if (!ensureLive()) return;
    const { error } = await supabase
      .from('contents')
      .update({ is_live_now: !item.is_live_now })
      .eq('id', item.id);
    if (error) return showMsg('تعذر تحديث حالة البث.', 'err');
    showMsg(!item.is_live_now ? 'تم تشغيل البث المباشر!' : 'تم إيقاف البث المباشر.');
    loadAll();
  }

  async function handleDeleteContent(id: string) {
    if (!ensureLive()) return;
    const { error } = await supabase.from('contents').delete().eq('id', id);
    if (error) return showMsg('تعذر حذف المحتوى.', 'err');
    showMsg('تم حذف المحتوى.');
    loadAll();
  }

  // --- Exams & Codes ---
  async function handleAddExam(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    if (!eTitle.trim() || !eGroupId) {
      showMsg('اكتب عنوان الامتحان واختر المجموعة.', 'err');
      return;
    }
    const { error } = await supabase.from('exams').insert({
      title: eTitle.trim(),
      group_id: eGroupId,
      duration_min: Math.max(1, Number(eDuration) || 15),
      shuffle_questions: eShuffleQ,
      shuffle_options: eShuffleO,
    });
    if (error) return showMsg('تعذر إنشاء الامتحان: ' + error.message, 'err');
    setETitle('');
    showMsg('تم إنشاء الامتحان بنجاح! تقدر تضيف أسئلته دلوقتي.');
    loadAll();
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive()) return;
    const opts = [qOpt0, qOpt1, qOpt2, qOpt3].map((o) => o.trim()).filter(Boolean);
    if (!qExamId || !qText.trim() || opts.length < 2) {
      showMsg('اختر الامتحان واكتب نص السؤال واختيارين على الأقل.', 'err');
      return;
    }
    const safeCorrect = qCorrect < opts.length ? qCorrect : 0;
    const existingCount = questions.filter((q) => q.exam_id === qExamId).length;
    const { error } = await supabase.from('exam_questions').insert({
      exam_id: qExamId,
      question_text: qText.trim(),
      options: opts,
      correct_index: safeCorrect,
      sort_order: existingCount + 1,
    });
    if (error) return showMsg('تعذر حفظ السؤال: ' + error.message, 'err');
    setQText('');
    setQOpt0('');
    setQOpt1('');
    setQOpt2('');
    setQOpt3('');
    setQCorrect(0);
    showMsg('تمت إضافة السؤال بنجاح!');
    loadAll();
  }

  async function handleRenewCodes(groupId: string, examId: string) {
    if (!ensureLive()) return;
    if (!examId) {
      showMsg('أنشئ امتحاناً للمجموعة أولاً قبل توليد الأكواد.', 'err');
      return;
    }
    const { data, error } = await supabase.rpc('renew_group_exam_codes', {
      p_group_id: groupId,
      p_exam_id: examId,
    });
    if (error) return showMsg('تعذر تجديد الأكواد: ' + error.message, 'err');
    showMsg(`تم فتح جلسة جديدة وتوليد ${data} كود فريد صالح لامتحان واحد!`);
    loadAll();
  }

  async function handleBulkSend(groupId: string) {
    if (!ensureLive()) return;
    const { data, error } = await supabase.rpc('bulk_send_group_codes', {
      p_group_id: groupId,
    });
    if (error) return showMsg('حدث خطأ أثناء إرسال الأكواد: ' + error.message, 'err');
    showMsg(`تم إرسال ${data} رسالة فردية — كل طالب وصله كوده الخاص فقط!`);
    loadAll();
  }

  async function handleSendWarning(studentId: string) {
    if (!ensureLive()) return;
    const { error } = await supabase.from('direct_messages').insert({
      student_id: studentId,
      sender: 'teacher',
      body: 'تنبيه من المعلم: برجاء البقاء داخل شاشة الامتحان وعدم فتح أي تبويب آخر.',
    });
    if (error) return showMsg('تعذر إرسال التنبيه.', 'err');
    showMsg('تم إرسال تنبيه فوري للطالب!');
  }

  async function handleToggleSetting(
    key: keyof Pick<
      TeacherSettings,
      | 'show_free_videos'
      | 'show_paid_videos'
      | 'show_live'
      | 'show_books'
      | 'allow_exams'
      | 'allow_direct_chat'
      | 'allow_direct_calls'
    >
  ) {
    if (!ensureLive()) return;
    const nextVal = !settings[key];
    setSettings((prev) => ({ ...prev, [key]: nextVal }));
    const { error } = await supabase
      .from('teacher_settings')
      .update({ [key]: nextVal, updated_at: new Date().toISOString() })
      .eq('id', 1);
    if (error) {
      setSettings((prev) => ({ ...prev, [key]: !nextVal }));
      return showMsg('تعذر تحديث الإعداد.', 'err');
    }
    showMsg('تم تحديث شاشة الطالب لحظياً!');
  }

  useEffect(() => {
    return () => {
      if (selfStreamRef.current) {
        selfStreamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (liveRoomActive && selfVideoRef.current && selfStreamRef.current) {
      selfVideoRef.current.srcObject = selfStreamRef.current;
    }
  }, [liveRoomActive]);

  function getGroupRoomUrl(gid: string) {
    const clean = liveCustomUrl.trim();
    if (clean) return clean;
    const safeId = (gid || 'general').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'general';
    return `https://vdo.ninja/?room=HighAchievers${safeId}&cleanoutput&autostart`;
  }

  async function startTeacherLive() {
    setLiveMediaError('');
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        selfStreamRef.current = stream;
        if (selfVideoRef.current) selfVideoRef.current.srcObject = stream;
        setLiveCamOn(true);
        setLiveMicOn(true);
      }
      setLiveRoomActive(true);
      showMsg('تم فتح الكاميرا وغرفة البث المباشر بنجاح!');
    } catch {
      setLiveMediaError(
        'المتصفح منع فتح الكاميرا أو الميكروفون. اسمح بإذن الكاميرا من علامة القفل بجانب الرابط ثم أعد المحاولة.'
      );
      setLiveRoomActive(true);
    }
  }

  function stopTeacherLive() {
    if (selfStreamRef.current) {
      selfStreamRef.current.getTracks().forEach((tr) => tr.stop());
      selfStreamRef.current = null;
    }
    if (selfVideoRef.current) selfVideoRef.current.srcObject = null;
    setLiveRoomActive(false);
    showMsg('تم إغلاق الكاميرا وإنهاء البث المباشر.');
  }

  function toggleCam() {
    const next = !liveCamOn;
    setLiveCamOn(next);
    selfStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = next;
    });
  }

  function toggleMic() {
    const next = !liveMicOn;
    setLiveMicOn(next);
    selfStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = next;
    });
  }

  async function notifyGroupOfLive() {
    if (!ensureLive()) return;
    if (!liveGroupId) return showMsg('اختر المجموعة أولاً.', 'err');
    const url = getGroupRoomUrl(liveGroupId);
    const g = groups.find((x) => x.id === liveGroupId);
    const { error: cErr } = await supabase.from('contents').insert({
      title: `بث مباشر الآن — ${g?.name || 'المجموعة'}`,
      kind: 'live',
      target_scope: 'group',
      target_id: liveGroupId,
      is_paid: false,
      price: 0,
      meta: 'مباشر بالكاميرا',
      description: 'اضغط دخول غرفة البث المباشر الآن للانضمام للمعلم بالصوت والصورة.',
      file_url: url,
      is_live_now: true,
    });
    if (cErr) return showMsg(`تعذر نشر البث: ${cErr.message}`, 'err');

    const groupStudents = students.filter((s) => s.group_id === liveGroupId);
    if (groupStudents.length > 0) {
      await supabase.from('direct_messages').insert(
        groupStudents.map((s) => ({
          student_id: s.id,
          sender: 'teacher',
          body: `بدأ البث المباشر الآن لمجموعة "${g?.name || ''}". ادخل من تبويب (دروسي والكتب ← بث مباشر) أو من الرابط:
${url}`,
        }))
      );
    }
    showMsg(`تم إرسال إشعار ورابط البث المباشر لجميع طلاب ${g?.name || 'المجموعة'}!`);
    loadAll();
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!ensureLive() || !activeChatStudentId || !replyText.trim()) return;
    const body = replyText.trim();
    setReplyText('');
    const { error } = await supabase.from('direct_messages').insert({
      student_id: activeChatStudentId,
      sender: 'teacher',
      body,
    });
    if (error) return showMsg(`تعذر إرسال الرد: ${error.message}`, 'err');
    showMsg('تم إرسال الرد للطالب!');
    loadAll();
  }

  const tabs: { id: TabId; label: string; icon: typeof Radar }[] = [
    { id: 'monitor', label: 'مراقبة الامتحان لايف', icon: Radar },
    { id: 'live', label: 'البث المباشر', icon: Radio },
    { id: 'messages', label: `الرسائل (${messages.filter((m) => m.sender === 'student').length})`, icon: MessageCircle },
    { id: 'groups', label: 'المجموعات والطلاب', icon: Layers },
    { id: 'content', label: 'المحتوى واللايف والكتب', icon: LayoutGrid },
    { id: 'exams', label: 'الأكواد والامتحانات', icon: KeyRound },
    { id: 'payments', label: `طلبات الدفع (${payments.filter((p) => p.status === 'pending').length})`, icon: Wallet },
    { id: 'controls', label: 'التحكم في شاشة الطالب', icon: SlidersHorizontal },
  ];

  const activeNow = sessions.filter((s) => s.status === 'in_progress').length;
  const submittedCount = sessions.filter((s) => s.status === 'submitted').length;
  const notStartedCount = Math.max(0, students.length - activeNow - submittedCount);

  const studentName = (id: string) => students.find((s) => s.id === id)?.name || 'طالب';
  const groupName = (id: string | null) => groups.find((g) => g.id === id)?.name || 'بدون مجموعة';
  const examTitle = (id: string) => exams.find((x) => x.id === id)?.title || 'امتحان';

  function targetLabel(c: ContentItem) {
    if (c.target_scope === 'grade') return `صف: ${c.target_id}`;
    if (c.target_scope === 'group') return `مجموعة: ${groupName(c.target_id)}`;
    return `طالب: ${studentName(c.target_id)}`;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 glass-card rounded-none border-x-0 border-t-0">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <div>
            <h1 className="font-extrabold text-sm sm:text-base text-slate-100">لوحة المعلم الخاصة</h1>
            <p className="text-[11px] text-slate-400">
              {isSupabaseConfigured
                ? loading
                  ? 'جاري تحديث البيانات الحية...'
                  : 'متصل بقاعدة البيانات الحية (Realtime)'
                : 'وضع المعاينة — أضف مفاتيح Supabase في Vercel'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-400/40 text-indigo-100 text-xs font-bold flex items-center gap-1.5"
            >
              <Settings className="w-4 h-4" /> إعدادات المنصة
            </button>
            <button
              onClick={() => {
                sessionStorage.clear();
                router.push('/');
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" /> خروج
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 py-2 flex gap-1.5 overflow-x-auto border-t border-slate-700/40">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition ${
                  tab === t.id
                    ? 'bg-indigo-600/30 text-indigo-200 border-indigo-400/40'
                    : 'text-slate-300 border-transparent hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* ==================== نافذة إعدادات المنصة وتغيير الرقم السري ==================== */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md glass-card rounded-3xl p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-extrabold text-base text-white flex items-center gap-2">
                <Settings className="w-5 h-5 text-indigo-300" /> إعدادات المنصة
              </h2>
              <button
                onClick={() => setSettingsOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangeTeacherPin} className="space-y-3 border-b border-slate-700/50 pb-5">
              <h3 className="font-bold text-xs text-indigo-200 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> إضافة / تغيير الرقم السري للمعلم
              </h3>
              <input
                type="password"
                dir="ltr"
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                placeholder="الرقم السري الحالي (الافتراضي: 10)"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm text-center font-mono"
              />
              <input
                type="password"
                dir="ltr"
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="الرقم السري الجديد"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm text-center font-mono"
              />
              <input
                type="password"
                dir="ltr"
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="تأكيد الرقم السري الجديد"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm text-center font-mono"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <Save className="w-4 h-4" /> حفظ الرقم السري الجديد
              </button>
            </form>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <h3 className="font-bold text-xs text-slate-200">بيانات المعلم والمنصة</h3>
              <input
                value={settings.teacher_name}
                onChange={(e) => setSettings((p) => ({ ...p, teacher_name: e.target.value }))}
                placeholder="اسم المعلم"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
              />
              <input
                value={settings.subject}
                onChange={(e) => setSettings((p) => ({ ...p, subject: e.target.value }))}
                placeholder="المادة الدراسية"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
              />
              <h3 className="font-bold text-xs text-amber-200 pt-2">بيانات التحويل الإلكتروني للكورسات المدفوعة</h3>
              <input
                value={settings.payment_phone || ''}
                onChange={(e) => setSettings((p) => ({ ...p, payment_phone: e.target.value }))}
                placeholder="رقم فودافون كاش / إنستاباي"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
              />
              <textarea
                rows={2}
                value={settings.payment_instructions || ''}
                onChange={(e) => setSettings((p) => ({ ...p, payment_instructions: e.target.value }))}
                placeholder="تعليمات التحويل للطلاب"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold"
              >
                حفظ البيانات
              </button>
            </form>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 space-y-5">
        {notice && (
          <div
            className={`p-3 rounded-xl text-xs font-bold border ${
              noticeType === 'ok'
                ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-200'
                : 'bg-rose-500/20 border-rose-400/30 text-rose-200'
            }`}
          >
            {notice}
          </div>
        )}

        {tab === 'monitor' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="glass-card rounded-2xl p-4">
                <p className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 live-dot" /> بيمتحن دلوقتي
                </p>
                <p className="text-3xl font-extrabold text-white mt-1">{activeNow}</p>
              </div>
              <div className="glass-card rounded-2xl p-4">
                <p className="text-xs font-bold text-amber-300">لسه ما بدأش</p>
                <p className="text-3xl font-extrabold text-white mt-1">{notStartedCount}</p>
              </div>
              <div className="glass-card rounded-2xl p-4">
                <p className="text-xs font-bold text-indigo-300">سلّم الامتحان</p>
                <p className="text-3xl font-extrabold text-white mt-1">{submittedCount}</p>
              </div>
              <div className="glass-card rounded-2xl p-4">
                <p className="text-xs font-bold text-slate-300">إجمالي الطلاب</p>
                <p className="text-3xl font-extrabold text-white mt-1">{students.length}</p>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-sm sm:text-base">جلسات الطلاب المباشرة</h2>
                <button
                  onClick={loadAll}
                  className="px-3 py-1.5 rounded-lg bg-slate-800/80 text-xs font-bold flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> تحديث
                </button>
              </div>

              {sessions.length === 0 ? (
                <p className="text-xs text-slate-400">
                  لا توجد جلسات امتحان نشطة حالياً. أول ما أي طالب يبدأ الامتحان بكوده هيظهر هنا لحظياً مع عدد الأسئلة المحلولة وتنبيهات الخروج من الشاشة.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {sessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/50 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-sm text-white">{studentName(sess.student_id)}</p>
                        <p className="text-[11px] text-slate-400">
                          {examTitle(sess.exam_id)} • {groupName(sess.group_id)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                            sess.status === 'in_progress'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-indigo-500/20 text-indigo-300'
                          }`}
                        >
                          {sess.status === 'in_progress' ? 'بيمتحن الآن' : `سلّم (${sess.score ?? 0}/${sess.total_questions})`}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-800 text-slate-200">
                          {sess.answered_count}/{sess.total_questions}
                        </span>
                        {sess.tab_warnings > 0 && (
                          <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-rose-500/20 text-rose-300 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> {sess.tab_warnings}
                          </span>
                        )}
                        {sess.status === 'in_progress' && (
                          <button
                            onClick={() => handleSendWarning(sess.student_id)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/30 text-[11px] font-bold"
                          >
                            إرسال تنبيه
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'live' && (
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="font-extrabold text-sm text-white flex items-center gap-2">
                  <Radio className="w-4 h-4 text-rose-400" /> غرفة البث المباشر بالكاميرا والمجموعة
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  عند بدء البث سيطلب منك المتصفح إذن فتح الكاميرا والميكروفون، وتظهر لك شاشة لنفسك + شاشة للمجموعة المتصلة بك.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">اختر المجموعة للبث</label>
                  <select
                    value={liveGroupId}
                    onChange={(e) => setLiveGroupId(e.target.value)}
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
                  >
                    <option value="">اختر المجموعة</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.grade})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">رابط غرفة خارجي (اختياري — Zoom / Meet / Jitsi)</label>
                  <input
                    value={liveCustomUrl}
                    onChange={(e) => setLiveCustomUrl(e.target.value)}
                    placeholder="اتركه فارغاً لإنشاء غرفة تلقائية للمجموعة"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-xs outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              {liveMediaError && (
                <div className="rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-100 px-4 py-2.5 text-xs font-bold">
                  {liveMediaError}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!liveRoomActive ? (
                  <button
                    onClick={startTeacherLive}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-extrabold flex items-center gap-1.5"
                  >
                    <Video className="w-4 h-4" /> فتح الكاميرا وبدء البث المباشر
                  </button>
                ) : (
                  <>
                    <button
                      onClick={toggleCam}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border ${
                        liveCamOn
                          ? 'bg-emerald-600/30 border-emerald-400/40 text-emerald-100'
                          : 'bg-slate-800 border-slate-600 text-slate-300'
                      }`}
                    >
                      {liveCamOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                      {liveCamOn ? 'الكاميرا تعمل' : 'الكاميرا مغلقة'}
                    </button>
                    <button
                      onClick={toggleMic}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border ${
                        liveMicOn
                          ? 'bg-emerald-600/30 border-emerald-400/40 text-emerald-100'
                          : 'bg-slate-800 border-slate-600 text-slate-300'
                      }`}
                    >
                      {liveMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                      {liveMicOn ? 'المايك يعمل' : 'المايك مكتوم'}
                    </button>
                    <button
                      onClick={stopTeacherLive}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <PhoneOff className="w-4 h-4" /> إنهاء البث
                    </button>
                  </>
                )}

                <button
                  onClick={notifyGroupOfLive}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> إرسال رابط البث للمجموعة الآن
                </button>
              </div>
            </div>

            {liveRoomActive && (
              <div className="grid lg:grid-cols-3 gap-4">
                <div className="glass-card rounded-2xl p-3 space-y-2">
                  <p className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                    <Camera className="w-4 h-4" /> كاميرتك الشخصية (أنت)
                  </p>
                  <div className="rounded-xl overflow-hidden bg-slate-950 aspect-video relative border border-slate-700/60">
                    <video
                      ref={selfVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-3 space-y-3 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-extrabold text-indigo-300 flex items-center gap-1.5">
                        <Radio className="w-4 h-4" />{' '}
                        {focusedStudentId
                          ? `شاشة الطالب: ${liveAttendees.find((a) => a.student_id === focusedStudentId)?.name || 'طالب'}`
                          : 'شاشة المجموعة المتصلة بك'}
                      </p>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-extrabold">
                        المتصلون الآن باللايف: {liveAttendees.length}
                      </span>
                    </div>
                    <a
                      href={
                        focusedStudentId
                          ? `https://vdo.ninja/?view=${liveAttendees.find((a) => a.student_id === focusedStudentId)?.stream_id || ''}&cleanoutput&autostart`
                          : getGroupRoomUrl(liveGroupId)
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-indigo-200 underline flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> فتح الغرفة بشاشة كاملة
                    </a>
                  </div>

                  {/* اختيار الطالب لعرض كاميرته على الشاشة الثانية */}
                  <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/60 border border-slate-700/50 rounded-xl p-2">
                    <button
                      onClick={() => setFocusedStudentId('')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        !focusedStudentId
                          ? 'bg-indigo-600 text-white border-indigo-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      عرض كل المجموعة
                    </button>
                    {liveAttendees.length === 0 ? (
                      <span className="text-[11px] text-slate-400 px-2">
                        لا يوجد طلاب داخل غرفة اللايف الآن — سيظهرون هنا فوراً بمجرد دخولهم.
                      </span>
                    ) : (
                      liveAttendees.map((att) => (
                        <button
                          key={att.student_id}
                          onClick={() => setFocusedStudentId(att.student_id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 ${
                            focusedStudentId === att.student_id
                              ? 'bg-emerald-600 text-white border-emerald-400'
                              : 'bg-slate-800 text-emerald-200 border-emerald-500/30 hover:bg-emerald-600/20'
                          }`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          {att.name}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="rounded-xl overflow-hidden bg-slate-950 h-[380px] sm:h-[460px] border border-slate-700/60">
                    <iframe
                      key={focusedStudentId || 'group'}
                      src={
                        focusedStudentId
                          ? `https://vdo.ninja/?view=${liveAttendees.find((a) => a.student_id === focusedStudentId)?.stream_id || ''}&cleanoutput&autostart`
                          : getGroupRoomUrl(liveGroupId)
                      }
                      allow="camera; microphone; fullscreen; display-capture; autoplay"
                      className="w-full h-full border-0"
                      title="غرفة البث المباشر للمجموعة"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'messages' && (
          <div className="grid lg:grid-cols-3 gap-4 w-full min-w-0">
            <div className="glass-card rounded-2xl p-4 space-y-3 min-w-0 overflow-hidden">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-sm text-white flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-indigo-300" /> محادثات الطلاب
                </h2>
                <button
                  onClick={loadAll}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                  title="تحديث الرسائل"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {students.length === 0 ? (
                <p className="text-xs text-slate-400">لا يوجد طلاب مسجلون بعد.</p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {[...students]
                    .sort((a, b) => {
                      const lastA = [...messages].reverse().find((m) => m.student_id === a.id)?.created_at || '';
                      const lastB = [...messages].reverse().find((m) => m.student_id === b.id)?.created_at || '';
                      return lastB.localeCompare(lastA);
                    })
                    .map((s) => {
                      const sMsgs = messages.filter((m) => m.student_id === s.id);
                      const lastMsg = sMsgs[sMsgs.length - 1];
                      const active = activeChatStudentId === s.id;
                      return (
                        <button
                          key={s.id}
                          onClick={() => setActiveChatStudentId(s.id)}
                          className={`w-full min-w-0 overflow-hidden text-right rounded-xl p-3 border transition ${
                            active
                              ? 'bg-indigo-600/30 border-indigo-400/50'
                              : 'bg-slate-900/60 border-slate-700/50 hover:bg-slate-800/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-xs text-white">{s.name}</span>
                            {sMsgs.length > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-100 text-[10px] font-bold">
                                {sMsgs.length}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-emerald-300 mt-0.5">
                            {s.grade} • {groupName(s.group_id)}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate mt-1">
                            {lastMsg
                              ? `${lastMsg.sender === 'student' ? 'الطالب' : 'أنت'}: ${lastMsg.body}`
                              : 'لا توجد رسائل بعد'}
                          </p>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="glass-card rounded-2xl p-4 lg:col-span-2 flex flex-col gap-3 min-h-[380px] min-w-0 overflow-hidden">
              {!activeChatStudentId ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  اختر طالباً من القائمة لعرض رسائله والرد عليه.
                </div>
              ) : (
                <>
                  <div className="border-b border-slate-700/60 pb-2.5 flex items-center justify-between">
                    <div>
                      <h3 className="font-extrabold text-sm text-white">
                        {studentName(activeChatStudentId)}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {students.find((s) => s.id === activeChatStudentId)?.phone || ''} •{' '}
                        {groupName(students.find((s) => s.id === activeChatStudentId)?.group_id || null)}
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2 max-h-[360px] overflow-y-auto px-1">
                    {messages.filter((m) => m.student_id === activeChatStudentId).length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        لا توجد رسائل مع هذا الطالب حتى الآن.
                      </p>
                    ) : (
                      messages
                        .filter((m) => m.student_id === activeChatStudentId)
                        .map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-xl px-3.5 py-2.5 text-xs border max-w-[92%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] overflow-hidden ${
                              m.sender === 'teacher'
                                ? 'mr-auto bg-indigo-600/30 border-indigo-400/40 text-indigo-50'
                                : 'ml-auto bg-slate-900/80 border-slate-700 text-slate-100'
                            }`}
                          >
                            <p className="text-[10px] font-bold opacity-75 mb-0.5">
                              {m.sender === 'teacher' ? 'أنت (المعلم)' : studentName(m.student_id)}
                            </p>
                            <p className="break-words [overflow-wrap:anywhere]">{m.body}</p>
                          </div>
                        ))
                    )}
                  </div>

                  <form onSubmit={handleSendReply} className="flex gap-2 pt-2 border-t border-slate-700/60">
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="اكتب ردك للطالب..."
                      className="flex-1 rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-xs outline-none focus:border-indigo-400"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" /> إرسال
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'groups' && (
          <div className="space-y-5">
            <div className="grid lg:grid-cols-2 gap-4">
              <form onSubmit={handleAddGroup} className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="font-extrabold text-sm flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-indigo-300" /> إضافة مجموعة جديدة
                </h2>
                <input
                  value={gName}
                  onChange={(e) => setGName(e.target.value)}
                  placeholder="اسم المجموعة (مثال: مجموعة سبت وثلاثاء 4م)"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                />
                <select
                  value={gGrade}
                  onChange={(e) => setGGrade(e.target.value)}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                >
                  {GRADES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                <input
                  value={gDays}
                  onChange={(e) => setGDays(e.target.value)}
                  placeholder="الأيام (مثال: السبت والثلاثاء)"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={gFrom}
                    onChange={(e) => setGFrom(e.target.value)}
                    placeholder="من الساعة"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                  />
                  <input
                    value={gTo}
                    onChange={(e) => setGTo(e.target.value)}
                    placeholder="إلى الساعة"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold"
                >
                  حفظ المجموعة
                </button>
              </form>

              <form onSubmit={handleAddStudent} className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="font-extrabold text-sm flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-emerald-300" /> تسجيل طالب جديد (هاتف + رقم سري)
                </h2>
                <input
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="اسم الطالب بالكامل"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-emerald-400"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    dir="ltr"
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm font-mono outline-none focus:border-emerald-400"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={sPassword}
                    onChange={(e) => setSPassword(e.target.value)}
                    placeholder="الرقم السري (مثال: 1234)"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm font-mono outline-none focus:border-emerald-400"
                  />
                </div>
                <select
                  value={sGroupId}
                  onChange={(e) => setSGroupId(e.target.value)}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-emerald-400"
                >
                  <option value="">اختر المجموعة</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.grade})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold"
                >
                  إضافة الطالب للمجموعة
                </button>
              </form>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {groups.length === 0 ? (
                <div className="glass-card rounded-2xl p-6 text-xs text-slate-400 sm:col-span-2 lg:col-span-3">
                  لسه مفيش مجموعات — استخدم النموذج اللي فوق عشان تضيف أول مجموعة.
                </div>
              ) : (
                groups.map((g) => {
                  const gStudents = students.filter((s) => s.group_id === g.id);
                  const latestExam = exams.find((x) => x.group_id === g.id);
                  return (
                    <div key={g.id} className="glass-card rounded-2xl p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200">
                            {g.grade} • جلسة #{g.session_number}
                          </span>
                          <h3 className="font-bold text-base mt-2">{g.name}</h3>
                          <p className="text-xs text-slate-400 mt-1">
                            {g.days} • من {g.time_from} إلى {g.time_to}
                          </p>
                          <p className="text-[11px] text-emerald-300 mt-1 font-bold">
                            عدد الطلاب: {gStudents.length}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDeleteGroup(g.id)}
                          className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30"
                          title="حذف المجموعة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => handleBulkSend(g.id)}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <Send className="w-3.5 h-3.5" /> إرسال الأكواد
                        </button>
                        <button
                          onClick={() => handleRenewCodes(g.id, latestExam?.id || '')}
                          className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> تجديد
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {students.length > 0 && (
              <div className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="font-extrabold text-sm">قائمة الطلاب ({students.length})</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {students.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/50 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-xs text-white">{s.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {s.phone} • {groupName(s.group_id)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleResetStudentPassword(s.id, s.name)}
                          className="px-2 py-1 rounded-lg bg-indigo-500/20 text-indigo-200 text-[10px] font-bold"
                          title="تغيير الرقم السري"
                        >
                          الرقم السري
                        </button>
                        <button
                          onClick={() => handleDeleteStudent(s.id)}
                          className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300"
                          title="حذف الطالب"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'content' && (
          <div className="space-y-5">
            <form onSubmit={handleAddContent} className="glass-card rounded-2xl p-5 space-y-3">
              <h2 className="font-extrabold text-sm flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-indigo-300" /> إضافة محتوى جديد (فيديو / لايف / كتاب / تصوير)
              </h2>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: 'video', label: 'فيديو شرح', icon: Video },
                    { id: 'audio', label: 'صوت MP3', icon: Headphones },
                    { id: 'live', label: 'بث لايف', icon: Radio },
                    { id: 'book', label: 'كتاب PDF', icon: BookOpen },
                    { id: 'captured', label: 'تصوير / سبورة', icon: Camera },
                  ] as const
                ).map((k) => {
                  const Icon = k.icon;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setCKind(k.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 ${
                        cKind === k.id
                          ? 'bg-indigo-600/30 text-indigo-100 border-indigo-400/50'
                          : 'bg-slate-900/50 text-slate-300 border-slate-700/60'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {k.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="العنوان (مثال: شرح قانون أوم)"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                />
                <input
                  value={cMeta}
                  onChange={(e) => setCMeta(e.target.value)}
                  placeholder="المدة أو عدد الصفحات (مثال: 42 دقيقة)"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm outline-none focus:border-indigo-400"
                />
              </div>

              <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-indigo-400/50 bg-indigo-500/10 py-3.5 px-3 text-xs font-bold text-indigo-100 cursor-pointer hover:bg-indigo-500/20 overflow-hidden w-full">
                <Upload className="w-5 h-5 text-indigo-300 shrink-0" />
                <span className="max-w-full break-all text-center px-2 leading-relaxed">
                  {uploadingFile
                    ? 'جاري رفع الملف للمنصة...'
                    : cFile
                    ? `تم اختيار: ${cFile.name}`
                    : 'رفع ملف مباشرة من الجهاز (PDF / MP4 / MP3 / صورة)'}
                </span>
                <input
                  type="file"
                  accept="video/*,audio/*,application/pdf,image/*"
                  className="hidden"
                  onChange={(e) => setCFile(e.target.files?.[0] || null)}
                />
              </label>
              <input
                value={cUrl}
                onChange={(e) => setCUrl(e.target.value)}
                placeholder="أو رابط خارجي اختياري (للفيديوهات الكبيرة أكبر من 50 ميجا أو البث المباشر)"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-xs outline-none focus:border-indigo-400"
              />

              <textarea
                value={cDesc}
                onChange={(e) => setCDesc(e.target.value)}
                rows={2}
                placeholder="وصف مختصر (اختياري)"
                className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-sm outline-none focus:border-indigo-400"
              />

              <div className="grid sm:grid-cols-3 gap-3">
                <select
                  value={cScope}
                  onChange={(e) => {
                    const next = e.target.value as TargetScope;
                    setCScope(next);
                    if (next === 'grade') setCTargetId(GRADES[3]);
                    else if (next === 'group') setCTargetId(groups[0]?.id || '');
                    else setCTargetId(students[0]?.id || '');
                  }}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
                >
                  <option value="grade">تخصيص لصف كامل</option>
                  <option value="group">تخصيص لمجموعة محددة</option>
                  <option value="student">تخصيص لطالب واحد فقط</option>
                </select>

                <select
                  value={cTargetId}
                  onChange={(e) => setCTargetId(e.target.value)}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
                >
                  {cScope === 'grade' &&
                    GRADES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  {cScope === 'group' && (
                    <>
                      <option value="">اختر المجموعة</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </>
                  )}
                  {cScope === 'student' && (
                    <>
                      <option value="">اختر الطالب</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </>
                  )}
                </select>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={cPaid}
                      onChange={(e) => setCPaid(e.target.checked)}
                      className="accent-indigo-500 w-4 h-4"
                    />
                    مدفوع
                  </label>
                  {cPaid && (
                    <input
                      type="number"
                      value={cPrice}
                      onChange={(e) => setCPrice(e.target.value)}
                      placeholder="السعر"
                      className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-sm"
                    />
                  )}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold"
              >
                نشر المحتوى
              </button>
            </form>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {contents.length === 0 ? (
                <div className="glass-card rounded-2xl p-6 text-xs text-slate-400 sm:col-span-2 lg:col-span-3">
                  لا يوجد محتوى منشور بعد. أضف أول فيديو أو كتاب PDF أو بث لايف من النموذج أعلاه.
                </div>
              ) : (
                contents.map((item) => (
                  <div key={item.id} className="glass-card rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200">
                            {KIND_LABELS[item.kind]}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              item.is_paid
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'bg-emerald-500/20 text-emerald-200'
                            }`}
                          >
                            {item.is_paid ? `${item.price} ج.م` : 'مجاني'}
                          </span>
                        </div>
                        <h3 className="font-bold text-sm mt-2">{item.title}</h3>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {targetLabel(item)} {item.meta ? `• ${item.meta}` : ''}
                        </p>
                      </div>
                      <button
                        onClick={() => handleDeleteContent(item.id)}
                        className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300"
                        title="حذف المحتوى"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {item.kind === 'live' && (
                      <button
                        onClick={() => handleToggleLive(item)}
                        className={`w-full py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                          item.is_live_now
                            ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-400/40'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5" />
                        {item.is_live_now ? 'البث شغّال الآن (اضغط للإيقاف)' : 'تشغيل البث المباشر'}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'exams' && (
          <div className="space-y-5">
            <div className="grid lg:grid-cols-2 gap-4">
              <form onSubmit={handleAddExam} className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="font-extrabold text-sm flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-indigo-300" /> إنشاء امتحان جديد
                </h2>
                <input
                  value={eTitle}
                  onChange={(e) => setETitle(e.target.value)}
                  placeholder="عنوان الامتحان (مثال: اختبار الفصل الأول)"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={eGroupId}
                    onChange={(e) => setEGroupId(e.target.value)}
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
                  >
                    <option value="">اختر المجموعة</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={eDuration}
                    onChange={(e) => setEDuration(e.target.value)}
                    placeholder="المدة بالدقائق"
                    className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-200">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eShuffleQ}
                      onChange={(e) => setEShuffleQ(e.target.checked)}
                      className="accent-indigo-500 w-4 h-4"
                    />
                    خلط ترتيب الأسئلة عشوائياً
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eShuffleO}
                      onChange={(e) => setEShuffleO(e.target.checked)}
                      className="accent-indigo-500 w-4 h-4"
                    />
                    خلط ترتيب الاختيارات
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-bold"
                >
                  إنشاء الامتحان
                </button>
              </form>

              <form onSubmit={handleAddQuestion} className="glass-card rounded-2xl p-5 space-y-2.5">
                <h2 className="font-extrabold text-sm">إضافة سؤال لامتحان</h2>
                <select
                  value={qExamId}
                  onChange={(e) => setQExamId(e.target.value)}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="">اختر الامتحان</option>
                  {exams.map((x) => (
                    <option key={x.id} value={x.id}>{x.title}</option>
                  ))}
                </select>
                <input
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder="نص السؤال"
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input value={qOpt0} onChange={(e) => setQOpt0(e.target.value)} placeholder="اختيار 1" className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-xs" />
                  <input value={qOpt1} onChange={(e) => setQOpt1(e.target.value)} placeholder="اختيار 2" className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-xs" />
                  <input value={qOpt2} onChange={(e) => setQOpt2(e.target.value)} placeholder="اختيار 3" className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-xs" />
                  <input value={qOpt3} onChange={(e) => setQOpt3(e.target.value)} placeholder="اختيار 4" className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-xs" />
                </div>
                <select
                  value={qCorrect}
                  onChange={(e) => setQCorrect(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2 text-xs"
                >
                  <option value={0}>الإجابة الصحيحة: اختيار 1</option>
                  <option value={1}>الإجابة الصحيحة: اختيار 2</option>
                  <option value={2}>الإجابة الصحيحة: اختيار 3</option>
                  <option value={3}>الإجابة الصحيحة: اختيار 4</option>
                </select>
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold"
                >
                  حفظ السؤال
                </button>
              </form>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {exams.map((x) => {
                const qCount = questions.filter((q) => q.exam_id === x.id).length;
                const activeCodes = codes.filter((c) => c.exam_id === x.id && !c.used).length;
                return (
                  <div key={x.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div>
                      <h3 className="font-bold text-sm text-white">{x.title}</h3>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {groupName(x.group_id)} • {x.duration_min} د • {qCount} أسئلة
                      </p>
                      <p className="text-[11px] text-indigo-300 font-bold mt-1">
                        أكواد جلسة فعّالة الآن: {activeCodes}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleRenewCodes(x.group_id, x.id)}
                        className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> توليد أكواد
                      </button>
                      <button
                        onClick={() => handleBulkSend(x.group_id)}
                        className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" /> إرسال جماعي
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAssignCustomExamCode} className="glass-card rounded-2xl p-5 space-y-3">
              <h2 className="font-extrabold text-sm flex items-center gap-1.5 text-amber-200">
                <KeyRound className="w-4 h-4" /> تعيين كود امتحان مخصص لطالب (مرة واحدة فقط)
              </h2>
              <p className="text-[11px] text-slate-300">
                كود الامتحان منفصل عن الرقم السري الثابت لدخول المنصة، ويُغلق تلقائياً بعد تسليم الامتحان. اتركه فارغاً لتوليد كود تلقائي.
              </p>
              <div className="grid sm:grid-cols-3 gap-2">
                <select
                  value={customCodeStudentId}
                  onChange={(e) => setCustomCodeStudentId(e.target.value)}
                  className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-xs text-white"
                >
                  <option value="">اختر الطالب</option>
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>{st.name} ({st.phone})</option>
                  ))}
                </select>
                <select
                  value={customCodeExamId}
                  onChange={(e) => setCustomCodeExamId(e.target.value)}
                  className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-xs text-white"
                >
                  <option value="">اختر الامتحان</option>
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>{ex.title}</option>
                  ))}
                </select>
                <input
                  value={customCodeValue}
                  onChange={(e) => setCustomCodeValue(e.target.value)}
                  placeholder="اكتب الكود المخصص (عربي/إنجليزي)"
                  className="rounded-xl bg-slate-900/70 border border-slate-700 px-3 py-2.5 text-xs text-white text-center font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" /> حفظ الكود وإرساله للطالب
              </button>
            </form>

            {codes.filter((c) => !c.used).length > 0 && (
              <div className="glass-card rounded-2xl p-5 space-y-3">
                <h2 className="font-extrabold text-sm">الأكواد النشطة (صالح لامتحان واحد فقط)</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {codes
                    .filter((c) => !c.used)
                    .map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/50 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-bold text-xs text-white">{studentName(c.student_id)}</p>
                          <p className="text-[11px] text-slate-400">
                            {examTitle(c.exam_id)} • جلسة #{c.session_number}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-500/20 text-indigo-200">
                          {c.code}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'payments' && (
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-extrabold text-sm text-white">طلبات الدفع بالتحويل الإلكتروني</h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  رقم التحويل الحالي: <span className="text-amber-300 font-bold">{settings.payment_phone || 'غير محدد — أضفه من إعدادات المنصة'}</span>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={loadAll}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-600 text-xs font-bold text-slate-100 flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> تحديث
                </button>
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600/40 border border-indigo-400/40 text-xs font-bold text-indigo-100"
                >
                  تعديل رقم التحويل
                </button>
              </div>
            </div>

            {payError && (
              <div className="rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 px-4 py-3 text-xs font-bold">
                خطأ في جلب طلبات الدفع: {payError}
              </div>
            )}

            {payments.length === 0 ? (
              <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-300">
                لا توجد طلبات دفع حالياً.
              </div>
            ) : (
              <div className="grid gap-3">
                {payments.map((req) => (
                  <div key={req.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-extrabold text-sm text-white">
                          {studentName(req.student_id)} —{' '}
                          <span className="text-amber-300">{req.amount} ج.م</span>
                        </p>
                        <p className="text-xs text-slate-300">
                          الكورس: {contents.find((c) => c.id === req.content_id)?.title || 'محتوى'} • {req.method}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          من رقم: {req.sender_phone || '—'} • رقم العملية: {req.reference_code || '—'}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          req.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : req.status === 'rejected'
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {req.status === 'approved'
                          ? 'مفعّل ✓'
                          : req.status === 'rejected'
                          ? 'مرفوض'
                          : 'قيد المراجعة'}
                      </span>
                    </div>

                    {req.receipt_url && (
                      <a
                        href={req.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-xs font-bold text-indigo-300 underline"
                      >
                        عرض صورة الإيصال
                      </a>
                    )}

                    {req.status === 'pending' && (
                      <div className="flex gap-2 pt-2 border-t border-slate-700/50">
                        <button
                          onClick={() => handleReviewPayment(req, 'approved')}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> تفعيل الكورس للطالب
                        </button>
                        <button
                          onClick={() => handleReviewPayment(req, 'rejected')}
                          className="px-4 py-2 rounded-xl bg-rose-600/30 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> رفض
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'controls' && (
          <div className="glass-card rounded-2xl p-5 space-y-3 max-w-2xl">
            <h2 className="font-extrabold text-sm">إظهار / إخفاء أقسام شاشة الطالب</h2>
            <div className="space-y-2.5">
              {TOGGLE_ITEMS.map((item) => {
                const enabled = settings[item.key];
                return (
                  <div
                    key={item.key}
                    className="p-3 rounded-xl bg-slate-900/60 border border-slate-700/50 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-xs text-white">{item.label}</p>
                      <p className="text-[11px] text-slate-400">{item.desc}</p>
                    </div>
                    <button
                      onClick={() => handleToggleSetting(item.key)}
                      className={`w-12 h-7 rounded-full transition relative shrink-0 ${
                        enabled ? 'bg-emerald-500' : 'bg-slate-700'
                      }`}
                      aria-label={item.label}
                    >
                      <span
                        className={`absolute top-1 w-5 h-5 rounded-full bg-white transition ${
                          enabled ? 'right-1' : 'right-6'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
