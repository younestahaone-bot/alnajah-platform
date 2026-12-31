import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

function normalizeDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .trim();
}

function signSession(payload: Record<string, string>, secret: string): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const sessionSecret = process.env.SESSION_SECRET?.trim();

    if (!supabaseUrl || !serviceKey || !sessionSecret) {
      return NextResponse.json(
        { error: 'إعدادات الأمان على السيرفر غير مكتملة بعد.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const role = body?.role;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (role === 'teacher') {
      const pin = normalizeDigits(String(body?.pin || ''));
      if (!pin) {
        return NextResponse.json({ error: 'أدخل الرقم السري للمعلم.' }, { status: 400 });
      }
      const { data: settings, error } = await admin
        .from('teacher_settings')
        .select('platform_code')
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        return NextResponse.json({ error: `خطأ من قاعدة البيانات: ${error.message}` }, { status: 500 });
      }
      if (!settings) {
        return NextResponse.json({ error: 'لم يتم العثور على إعدادات المعلم (id=1).' }, { status: 404 });
      }
      if (normalizeDigits(String(settings.platform_code)) !== pin) {
        return NextResponse.json({ error: 'الرقم السري للمعلم غير صحيح.' }, { status: 401 });
      }

      const token = signSession(
        { role: 'teacher', exp: String(Date.now() + 1000 * 60 * 60 * 12) },
        sessionSecret
      );
      const res = NextResponse.json({ ok: true, role: 'teacher' });
      res.cookies.set('ha_session', token, {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 12,
      });
      return res;
    }

    if (role === 'student') {
      const phone = normalizeDigits(String(body?.phone || '')).replace(/\s+/g, '');
      const password = normalizeDigits(String(body?.password || ''));
      if (!phone || !password) {
        return NextResponse.json({ error: 'أدخل رقم الهاتف وكلمة المرور.' }, { status: 400 });
      }
      const { data: stu, error } = await admin
        .from('students')
        .select('id, name, phone, grade, group_id, password')
        .eq('phone', phone)
        .maybeSingle();

      if (error) {
        return NextResponse.json({ error: `خطأ من قاعدة البيانات: ${error.message}` }, { status: 500 });
      }
      if (!stu || normalizeDigits(String(stu.password)) !== password) {
        return NextResponse.json({ error: 'رقم الهاتف أو كلمة المرور غير صحيحة.' }, { status: 401 });
      }

      const token = signSession(
        { role: 'student', studentId: stu.id, exp: String(Date.now() + 1000 * 60 * 60 * 24 * 7) },
        sessionSecret
      );
      const res = NextResponse.json({
        ok: true,
        role: 'student',
        student: { id: stu.id, name: stu.name, phone: stu.phone, grade: stu.grade, group_id: stu.group_id },
      });
      res.cookies.set('ha_session', token, {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }

    return NextResponse.json({ error: 'نوع الدخول غير صحيح.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'حدث خطأ في السيرفر أثناء تسجيل الدخول.' }, { status: 500 });
  }
}
