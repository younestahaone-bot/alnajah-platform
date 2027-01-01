'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Camera,
  GraduationCap,
  Headphones,
  Lock,
  LogIn,
  Play,
  Radio,
  Unlock,
  X,
  ExternalLink,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabaseClient';

type ContentKind = 'video' | 'live' | 'book' | 'captured' | 'audio';

interface PublicSettings {
  teacher_name: string;
  subject: string;
  show_free_videos: boolean;
  show_paid_videos: boolean;
  show_live: boolean;
  show_books: boolean;
}

interface PublicContentItem {
  id: string;
  kind: ContentKind;
  title: string;
  description: string | null;
  meta: string | null;
  file_url: string | null;
  is_paid: boolean;
  price: number;
  target_scope: 'grade' | 'group' | 'student';
  target_id: string;
  is_live_now: boolean;
  created_at: string;
}

const DEFAULT_SETTINGS: PublicSettings = {
  teacher_name: 'منصة المتفوقين',
  subject: '',
  show_free_videos: true,
  show_paid_videos: true,
  show_live: true,
  show_books: true,
};

const GRADES = [
  'أولى إعدادي',
  'ثانية إعدادي',
  'ثالثة إعدادي',
  'أولى ثانوي',
  'ثانية ثانوي',
  'ثالثة ثانوي',
];

function getYoutubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').trim();
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.includes('/embed/')) return url;
    }
  } catch {
    return null;
  }
  return null;
}

function getKindMeta(kind: ContentKind) {
  switch (kind) {
    case 'video':
      return { label: 'فيديو شرح', Icon: Play, cls: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/30' };
    case 'audio':
      return { label: 'صوتيات MP3', Icon: Headphones, cls: 'text-amber-300 bg-amber-500/15 border-amber-400/30' };
    case 'book':
      return { label: 'كتاب / مذكرة PDF', Icon: BookOpen, cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30' };
    case 'live':
      return { label: 'بث مباشر', Icon: Radio, cls: 'text-rose-300 bg-rose-500/15 border-rose-400/30' };
    default:
      return { label: 'شرح مع تصوير', Icon: Camera, cls: 'text-sky-300 bg-sky-500/15 border-sky-400/30' };
  }
}

export default function ExplorePage() {
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  const [items, setItems] = useState<PublicContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [kindFilter, setKindFilter] = useState<'all' | ContentKind>('all');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [previewItem, setPreviewItem] = useState<PublicContentItem | null>(null);

  useEffect(() => {
    let active = true;
    async function loadPublicCatalog() {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }
      try {
        const [setRes, cRes] = await Promise.all([
          supabase
            .from('teacher_settings')
            .select('teacher_name, subject, show_free_videos, show_paid_videos, show_live, show_books')
            .eq('id', 1)
            .maybeSingle(),
          supabase
            .from('contents')
            .select('id, kind, title, description, meta, file_url, is_paid, price, target_scope, target_id, is_live_now, created_at')
            .neq('target_scope', 'student')
            .order('created_at', { ascending: false }),
        ]);
        if (!active) return;
        if (setRes.data) setSettings({ ...DEFAULT_SETTINGS, ...setRes.data });
        if (cRes.data) setItems(cRes.data as PublicContentItem[]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPublicCatalog();
    return () => {
      active = false;
    };
  }, []);

  const visibleItems = useMemo(() => {
    return items.filter((c) => {
      if (c.kind === 'video' || c.kind === 'captured' || c.kind === 'audio') {
        if (!c.is_paid && !settings.show_free_videos) return false;
        if (c.is_paid && !settings.show_paid_videos) return false;
      }
      if (c.kind === 'live' && !settings.show_live) return false;
      if (c.kind === 'book' && !settings.show_books) return false;
      if (priceFilter === 'free' && c.is_paid) return false;
      if (priceFilter === 'paid' && !c.is_paid) return false;
      if (kindFilter !== 'all' && c.kind !== kindFilter) return false;
      if (gradeFilter !== 'all') {
        if (c.target_scope !== 'grade' || c.target_id !== gradeFilter) return false;
      }
      return true;
    });
  }, [items, settings, priceFilter, kindFilter, gradeFilter]);

  const freeCount = items.filter((i) => !i.is_paid).length;
  const paidCount = items.filter((i) => i.is_paid).length;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-20 glass-card rounded-none border-x-0 border-t-0">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-l from-indigo-600 to-blue-500 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm sm:text-base text-white truncate">
                {settings.teacher_name || 'منصة المتفوقين'}
              </h1>
              <p className="text-[11px] text-slate-300 truncate">
                {settings.subject ? `مادة ${settings.subject} — ` : ''}تصفح المحتوى المجاني بحرية
              </p>
            </div>
          </div>

          <Link
            href="/login?tab=student"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-white transition"
          >
            <LogIn className="w-4 h-4" />
            تسجيل الدخول
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6 space-y-6">
        <section className="glass-card rounded-3xl p-5 sm:p-7 bg-gradient-to-l from-indigo-700/35 to-emerald-700/20 border border-indigo-400/25">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-2xl font-extrabold text-white">
                تصفح الفيديوهات والكورسات المجانية بدون تسجيل دخول
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-2xl">
                شاهد الشروحات والمذكرات المجانية مباشرة. المحتوى المدفوع والامتحانات والرسائل الخاصة متاحة بعد تسجيل الدخول بحساب الطالب.
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 px-4 py-2.5 text-center">
                <div className="text-lg font-extrabold text-emerald-300">{freeCount}</div>
                <div className="text-[11px] text-emerald-100">مجاني للجميع</div>
              </div>
              <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 px-4 py-2.5 text-center">
                <div className="text-lg font-extrabold text-amber-300">{paidCount}</div>
                <div className="text-[11px] text-amber-100">مدفوع (بالحساب)</div>
              </div>
            </div>
          </div>
        </section>

        <section className="glass-card rounded-2xl p-4 flex flex-wrap items-center gap-2">
          <div className="flex gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-700/50">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'free', label: 'المجاني فقط' },
                { id: 'paid', label: 'المدفوع' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPriceFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  priceFilter === opt.id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | ContentKind)}
            className="rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2 text-xs font-bold text-slate-100 outline-none focus:border-indigo-400"
          >
            <option value="all">كل الأنواع</option>
            <option value="video">فيديو شرح</option>
            <option value="book">كتب ومذكرات PDF</option>
            <option value="audio">صوتيات MP3</option>
            <option value="captured">شرح مع تصوير</option>
            <option value="live">بث مباشر</option>
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="rounded-xl bg-slate-900/80 border border-slate-700/60 px-3 py-2 text-xs font-bold text-slate-100 outline-none focus:border-indigo-400"
          >
            <option value="all">كل الصفوف</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </section>

        {loading ? (
          <div className="glass-card rounded-2xl p-10 text-center text-sm text-slate-300">
            جاري تحميل المحتوى...
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="glass-card rounded-2xl p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-200">لا يوجد محتوى مطابق للتصفية الحالية.</p>
            <p className="text-xs text-slate-400">جرّب تغيير الفلتر أو العودة لاحقاً بعد إضافة دروس جديدة.</p>
          </div>
        ) : (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleItems.map((item) => {
              const { label, Icon, cls } = getKindMeta(item.kind);
              const isFree = !item.is_paid;
              return (
                <article key={item.id} className="glass-card rounded-2xl p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${cls}`}>
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                      </span>

                      {isFree ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1 text-[11px] font-extrabold text-emerald-300">
                          <Unlock className="w-3 h-3" />
                          مجاني
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-400/35 px-2.5 py-1 text-[11px] font-extrabold text-amber-300">
                          <Lock className="w-3 h-3" />
                          {Number(item.price) > 0 ? `${item.price} ج.م` : 'مدفوع'}
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="font-extrabold text-sm text-white leading-snug">{item.title}</h3>
                      {item.description && (
                        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed line-clamp-3">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
                      {item.target_scope === 'grade' && (
                        <span className="rounded-md bg-slate-800/80 px-2 py-0.5">{item.target_id}</span>
                      )}
                      {item.meta && <span className="rounded-md bg-slate-800/80 px-2 py-0.5">{item.meta}</span>}
                      {item.is_live_now && (
                        <span className="rounded-md bg-rose-500/20 text-rose-200 px-2 py-0.5 font-bold">
                          مباشر الآن
                        </span>
                      )}
                    </div>
                  </div>

                  {isFree ? (
                    item.file_url ? (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-500 text-white text-xs font-extrabold hover:opacity-95 transition flex items-center justify-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" />
                        فتح المحتوى المجاني
                      </button>
                    ) : (
                      <div className="w-full py-2.5 rounded-xl bg-slate-800/70 text-slate-400 text-xs font-bold text-center">
                        لا يوجد رابط مرفق بعد
                      </div>
                    )
                  ) : (
                    <Link
                      href="/login?tab=student"
                      className="w-full py-2.5 rounded-xl bg-gradient-to-l from-indigo-600 to-blue-500 text-white text-xs font-extrabold hover:opacity-95 transition flex items-center justify-center gap-1.5"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      سجّل دخول لفتح الكورس
                    </Link>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </main>

      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl glass-card rounded-3xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-700/60 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-white truncate">{previewItem.title}</h3>
                {previewItem.meta && <p className="text-[11px] text-slate-400">{previewItem.meta}</p>}
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {previewItem.file_url && (() => {
                const url = previewItem.file_url;
                const yt = getYoutubeEmbed(url);
                if (yt) {
                  return (
                    <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black">
                      <iframe
                        src={yt}
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        title={previewItem.title}
                      />
                    </div>
                  );
                }
                if (previewItem.kind === 'audio' || /\.(mp3|m4a|wav)(\?|$)/i.test(url)) {
                  return <audio src={url} controls className="w-full" />;
                }
                if (previewItem.kind === 'book' || /\.pdf(\?|$)/i.test(url)) {
                  return (
                    <div className="space-y-3">
                      <iframe src={url} className="w-full h-[60vh] rounded-2xl bg-white" title={previewItem.title} />
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300 hover:text-indigo-200"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        فتح الملف في نافذة جديدة
                      </a>
                    </div>
                  );
                }
                if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) {
                  return <video src={url} controls className="w-full max-h-[65vh] rounded-2xl bg-black" />;
                }
                return (
                  <div className="rounded-2xl bg-slate-900/70 border border-slate-700/60 p-6 text-center space-y-3">
                    <p className="text-xs text-slate-300">اضغط الزر بالأسفل لفتح المحتوى المجاني مباشرة:</p>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-xs font-extrabold text-white"
                    >
                      <ExternalLink className="w-4 h-4" />
                      فتح الرابط
                    </a>
                  </div>
                );
              })()}

              {previewItem.description && (
                <p className="text-xs text-slate-300 leading-relaxed">{previewItem.description}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
