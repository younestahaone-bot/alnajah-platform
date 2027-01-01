import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { normalizeDigits } from '@/lib/normalizeDigits';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json(
        { error: 'إعدادات السيرفر غير مكتملة بعد.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const role = body?.role;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (role === 'teacher') {
      const expectedRecovery = normalizeDigits(process.env.TEACHER_RECOVERY_CODE?.trim() || '');
      if (!expectedRecovery) {
        return NextResponse.json(
          {
            error:
              'لم يتم تعيين كود الاسترداد (TEACHER_RECOVERY_CODE) في إعدادات Vercel بعد. أضفه كـ Secret ثم اعمل Redeploy.',
          },
          { status: 500 }
        );
      }

      const recoveryCode = normalizeDigits(String(body?.recoveryCode || ''));
      const newPin = normalizeDigits(String(body?.newPin || ''));

      if (!recoveryCode || !newPin) {
        return NextResponse.json(
          { error: 'أدخل كود/إجابة الاسترداد والرقم السري الجديد.' },
          { status: 400 }
        );
      }
      if (newPin.length < 4) {
        return NextResponse.json(
          { error: 'الرقم السري الجديد يجب أن يكون 4 خانات على الأقل.' },
          { status: 400 }
        );
      }
      if (!safeEqual(recoveryCode, expectedRecovery)) {
        return NextResponse.json(
          { error: 'كود / إجابة الاسترداد غير صحيحة.' },
          { status: 401 }
        );
      }

      const { error } = await admin
        .from('teacher_settings')
        .update({ platform_code: newPin, updated_at: new Date().toISOString() })
        .eq('id', 1);

      if (error) {
        return NextResponse.json(
          { error: `تعذر تحديث الرقم السري: ${error.message}` },
          { status: 500 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: 'تم تعيين الرقم السري الجديد بنجاح! يمكنك الآن تسجيل الدخول به.',
      });
    }

    if (role === 'student') {
      const phone = normalizeDigits(String(body?.phone || '')).replace(/\s+/g, '');
      if (!phone) {
        return NextResponse.json(
          { error: 'أدخل رقم الهاتف المسجل أولاً.' },
          { status: 400 }
        );
      }

      const { data: stu, error } = await admin
        .from('students')
        .select('id, name, phone')
        .eq('phone', phone)
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { error: `خطأ من قاعدة البيانات: ${error.message}` },
          { status: 500 }
        );
      }

      // منع كشف ما إذا كان رقم الهاتف مسجلاً أم لا (Phone Enumeration)
      if (stu) {
        await admin.from('direct_messages').insert({
          student_id: stu.id,
          sender: 'student',
          body: `طلب إعادة تعيين الرقم السري للطالب "${stu.name}" (${stu.phone}). يرجى تغيير كلمة المرور من تبويب (المجموعات والطلاب) وإبلاغ الطالب.`,
        });
      }

      return NextResponse.json({
        ok: true,
        message: 'إذا كان رقم الهاتف مسجلاً لدينا، فقد تم إرسال طلبك للمعلم في صندوق الرسائل وسيتواصل معك قريباً.',
      });
    }

    return NextResponse.json({ error: 'طلب غير صحيح.' }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: 'حدث خطأ في السيرفر أثناء إعادة التعيين.' },
      { status: 500 }
    );
  }
}
