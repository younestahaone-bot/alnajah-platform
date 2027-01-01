import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyToken(token: string, secret: string): Promise<{ role?: string; exp?: string } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const mac = await crypto.subtle.sign('HMAC', key, enc.encode(data));
    const expected = uint8ArrayToBase64Url(new Uint8Array(mac));
    if (!constantTimeEqual(sig, expected)) return null;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(data)));
    if (payload?.exp && Number(payload.exp) < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isTeacher = pathname.startsWith('/teacher');
  const isStudent = pathname.startsWith('/student');
  if (!isTeacher && !isStudent) return NextResponse.next();

  const secret = process.env.SESSION_SECRET?.trim();
  const token = req.cookies.get('ha_session')?.value;
  if (!secret || !token) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  const payload = await verifyToken(token, secret);
  if (!payload?.role) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  if (isTeacher && payload.role !== 'teacher') {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  if (isStudent && payload.role !== 'student' && payload.role !== 'teacher') {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/teacher/:path*', '/student/:path*'],
};
