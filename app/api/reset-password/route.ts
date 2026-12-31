import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function normalizeDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .trim();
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
      if (recoveryCode !== expectedRecovery) {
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

      if (!stu) {
        return NextResponse.json(
          { error: 'رقم الهاتف غير مسجل على المنصة.' },
          { status: 404 }
        );
      }

      await admin.from('direct_messages').insert({
        student_id: stu.id,
        sender: 'student',
        body: `طلب إعادة تعيين الرقم السري للطالب "${stu.name}" (${stu.phone}). يرجى تغيير كلمة المرور من تبويب (المجموعات والطلاب) وإبلاغ الطالب.`,
      });

      return NextResponse.json({
        ok: true,
        message: 'تم إرسال طلبك للمعلم في صندوق الرسائل! سيتواصل معك بالرقم السري الجديد قريباً.',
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
