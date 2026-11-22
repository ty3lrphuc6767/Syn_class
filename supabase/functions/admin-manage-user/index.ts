// OPTIFINE QUANTUESE — Admin Edge Function
// Máy chủ xác nhận role=admin từ Supabase Auth + profiles, không tin role trong body.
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

const validUsername = (x: string) => /^[a-z0-9._-]{3,30}$/.test(x);
const isUuid = (x: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const isClass = (x: string) => /^[0-9]{1,2}\/[0-9]{1,2}$/.test(x);
const cleanClasses = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.map(String))].slice(0, 20) : [];
const text = (value: unknown) => String(value ?? '').trim();

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Thiếu phiên đăng nhập.' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !secret) return json({ error: 'Máy chủ chưa có cấu hình Supabase.' }, 500);

  const caller = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: identity, error: authError } = await caller.auth.getUser();
  if (authError || !identity.user) return json({ error: 'Phiên đăng nhập không hợp lệ.' }, 401);
  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('role').eq('id', identity.user.id).maybeSingle();
  if (profileError || profile?.role !== 'admin') {
    return json({ error: 'Chỉ quản trị viên mới được quản lý tài khoản.' }, 403);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 12000) return json({ error: 'Yêu cầu quá lớn.' }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('invalid');
  } catch { return json({ error: 'Dữ liệu gửi lên không hợp lệ.' }, 400); }
  const action = text(body.action);

  if (action === 'create-invite') {
    const label = text(body.label).slice(0, 100);
    const subject = text(body.subject).slice(0, 80);
    const classes = cleanClasses(body.classes);
    const validDays = Number(body.validDays ?? 7);
    if (!label || !subject || !classes.length || classes.some(c => !isClass(c))) {
      return json({ error: 'Họ tên/ghi chú, môn học hoặc lớp phụ trách chưa hợp lệ.' }, 400);
    }
    if (!Number.isInteger(validDays) || validDays < 1 || validDays > 30) {
      return json({ error: 'Mã có hiệu lực từ 1 đến 30 ngày.' }, 400);
    }
    const random = crypto.getRandomValues(new Uint8Array(16));
    const hex = Array.from(random, v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    const code = `NL-GV-${hex.match(/.{1,4}/g)!.join('-')}`;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
    const codeHash = Array.from(new Uint8Array(digest), v => v.toString(16).padStart(2, '0')).join('');
    const expiresAt = new Date(Date.now() + validDays * 86400000).toISOString();
    const { error } = await admin.from('teacher_registration_codes').insert({
      code_hash: codeHash, code_hint: code.slice(-4), label, subject, classes,
      issued_by: identity.user.id, expires_at: expiresAt,
    });
    if (error) return json({ error: `Không thể cấp mã: ${error.message}` }, 400);
    return json({ ok: true, code, expiresAt });
  }

  if (action === 'revoke-invite') {
    const inviteId = text(body.inviteId);
    if (!isUuid(inviteId)) return json({ error: 'Mã yêu cầu không hợp lệ.' }, 400);
    const { data: revoked, error } = await admin.from('teacher_registration_codes')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', inviteId).is('used_at', null).is('revoked_at', null)
      .select('id').maybeSingle();
    if (error) return json({ error: `Không thu hồi được mã: ${error.message}` }, 400);
    if (!revoked) return json({ error: 'Mã đã được dùng, thu hồi hoặc không còn tồn tại.' }, 409);
    return json({ ok: true });
  }

  if (action === 'create') {
    const username = text(body.username).toLowerCase();
    const fullName = text(body.name);
    const role = text(body.role);
    const password = String(body.password ?? '');
    const className = text(body.className);
    const teacherCode = text(body.teacherCode).toUpperCase() || null;
    const subject = text(body.subject) || null;
    const classes = cleanClasses(body.classes);
    if (!validUsername(username)) return json({ error: 'Tên đăng nhập cần 3–30 ký tự không dấu.' }, 400);
    if (fullName.length < 2 || fullName.length > 100) return json({ error: 'Họ tên cần từ 2 đến 100 ký tự.' }, 400);
    if (!['teacher','student'].includes(role)) return json({ error: 'Vai trò không hợp lệ.' }, 400);
    if (password.length < 8 || password.length > 128) return json({ error: 'Mật khẩu phải từ 8 đến 128 ký tự.' }, 400);
    if (role === 'teacher' && (!teacherCode || !classes.length || classes.some(c=>!isClass(c)))) {
      return json({ error: 'Giáo viên cần mã riêng và ít nhất một lớp hợp lệ.' }, 400);
    }
    if (role === 'student' && !isClass(className)) return json({ error: 'Chọn lớp học hợp lệ.' }, 400);
    const { data: existing, error: existingError } = await admin.from('profiles')
      .select('id').eq('username', username).maybeSingle();
    if (existingError) return json({ error: existingError.message }, 400);
    if (existing) return json({ error: 'Tên đăng nhập đã được sử dụng.' }, 409);
    if (teacherCode) {
      const { data: same } = await admin.from('profiles').select('id').eq('teacher_code', teacherCode).maybeSingle();
      if (same) return json({ error: 'Mã giáo viên đã được sử dụng.' }, 409);
    }
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: `${username}@novalearn.school`, password, email_confirm: true,
      user_metadata: { username, full_name: fullName },
    });
    if (createError || !created.user) return json({ error: createError?.message || 'Không tạo được tài khoản.' }, 400);
    const { error: writeError } = await admin.from('profiles').upsert({
      id: created.user.id, username, full_name: fullName, role,
      class_name: role === 'student' ? className : null,
      teacher_code: role === 'teacher' ? teacherCode : null,
      subject: role === 'teacher' ? subject : null,
      classes: role === 'teacher' ? classes : [],
    }, { onConflict: 'id' });
    if (writeError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: `Không lưu được hồ sơ: ${writeError.message}` }, 400);
    }
    return json({ ok: true, userId: created.user.id });
  }

  if (action === 'update') {
    const userId = text(body.userId);
    const username = text(body.username).toLowerCase();
    const fullName = text(body.name);
    const password = String(body.password ?? '');
    const role = text(body.role);
    const className = text(body.className);
    const teacherCode = text(body.teacherCode).toUpperCase() || null;
    const subject = text(body.subject) || null;
    const classes = cleanClasses(body.classes);
    if (!isUuid(userId)) return json({ error: 'Thiếu mã tài khoản hợp lệ.' }, 400);
    const { data: oldProfile, error: oldError } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (oldError || !oldProfile) return json({ error: 'Không tìm thấy tài khoản.' }, 404);
    if (oldProfile.role !== role) return json({ error: 'Không cho phép đổi vai trò của tài khoản hiện có.' }, 400);
    if (!validUsername(username) || fullName.length < 2 || fullName.length > 100) return json({ error: 'Họ tên hoặc tên đăng nhập không hợp lệ.' }, 400);
    if (password && (password.length < 8 || password.length > 128)) return json({ error: 'Mật khẩu mới phải từ 8 đến 128 ký tự.' }, 400);
    if (role === 'teacher' && (!teacherCode || !classes.length || classes.some(c=>!isClass(c)))) {
      return json({ error: 'Thiếu mã hoặc lớp phụ trách của giáo viên.' }, 400);
    }
    if (role === 'student' && !isClass(className)) return json({ error: 'Lớp học không hợp lệ.' }, 400);
    const { data: sameUsername } = await admin.from('profiles')
      .select('id').eq('username', username).neq('id', userId).maybeSingle();
    if (sameUsername) return json({ error: 'Tên đăng nhập này đã được sử dụng.' }, 409);
    if (teacherCode) {
      const { data: sameCode } = await admin.from('profiles')
        .select('id').eq('teacher_code', teacherCode).neq('id', userId).maybeSingle();
      if (sameCode) return json({ error: 'Mã giáo viên này đã được sử dụng.' }, 409);
    }
    const authUpdate: { email?: string; email_confirm?: boolean; password?: string } = {};
    if (oldProfile.username !== username) {
      authUpdate.email = `${username}@novalearn.school`;
      authUpdate.email_confirm = true;
    }
    if (password) authUpdate.password = password;
    if (Object.keys(authUpdate).length) {
      const { error } = await admin.auth.admin.updateUserById(userId, authUpdate);
      if (error) return json({ error: error.message }, 400);
    }
    const { error: writeError } = await admin.from('profiles').update({
      username, full_name: fullName,
      class_name: role === 'student' ? className : null,
      teacher_code: role === 'teacher' ? teacherCode : null,
      subject: role === 'teacher' ? subject : null,
      classes: role === 'teacher' ? classes : [],
    }).eq('id', userId);
    if (writeError) return json({ error: writeError.message + ' (Kiểm tra lại email Auth nếu vừa đổi tên đăng nhập.)' }, 400);
    return json({ ok: true });
  }

  if (action === 'delete') {
    const userId = text(body.userId);
    if (!isUuid(userId)) return json({ error: 'Mã tài khoản không hợp lệ.' }, 400);
    if (userId === identity.user.id) return json({ error: 'Không thể tự xóa tài khoản Admin đang đăng nhập.' }, 400);
    const { data: target, error: findError } = await admin.from('profiles')
      .select('role').eq('id', userId).maybeSingle();
    if (findError || !target) return json({ error: 'Không tìm thấy tài khoản.' }, 404);
    if (target.role === 'admin') return json({ error: 'Không thể xóa tài khoản Admin từ giao diện này.' }, 403);
    // Chặn xóa khi còn dữ liệu học tập. Không phụ thuộc vào việc frontend đã lọc đủ hay chưa.
    const relations = [
      ['schedules', 'teacher_id'], ['assignments', 'teacher_id'],
      ['submissions', 'student_id'], ['group_activity_members', 'student_id'],
      ['group_activities', 'created_by'], ['lucky_quiz_sessions', 'selected_student_id'],
      ['lucky_quiz_sessions', 'created_by'], ['lucky_quiz_attempts', 'student_id'],
      ['class_forum_posts', 'author_id'], ['student_behavior_logs', 'student_id'],
    ] as const;
    for (const [table, field] of relations) {
      const { data, error } = await admin.from(table).select(field).eq(field, userId).limit(1);
      // Không cho phép xóa khi không xác định được quan hệ phụ thuộc.
      if (error) return json({ error: `Không thể kiểm tra dữ liệu liên quan ở ${table}: ${error.message}` }, 409);
      if (data?.length) return json({ error: `Tài khoản còn dữ liệu tại ${table}; không được xóa trực tiếp.` }, 409);
    }
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) return json({ error: deleteError.message }, 400);
    return json({ ok: true });
  }

  return json({ error: 'Hành động không được hỗ trợ.' }, 400);
});
