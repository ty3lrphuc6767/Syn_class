'use strict';

(function () {
  const config = window.NOVALEARN_CONFIG || {};
  const url = String(config.supabaseUrl || '').trim();
  const anonKey = String(config.supabaseAnonKey || '').trim();
  const configured = Boolean(
    window.supabase &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) &&
    anonKey &&
    !/YOUR_|PLACEHOLDER|PASTE_/i.test(anonKey)
  );
  // SynClass: moi tab co phien dang nhap rieng.
  // Tab ID duoc giu khi tai lai trang.
  const tabStorage = window.sessionStorage;
  const tabIdStorageKey = 'synclass.auth.tab.id.v1';

  let tabId = tabStorage.getItem(tabIdStorageKey);

  if (!tabId) {
    tabId = window.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    tabStorage.setItem(tabIdStorageKey, tabId);
  }

  const client = configured ? window.supabase.createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: tabStorage,
      storageKey: `synclass.auth.session.${tabId}`
    }
  }) : null;

  function fail(error, fallback) {
    if (!error) return new Error(fallback || 'Đã xảy ra lỗi không xác định.');
    const message = error.message || error.error_description || fallback || 'Đã xảy ra lỗi không xác định.';
    return new Error(message);
  }
  function ensureClient() {
    if (!configured || !client) throw new Error('Chưa cấu hình Supabase. Mở file supabase-config.js và điền Project URL cùng anon key.');
    return client;
  }
  function usernameEmail(username) {
    const clean = String(username || '').trim().toLowerCase();
    return `${clean}@novalearn.school`;
  }
  function mapProfile(row) {
    return {
      id: row.id,
      name: row.full_name || row.username || 'Người dùng SynClass',
      username: row.username || String(row.id || '').slice(0, 8),
      role: row.role || 'student',
      className: row.class_name || '',
      teacherCode: row.teacher_code || '',
      subject: row.subject || '',
      classes: Array.isArray(row.classes) ? row.classes : [],
conductScore: Number(row.conduct_score ?? 100),
createdAt: row.created_at || new Date().toISOString()
    };
  }
  function mapSchedule(row) {
    return {
      id: row.id, day: Number(row.day), period: Number(row.period),
      start: String(row.start_time || '').slice(0, 5), end: String(row.end_time || '').slice(0, 5),
      subject: row.subject, teacherId: row.teacher_id, teacherName: row.teacher_name || '',
      className: row.class_name, room: row.room || '', note: row.note || ''
    };
  }
  function mapAssignment(row) {
    return {
      id: row.id, title: row.title, subject: row.subject, teacherId: row.teacher_id,
      teacherName: row.teacher_name || '', className: row.class_name,
      description: row.description || '', dueAt: row.due_at, maxScore: Number(row.max_score || 10),
      materials: Array.isArray(row.materials) ? row.materials : [],
      createdAt: row.created_at || new Date().toISOString()
    };
  }
  function mapSubmission(row, signedUrl = '') {
    return {
      id: row.id, assignmentId: row.assignment_id, studentId: row.student_id,
      studentName: row.student_name || 'Học sinh', answer: row.answer || '',
      attachmentName: row.attachment_name || '', attachmentPath: row.attachment_path || '',
      attachmentDataUrl: signedUrl, submittedAt: row.submitted_at,
      score: row.score === null || row.score === undefined ? null : Number(row.score),
      feedback: row.feedback || '', gradedAt: row.graded_at || null
    };
  }
  function toScheduleRow(item) {
    return {
      id: item.id, day: Number(item.day), period: Number(item.period),
      start_time: item.start, end_time: item.end, subject: item.subject,
      teacher_id: item.teacherId, teacher_name: item.teacherName,
      class_name: item.className, room: item.room || '', note: item.note || ''
    };
  }
  function toAssignmentRow(item) {
    return {
      id: item.id, title: item.title, subject: item.subject,
      teacher_id: item.teacherId, teacher_name: item.teacherName,
      class_name: item.className, description: item.description || '',
      due_at: item.dueAt, max_score: Number(item.maxScore || 10),
      materials: Array.isArray(item.materials) ? item.materials : []
    };
  }
  async function loadData() {
    const sb = ensureClient();
    const auth = await sb.auth.getUser();
    if (auth.error || !auth.data.user) throw fail(auth.error, 'Phiên đăng nhập đã hết hạn.');
    const [profilesRes, schedulesRes, assignmentsRes, submissionsRes] = await Promise.all([
      sb.from('profiles').select('*').order('created_at', { ascending: true }),
      sb.from('schedules').select('*').order('day', { ascending: true }).order('period', { ascending: true }),
      sb.from('assignments').select('*').order('created_at', { ascending: false }),
      sb.from('submissions').select('*').order('submitted_at', { ascending: false })
    ]);
    for (const result of [profilesRes, schedulesRes, assignmentsRes, submissionsRes]) {
      if (result.error) throw fail(result.error, 'Không tải được dữ liệu từ Supabase.');
    }
    const profiles = (profilesRes.data || []).map(mapProfile);
    const user = profiles.find(profile => profile.id === auth.data.user.id);
    if (!user) throw new Error('Tài khoản đã đăng nhập nhưng chưa có hồ sơ trong bảng profiles. Kiểm tra trigger SQL và bước tạo tài khoản quản trị.');

    const rawSubmissions = submissionsRes.data || [];
    const submissions = await Promise.all(rawSubmissions.map(async row => {
      let signedUrl = '';
      if (row.attachment_path) {
        const { data, error } = await sb.storage.from('assignment-files').createSignedUrl(row.attachment_path, 3600);
        if (!error && data?.signedUrl) signedUrl = data.signedUrl;
      }
      return mapSubmission(row, signedUrl);
    }));
    return {
      user,
      db: {
        users: profiles,
        schedules: (schedulesRes.data || []).map(mapSchedule),
        assignments: (assignmentsRes.data || []).map(mapAssignment),
        submissions
      }
    };
  }
  async function signIn(username, password) {
    const sb = ensureClient();
    const normalized = String(username || '').trim().toLowerCase();
    // Tương thích hồ sơ Admin cũ: profile.username có thể đổi thành sinhphuc
    // nhưng Supabase Auth vẫn giữ email admin@novalearn.school.
    const emails = [usernameEmail(normalized)];
    if (normalized === 'sinhphuc') emails.push('admin@novalearn.school');
    let previousError = null;
    for (const email of [...new Set(emails)]) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (!error && data?.user) return data.user;
      previousError = error;
      // Không thử bí danh thứ hai nếu máy chủ trả về lỗi mạng/hạn chế truy cập.
      if (error && !/invalid login credentials|invalid credentials/i.test(error.message || '')) {
        throw fail(error, 'Đăng nhập không thành công.');
      }
    }
    throw fail(previousError, 'Tên đăng nhập hoặc mật khẩu không đúng.');
  }
  async function getCurrentProfile() {
    const sb = ensureClient();
    const auth = await sb.auth.getUser();
    if (auth.error || !auth.data.user) throw fail(auth.error, 'Phiên đăng nhập đã hết hạn.');
    const { data, error } = await sb.from('profiles').select('*').eq('id', auth.data.user.id).single();
    if (error) throw fail(error, 'Không đọc được hồ sơ người dùng.');
    return mapProfile(data);
  }
  async function verifyTeacherCode(teacherCode) {
    const sb = ensureClient();
    const { data, error } = await sb.functions.invoke('teacher-access', { body: { action: 'verify', teacherCode } });
    if (error) {
      let detail = data?.error || error.message;
      if (error.context && typeof error.context.json === 'function') {
        try { const body = await error.context.json(); if (body?.error) detail = body.error; } catch (_) {}
      }
      throw new Error(detail || 'Không xác minh được mã giáo viên.');
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }
  async function registerTeacher(payload) {
    const sb=ensureClient();
    const {data,error}=await sb.functions.invoke('teacher-access', {body:{action:'register',...payload}});
    if(error){
      let detail=data?.error||error.message;
      if(error.context?.json){try{const content=await error.context.json();detail=content?.error||detail;}catch(_){}}
      throw new Error(detail||'Không đăng ký được tài khoản giáo viên.');
    }
    if(data?.error)throw new Error(data.error);
    return data;
  }
  async function listTeacherInvites(){
    const sb=ensureClient();
    const {data,error}=await sb.from('teacher_registration_codes').select('id,label,subject,classes,code_hint,expires_at,used_at,revoked_at,issued_at').order('issued_at',{ascending:false});
    if(error)throw fail(error,'Không tải được mã giáo viên.');
    return data||[];
  }
  async function updateOwnProfile(name) {
    const sb = ensureClient();
    const clean = String(name || '').trim().replace(/\s+/g, ' ');

    const { data, error } = await sb.rpc(
      'synclass_update_own_full_name',
      { p_full_name: clean }
    );

    if (error) {
      if (
        error.code === 'PGRST202' ||
        /Could not find the function|schema cache/i.test(error.message || '')
      ) {
        throw new Error(
          'Chưa thiết lập chức năng chỉnh hồ sơ. Hãy chạy SQL trên Supabase.'
        );
      }

      throw fail(error, 'Không thể cập nhật tên hồ sơ.');
    }

    return String(data || clean);
  }

  async function changeOwnPassword(password) {
    const sb = ensureClient();

    const { error } = await sb.auth.updateUser({
      password
    });

    if (error) {
      throw fail(error, 'Không thể đổi mật khẩu.');
    }
  }
  async function signOut() {
    const sb = ensureClient();

    const { data: authState } = await sb.auth.getSession();

    if (!authState?.session) {
      return { localOnly: true };
    }

    try {
      let timer;

      try {
        const result = await Promise.race([
          sb.rpc('clear_teacher_verification'),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Teacher verification timeout')),
              2500
            );
          })
        ]);

        if (result?.error) {
          console.warn('SynClass: teacher verification cleanup skipped', result.error);
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      console.warn('SynClass: verification cleanup skipped', error);
    }

    const { error } = await sb.auth.signOut();

    if (!error) return { localOnly: false };

    const fallback = await sb.auth.signOut({
      scope: 'local'
    });

    if (fallback.error) {
      throw fail(
        fallback.error,
        'Không thể đăng xuất khỏi thiết bị này.'
      );
    }

    return { localOnly: true };
  }
  async function syncCollection(table, previous, current) {
    const sb = ensureClient();
    const mapRow = table === 'schedules' ? toScheduleRow : toAssignmentRow;
    const before = new Map((previous || []).map(item => [item.id, item]));
    const after = new Map((current || []).map(item => [item.id, item]));
    const changed = [...after.values()].filter(item => {
      const old = before.get(item.id);
      return !old || JSON.stringify(mapRow(old)) !== JSON.stringify(mapRow(item));
    });
    const removed = [...before.keys()].filter(id => !after.has(id));
    if (changed.length) {
      const { error } = await sb.from(table).upsert(changed.map(mapRow), { onConflict: 'id' });
      if (error) throw fail(error, `Không lưu được dữ liệu ${table} lên Supabase.`);
    }
    if (removed.length) {
      const { error } = await sb.from(table).delete().in('id', removed);
      if (error) throw fail(error, `Không xóa được dữ liệu ${table} trên Supabase.`);
    }
  }
  async function manageUser(payload) {
    const sb = ensureClient();

    const { data: identity, error: authError } =
      await sb.auth.getUser();

    if (authError || !identity?.user) {
      throw new Error(
        'Phiên đăng nhập đã hết hạn. Đăng nhập lại trong tab này.'
      );
    }

    const { data: authState, error: sessionError } =
      await sb.auth.getSession();

    if (sessionError || !authState?.session?.access_token) {
      throw new Error(
        'Không tìm thấy phiên đăng nhập. Hãy đăng nhập lại.'
      );
    }

    const { data, error } = await sb.functions.invoke(
      'admin-manage-user',
      {
        body: payload,
        headers: {
          Authorization: `Bearer ${authState.session.access_token}`
        }
      }
    );
    if (error) {
      let detail = data?.error || error.message;
      if (error.context && typeof error.context.json === 'function') {
        try { const body = await error.context.json(); if (body?.error) detail = body.error; } catch (_) {}
      }
      throw new Error(detail || 'Không thể quản lý tài khoản. Kiểm tra Edge Function admin-manage-user.');
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }
  const materialMime = {
    pdf:'application/pdf', txt:'text/plain', csv:'text/csv',
    doc:'application/msword', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls:'application/vnd.ms-excel', xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt:'application/vnd.ms-powerpoint', pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg'
  };
  function materialExtension(file) {
    return String(file?.name || '').split('.').pop().toLowerCase();
  }
  async function uploadAssignmentMaterial(file, assignmentId, uploaderId) {
    const sb = ensureClient();
    const ext = materialExtension(file);
    if (!materialMime[ext] || !file.size || file.size > 8*1024*1024) throw new Error('Tệp không hợp lệ hoặc vượt quá 8 MB.');
    const unique = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const path = `${assignmentId}/${uploaderId}/${unique}.${ext}`;
    const { error } = await sb.storage.from('assignment-materials').upload(path, file, {
      upsert: false, contentType: materialMime[ext], cacheControl: '3600'
    });
    if (error) throw fail(error, 'Không tải được tài liệu bài tập lên Supabase.');
    return {path, name: String(file.name).slice(0, 180), size: file.size, type: materialMime[ext]};
  }
  async function downloadAssignmentMaterial(path) {
    const {data, error} = await ensureClient().storage.from('assignment-materials').download(path);
    if (error || !data) throw fail(error, 'Không đọc được tài liệu. Kiểm tra quyền lớp học.');
    return data;
  }
  async function removeAssignmentMaterial(path) {
    const {error} = await ensureClient().storage.from('assignment-materials').remove([path]);
    if (error) throw fail(error, 'Không gỡ được tệp cũ.');
  }

  async function uploadAttachment(file, assignmentId, studentId) {
    const sb = ensureClient();
    const safeName = String(file.name || 'bai-nop').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-90) || 'bai-nop';
    const path = `${assignmentId}/${studentId}/${Date.now()}_${safeName}`;
    const { error } = await sb.storage.from('assignment-files').upload(path, file, {
      upsert: false, contentType: materialMime[materialExtension(file)] || file.type || 'application/octet-stream', cacheControl: '3600'
    });
    if (error) throw fail(error, 'Không tải được tệp lên Supabase Storage.');
    return path;
  }
  async function submitAssignment(assignmentId, answer, attachmentPath, attachmentName) {
    const sb = ensureClient();
    const { error } = await sb.rpc('submit_assignment', {
      p_assignment_id: assignmentId,
      p_answer: answer,
      p_attachment_path: attachmentPath || null,
      p_attachment_name: attachmentName || null
    });
    if (error) throw fail(error, 'Không thể nộp bài.');
  }
  async function gradeSubmission(submissionId, score, feedback) {
    const sb = ensureClient();
    const { error } = await sb.rpc('grade_submission', {
      p_submission_id: submissionId,
      p_score: Number(score),
      p_feedback: feedback || ''
    });
    if (error) throw fail(error, 'Không thể lưu điểm.');
  }
  async function removeAttachment(path) {
    if (!path || !client) return;
    const { error } = await client.storage.from('assignment-files').remove([path]);
    if (error) console.warn('Không xóa được tệp cũ:', error.message);
  }

  window.NovaSupabase = {
    configured, client, usernameEmail, signIn, getCurrentProfile, verifyTeacherCode, registerTeacher, listTeacherInvites, signOut, updateOwnProfile, changeOwnPassword, loadData,
    syncCollection, manageUser, uploadAttachment, submitAssignment,
    uploadAssignmentMaterial, downloadAssignmentMaterial, removeAssignmentMaterial,
    gradeSubmission, removeAttachment
  };
})();