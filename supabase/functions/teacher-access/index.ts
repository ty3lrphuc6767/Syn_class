// OPTIFINE QUANTUESE — Đăng ký / xác minh giáo viên qua máy chủ
// verify_jwt=false chỉ cho phép REGISTER bằng mã mời 128-bit; VERIFY kiểm tra JWT riêng.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}
function adminClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Máy chủ thiếu cấu hình Supabase.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}
function sameSecret(a: string, b: string) {
  // So sánh độ dài cố định, tránh so sánh chuỗi thô trong nhánh verify.
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function validSessionId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 12000) return json({ error: 'Dữ liệu quá lớn.' }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('invalid');
  } catch { return json({ error: 'Yêu cầu không hợp lệ.' }, 400); }
  const action = String(body.action || '');
  const admin = adminClient();

  if (action === 'register') {
    const username = String(body.username || '').trim().toLowerCase();
    const fullName = String(body.name || '').trim();
    const password = String(body.password || '');
    const code = String(body.teacherCode || '').trim().toUpperCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return json({ error: 'Tên đăng nhập cần 3–30 ký tự không dấu.' }, 400);
    if (fullName.length < 2 || fullName.length > 100) return json({ error: 'Họ tên chưa hợp lệ (2–100 ký tự).' }, 400);
    if (password.length < 8 || password.length > 128) return json({ error: 'Mật khẩu phải từ 8 đến 128 ký tự.' }, 400);
    if (!/^NL-GV-(?:[A-F0-9]{4}-){7}[A-F0-9]{4}$/.test(code)) {
      return json({ error: 'Mã đăng ký không hợp lệ hoặc đã hết hạn.' }, 403);
    }
    const codeHash = await sha256(code);
    const { data: invite, error: inviteError } = await admin.from('teacher_registration_codes')
      .select('id,subject,classes,expires_at,used_at,revoked_at')
      .eq('code_hash', codeHash).maybeSingle();
    if (inviteError) return json({ error: 'Không kiểm tra được mã đăng ký.' }, 500);
    if (!invite || invite.used_at || invite.revoked_at || Date.parse(invite.expires_at) <= Date.now()) {
      return json({ error: 'Mã đăng ký đã dùng, bị thu hồi hoặc hết hạn.' }, 403);
    }
    const { data: existing, error: existingError } = await admin.from('profiles')
      .select('id').eq('username', username).maybeSingle();
    if (existingError) return json({ error: 'Không kiểm tra được tên đăng nhập.' }, 500);
    if (existing) return json({ error: 'Tên đăng nhập này đã tồn tại.' }, 409);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: `${username}@novalearn.school`, password, email_confirm: true,
      user_metadata: { username, full_name: fullName },
    });
    if (createError || !created.user) return json({ error: createError?.message || 'Không tạo được tài khoản.' }, 400);

    let claimed = false;
    try {
      // UPDATE có điều kiện đảm bảo mã chỉ tiêu thụ một lần trong tranh chấp đa thiết bị.
      const { data: used, error: consumeError } = await admin.from('teacher_registration_codes')
        .update({ used_by: created.user.id, used_at: new Date().toISOString() })
        .eq('id', invite.id).is('used_at', null).is('revoked_at', null)
        .gt('expires_at', new Date().toISOString()).select('id').maybeSingle();
      if (consumeError) throw consumeError;
      if (!used) throw new Error('Mã vừa được dùng hoặc thu hồi trên thiết bị khác.');
      claimed = true;
      const { error: profileError } = await admin.from('profiles').update({
        username, full_name: fullName, role: 'teacher', teacher_code: code,
        subject: invite.subject, classes: invite.classes, class_name: null,
      }).eq('id', created.user.id);
      if (profileError) throw profileError;
      return json({ ok: true, username });
    } catch (err) {
      if (claimed) {
        const { error: rollbackError } = await admin.from('teacher_registration_codes')
          .update({ used_by: null, used_at: null })
          .eq('id', invite.id).eq('used_by', created.user.id);
        if (rollbackError) console.error('Cannot rollback invitation', invite.id);
      }
      const { error: deleteError } = await admin.auth.admin.deleteUser(created.user.id);
      if (deleteError) console.error('Cannot cleanup registration', created.user.id);
      return json({ error: err instanceof Error ? err.message : 'Không thể hoàn tất đăng ký.' }, 409);
    }
  }

  if (action === 'verify') {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !/^Bearer\s+\S+/i.test(authHeader)) return json({ error: 'Thiếu phiên đăng nhập.' }, 401);
    const anon = Deno.env.get('SUPABASE_ANON_KEY');
    const url = Deno.env.get('SUPABASE_URL');
    if (!anon || !url) return json({ error: 'Máy chủ thiếu cấu hình xác thực.' }, 500);
    const caller = createClient(url, anon, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: who, error: authError } = await caller.auth.getUser();
    if (authError || !who.user) return json({ error: 'Phiên đăng nhập không hợp lệ.' }, 401);
    const { data: profile, error: readError } = await admin.from('profiles')
      .select('role,teacher_code').eq('id', who.user.id).maybeSingle();
    if (readError || profile?.role !== 'teacher') return json({ error: 'Tài khoản không phải giáo viên.' }, 403);
    const code = String(body.teacherCode || '').trim().toUpperCase();
    if (!code || !profile.teacher_code ||
        !sameSecret(await sha256(code), await sha256(String(profile.teacher_code).toUpperCase()))) {
      return json({ error: 'Mã giáo viên chưa chính xác.' }, 403);
    }
    const token = authHeader.replace(/^Bearer\s+/i, '');
    let sessionId = '';
    try {
      // JWT đã được xác minh bởi auth.getUser; chỉ đọc claim session_id sau bước đó.
      const middle = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const claims = JSON.parse(atob(middle.padEnd(Math.ceil(middle.length / 4) * 4, '=')));
      sessionId = String(claims.session_id || '');
      if (!validSessionId(sessionId)) throw Error('session_id invalid');
    } catch { return json({ error: 'Phiên đăng nhập không hợp lệ.' }, 401); }
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error: saveError } = await admin.from('teacher_verified_sessions').upsert({
      session_id: sessionId, user_id: who.user.id,
      verified_at: new Date().toISOString(), expires_at: expiresAt,
    }, { onConflict: 'session_id' });
    if (saveError) return json({ error: 'Không lưu được xác minh phiên giáo viên.' }, 500);
    return json({ ok: true, expiresAt });
  }

  return json({ error: 'Hành động không được hỗ trợ.' }, 400);
});
