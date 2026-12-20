'use strict';

(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const fmt = d => d
    ? new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    }).format(new Date(d))
    : '—';

  let bank = [];

  let page = 'tools';
  let me;
  let classes;
  let users;
  let notify;
  let selected = [];
  let cls = '';
  let sessions = [];
  let groups = [];
  let submissions = [];
  let studentGroupMembers = [];
  let rosterNames = new Map();
  let posts = [];
  let angle = 0;
  let draftTeams = [], savedTeams = [], spinning = false;

  const sb = () => window.NovaSupabase.client;

  const allowed = () => {
    if (me.role === 'admin') return classes;
    if (me.role === 'teacher') return me.classes || [];
    return [me.className];
  };

  const students = () =>
    users.filter(u => u.role === 'student' && u.className === cls);

  function render(requested, profile) {
    page = requested;
    // Phân quyền phải dùng tài khoản HIỆN TẠI trước khi tạo HTML.
    // Tránh lộ bộ chọn lớp của Admin/GV trong phiên HS đăng nhập kế tiếp.
    me = profile;
    if (page === 'forum') return forumHtml();
    if (page === 'luckyquiz') return quizHtml();
    if (page === 'groupwork') return groupworkHtml();
    return toolsHtml();
  }

  function toolsHtml() {
    return `
      <div class="nl-tools" id="nl-tools-root">
        <div class="nl-tools-grid">
          <section class="nl-tool-card nl-full" style="grid-column:1/-1;min-width:0">
            <style>.gw-layout{display:grid;grid-template-columns:minmax(0,65fr) minmax(0,35fr);gap:24px;align-items:start}.gw-roster{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;max-height:560px;overflow:auto}.gw-roster .nl-member{min-width:0;white-space:normal;overflow-wrap:anywhere}.gw-side{min-width:0}.gw-assignment{margin-top:24px;padding-top:16px;border-top:1px solid #ddd}@media(max-width:900px){.gw-layout{grid-template-columns:1fr}.gw-roster{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:480px){.gw-roster{grid-template-columns:1fr}}</style>
            <span class="nl-pill">TOOLS · GIÁO VIÊN / ADMIN</span>
            <h2>Chia nhóm</h2>
            <p>Chọn lớp, nhập tên hoạt động và số nhóm. Hệ thống chỉ chia học sinh của đúng lớp đã chọn.</p>

            <div class="nl-two">
              <label class="nl-tool-field">
                Lớp
                <select id="nl-group-class"></select>
              </label>

              <label class="nl-tool-field">
                Số nhóm
                <input id="nl-group-count" type="number" min="1" max="1" value="1">
              </label>
            </div>

            <label class="nl-tool-field">
              Tên bài nhóm
              <input id="nl-group-title" maxlength="120" placeholder="Ví dụ: Thảo luận chương 2">
            </label>

            <div class="nl-two">
              <label class="nl-tool-field">
                Thời gian làm (phút)
                <input id="nl-group-minutes" type="number" min="2" max="30" value="10">
              </label>

              <label class="nl-tool-field">
                Trừ điểm nếu dưới 5
                <input id="nl-group-penalty" type="number" min="1" max="10" value="1">
              </label>
            </div>

            <label class="nl-tool-field">Chế độ<select id="gw-mode"><option value="random">Ngẫu nhiên</option><option value="manual">Thủ công</option></select></label><div id="gw-manual" hidden></div><button class="nl-btn" data-tools="make-groups">Xem trước và chia nhóm</button><div class="gw-assignment"><h3>Giao bài cho nhóm đã lưu</h3><div id="gw-assign"></div></div>
          </section>

          <section class="nl-tool-card nl-full" style="grid-column:1/-1">
            <span class="nl-pill">TOOLS · QUIZ</span>
            <h2>Vòng quay may mắn</h2>
            <p>Chọn học sinh của một lớp rồi quay. Người được chọn nhận quiz 3 câu; sai hoặc không làm sẽ bị trừ điểm rèn luyện.</p>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:24px;align-items:center"><div style="position:relative;width:100%;max-width:650px;margin:auto;aspect-ratio:1"><div id="nl-wheel" style="width:100%;height:100%;border-radius:50%;overflow:hidden;box-shadow:0 5px 18px #0003"></div><div style="position:absolute;right:-8px;top:50%;transform:translateY(-50%);width:0;height:0;border-top:13px solid transparent;border-bottom:13px solid transparent;border-right:24px solid #263348;pointer-events:none"></div><button type="button" data-tools="spin" aria-label="Quay" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2;width:20%;aspect-ratio:1;border:0;border-radius:50%;background:white;color:#172554;font-weight:bold;cursor:pointer">QUAY</button></div><div>

            <label class="nl-tool-field">
              Lớp
              <select id="nl-wheel-class"></select>
            </label>

            <div class="nl-two">
              <label class="nl-tool-field">
                Thời gian quiz (phút)
                <input id="nl-quiz-minutes" type="number" min="2" max="30" value="5">
              </label>

              <label class="nl-tool-field">
                Mức trừ điểm
                <input id="nl-quiz-penalty" type="number" min="1" max="10" value="1">
              </label>
            </div>

            <div class="nl-member-list" id="nl-wheel-members"></div>

            
            <div id="nl-wheel-result"></div></div></div>
          </section>
        </div>

        <section class="nl-tool-card nl-full">
          <h3>Quản lý và chấm bài nhóm / Quiz</h3>
          <div id="nl-tools-history">
            <div class="nl-empty">Đang tải dữ liệu…</div>
          </div>
        </section>
      </div>
    `;
  }

  function forumHtml() {
  const canChangeClass = me && me.role !== 'student';

  return `
    <div class="nl-forum" id="nl-tools-root">
      <section class="nl-forum-compose">
        <span class="nl-pill">DIỄN ĐÀN LỚP</span>
        <h2>Trao đổi cùng lớp</h2>
        <p>
          ${canChangeClass
            ? 'Chọn lớp để quản lý hoặc tham gia diễn đàn.'
            : `Em chỉ được xem và đăng bài trong diễn đàn lớp ${esc(me?.className || '')}.`}
        </p>

        ${canChangeClass ? `
          <label class="nl-tool-field">
            Chọn diễn đàn lớp
            <select id="nl-forum-class"></select>
          </label>
        ` : `
          <div class="nl-result">Diễn đàn lớp ${esc(me?.className || '')}</div>
        `}

        <form id="nl-forum-form">
          <label class="nl-tool-field">
            Tiêu đề
            <input name="title" required maxlength="120" placeholder="Ví dụ: Hỏi bài tập Toán">
          </label>

          <label class="nl-tool-field">
            Nội dung
            <textarea name="content" required maxlength="3000" placeholder="Viết câu hỏi hoặc ý kiến của em…"></textarea>
          </label>

          <button class="nl-btn">Đăng thảo luận</button>
        </form>
      </section>

      <section id="nl-posts">
        <div class="nl-empty">Đang tải thảo luận…</div>
      </section>
    </div>
  `;
}

  function groupworkHtml() {
    return `<div class="nl-forum" id="nl-tools-root">
      <section class="nl-forum-compose"><span class="nl-pill">HỌC SINH · NHÓM CỦA TÔI</span>
        <h2>Bài nhóm của em</h2>
        <p>Những nhóm em được phân công, thời hạn và điểm giáo viên đã chấm.</p>
      </section>
      <section id="nl-student-groups"><div class="nl-empty">Đang tải bài nhóm…</div></section>
    </div>`;
  }

  function myGroupsHtml() {
    const mine = groups.filter(g => Array.isArray(g.groups) && g.groups.some(part => Array.isArray(part) && part.includes(me.id)));
    if (!mine.length) return '<div class="nl-empty">Hiện chưa có bài nhóm nào được giao cho em.</div>';
    return mine.map(g => {
      const groupIndex = g.groups.findIndex(part => Array.isArray(part) && part.includes(me.id));
      const participantIds = g.groups[groupIndex] || [];
      const ownScore = studentGroupMembers.find(m => m.activity_id === g.id);
      return `<article class="nl-tool-card" style="margin-bottom:14px">
        <span class="nl-pill">NHÓM ${groupIndex + 1} · LỚP ${esc(g.class_name)}</span>
        <h3 style="margin-top:9px">${esc(g.title)}</h3>${g.gw3_name?`<p><b>${esc(g.gw3_name)}</b></p><div style="white-space:pre-wrap">${esc(g.gw3_content||'')}</div>${(g.gw3_files||[]).map(f=>`<button class="nl-btn soft" data-tools="gw-download" data-path="${esc(f.path)}">${esc(f.name)}</button>`).join('')}`:''}
        <p>Hạn: ${esc(fmt(g.ends_at))} · ${g.status === 'completed' ? 'Đã chấm' : (Date.now() > new Date(g.ends_at).getTime() ? 'Đã hết hạn' : 'Đang thực hiện')}</p>
        <p><b>Thành viên nhóm:</b> ${participantIds.map(id => esc(rosterNames.get(id) || (id === me.id ? me.name : 'Học sinh'))).join(', ')}</p>
        ${submissionHtml(g,groupIndex+1,participantIds[0]===me.id)}
        <p><b>Điểm của em:</b> ${ownScore?.score === null || ownScore?.score === undefined ? 'Chưa chấm' : esc(ownScore.score) + '/10'}</p><p><b>Nhận xét:</b> ${esc(ownScore?.feedback||'')}</p>
      </article>`;
    }).join('');
  }


  async function loadSubmissions(){
    submissions=[]; if(!groups.length)return;
    for(let i=0;i<groups.length;i+=40){const r=await sb().from('group_work_submissions').select('*').in('activity_id',groups.slice(i,i+40).map(g=>g.id)).order('created_at',{ascending:false});
    if(r.error)throw r.error; submissions.push(...(r.data||[]));}
  }
  function submissionHtml(g,n,leader){
    const history=submissions.filter(x=>x.activity_id===g.id&&Number(x.group_number)===n);
    const show=x=>`<div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(x.content)}</div>${(x.files||[]).filter(f=>typeof f.path==='string'&&f.path.startsWith(g.id+'/'+n+'/')).map(f=>`<button type="button" class="nl-btn soft" data-tools="gw-download" data-path="${esc(f.path)}">${esc(f.name)}</button>`).join('')}<small>${esc(fmt(x.created_at))}</small>`;
    return `<div style="margin:12px 0"><b>Nhóm ${n} · ${history.length?'Đã nộp':'Chưa nộp'}</b>${history.length?show(history[0]):''}${history.length>1?`<details><summary>Lịch sử (${history.length})</summary>${history.slice(1).map(show).join('<hr>')}</details>`:''}${leader&&g.status!=='completed'&&Date.now()<=new Date(g.ends_at).getTime()?`<form class="gw-submit" data-id="${esc(g.id)}" data-group="${n}"><label class="nl-tool-field">Nội dung<textarea name="content" maxlength="30000">${esc(history[0]?.content||'')}</textarea></label><label class="nl-tool-field">Tệp đính kèm (tối đa 5 tệp, 10 MB/tệp)<input type="file" name="files" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.zip,.txt"></label><button class="nl-btn">Nộp bài nhóm</button></form>`:''}</div>`;
  }
  async function submitGroup(form){
    const g=groups.find(x=>x.id===form.dataset.id), n=Number(form.dataset.group);
    if(!g||g.groups[n-1][0]!==me.id)throw new Error('Chỉ nhóm trưởng được nộp');
    const content=form.elements.content.value.trim(), files=[...form.elements.files.files];
    if(!content&&!files.length)throw new Error('Nhập nội dung hoặc chọn tệp');
    if(files.length>5||files.some(f=>f.size>10485760||!/\.(pdf|docx?|xlsx?|pptx?|png|jpe?g|zip|txt)$/i.test(f.name)))throw new Error('Tệp không hợp lệ hoặc vượt giới hạn');
    const uploaded=[];
    for(const f of files){const path=g.id+'/'+n+'/'+crypto.randomUUID()+'.'+f.name.split('.').pop().toLowerCase();const r=await sb().storage.from('group-work').upload(path,f);if(r.error)throw r.error;uploaded.push({path,name:f.name});}
    const r=await sb().from('group_work_submissions').insert({activity_id:g.id,group_number:n,content,files:uploaded});if(r.error)throw r.error;
    await loadSubmissions();paint();notify('Đã nộp bài nhóm','success');
  }

  function quizHtml() {
    return `
      <div class="nl-forum" id="nl-tools-root">
        <section id="nl-student-quiz">
          <div class="nl-empty">Đang kiểm tra quiz được giao…</div>
        </section>
      </div>
    `;
  }

  function options() {
    return allowed()
      .map(c => `<option value="${esc(c)}">${esc(c)}</option>`)
      .join('');
  }

  function membersHtml() {
    const all = students();

    if (!all.length) {
      return `<div class="nl-empty">Chưa có học sinh thuộc lớp này.</div>`;
    }

    return `
      <label class="nl-member">
        <input type="checkbox" id="nl-select-all" ${selected.length === all.length ? 'checked' : ''}>
        <b>Chọn tất cả (${all.length})</b>
      </label>

      ${all.map(s => `
        <label class="nl-member">
          <input type="checkbox" class="nl-student" value="${esc(s.id)}" ${selected.includes(s.id) ? 'checked' : ''}>
          ${esc(s.name)} <small>· ${esc(s.className)}</small>
        </label>
      `).join('')}
    `;
  }

  function groupResultHtml(){
    return groups.length ? groups.map(g=>`<article class="nl-tool-card" style="margin:12px 0"><h3>${esc(g.title)} · ${esc(g.gw3_name||g.class_name)}</h3><p>Hạn nộp: ${esc(fmt(g.ends_at))}</p>${(g.groups||[]).map((part,i)=>{const n=i+1, submitted=submissions.some(x=>x.activity_id===g.id&&Number(x.group_number)===n);return `<section style="padding:12px;border:1px solid #bbb;border-radius:10px;margin:10px 0"><details><summary style="cursor:pointer">Nhóm ${n} · ${submitted?'Xem bài và chấm':'Chưa nộp'} · ${part.map(id=>esc(nameOf(id))).join(', ')}</summary>${submissionHtml(g,n,false)}${submitted?`<form class="gw5-grade" data-id="${esc(g.id)}" data-group="${n}"><label>Điểm chung (0–10)<input name="common" type="number" min="0" max="10" step="0.1"></label><details><summary>Điểm riêng (ưu tiên nếu nhập)</summary>${part.map(id=>`<label class="nl-tool-field">${esc(nameOf(id))}<input name="${esc(id)}" type="number" min="0" max="10" step="0.1"></label>`).join('')}</details><label class="nl-tool-field">Nhận xét<textarea name="feedback" maxlength="3000"></textarea></label><button class="nl-btn">Lưu điểm nhóm</button></form>`:''}</details></section>`}).join('')}</article>`).join(''):'<p>Chưa có bài nhóm.</p>';
  }
  async function gradeV5(form){
    const g=groups.find(x=>x.id===form.dataset.id), n=Number(form.dataset.group), f=form.elements;
    const scores=g.groups[n-1].map(id=>{const raw=f.namedItem(id).value||f.common.value;if(raw==='')throw new Error('Nhập đủ điểm');return {student_id:id,score:Number(raw)};});
    const r=await sb().rpc('gw5_grade',{activity:g.id,group_no:n,scores,comment_text:f.feedback.value});if(r.error)throw r.error;notify('Đã lưu điểm và nhận xét','success');await load();paint();
  }

  let reviews=[], reviewError='';
  async function loadReviews(){
    reviews=[]; reviewError='';
    try{
      for(let i=0;i<sessions.length;i+=50){
        const r=await sb().from('lucky_quiz_attempts').select('*').in('session_id',sessions.slice(i,i+50).map(s=>s.id));
        if(r.error)throw r.error;
        reviews.push(...r.data.filter(a=>a.outcome!=='no_response'));
      }
    }catch(e){reviewError=e.message;}
  }
  function quizReviews(){
    if(reviewError)return '<p>Không tải được bài Quiz. '+esc(reviewError)+'</p>';
    return reviews.map(a=>{
      const s=sessions.find(x=>x.id===a.session_id);
      return `<details class="nl-tool-card"><summary style="cursor:pointer">${esc(nameOf(a.student_id))} · ${fmt(a.submitted_at)} · Đúng ${esc(a.correct_count)}/${esc(a.total_questions)} · ${a.review_score==null?'Chưa chấm':esc(a.review_score)+'/10'}</summary>
      ${s.questions.map((q,i)=>`<p><b>${i+1}. ${esc(q.text)}</b></p>${q.options.map((opt,j)=>`<div>${a.answers[i]===j?'✓ HS chọn · ':''}${esc(opt)}</div>`).join('')}`).join('')}
      <form class="v6-review" data-id="${esc(a.id)}">
      <label class="nl-tool-field">Điểm Quiz (0–10)<input required type="number" name="mark" min="0" max="10" step="0.1" value="${esc(a.review_score)}"></label>
      <label class="nl-tool-field">Nhận xét<textarea name="note" maxlength="3000">${esc(a.review_note)}</textarea></label>
      <button class="nl-btn">Lưu điểm Quiz</button></form></details>`;
    }).join('')||'<p>Chưa có bài Quiz đã nộp.</p>';
  }
  function historyHtml() {
    const open = sessions.filter(x => x.status === 'open');

    return `
      <label>Lớp <select id="v6-class">${allowed().map(c=>`<option ${c===cls?'selected':''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select></label>
      <button type="button" class="nl-btn soft" data-tools="v6-refresh">Tải lại bài nộp</button>
      <h3>Bài nhóm · ${esc(cls)}</h3>${groupResultHtml()}
      <h3>Quiz đã nộp</h3>${quizReviews()}

      ${open.length ? `
        <table class="nl-tool-table">
          <thead>
            <tr>
              <th>Quiz đang chờ</th>
              <th>Thời gian còn</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${open.map(s => `
              <tr>
                <td>${esc(nameOf(s.selected_student_id))} · ${esc(s.class_name)}</td>
                <td>${fmt(s.ends_at)}</td>
                <td>
                  <button class="nl-btn soft" data-tools="no-response" data-id="${s.id}" ${new Date(s.ends_at).getTime() > Date.now() ? 'disabled title="Chỉ đánh dấu không làm sau khi hết hạn"' : ''}>
                    Không làm
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}
    ` || '<div class="nl-empty">Không có hoạt động đang mở.</div>';
  }

  function nameOf(id) {
    return users.find(x => x.id === id)?.name || 'Học sinh';
  }

  function paint() {
    if (page === 'tools') {
      const groupClass = document.querySelector('#nl-group-class');
      const wheelClass = document.querySelector('#nl-wheel-class');

      if (!groupClass) return;

      groupClass.innerHTML = options();
      wheelClass.innerHTML = options();
      groupClass.value = cls;
      const gc=document.querySelector("#nl-group-count"); gc.max=Math.max(1,Math.floor(students().length/2)); gc.value=Math.min(Number(gc.max),Math.max(1,Number(gc.value)||1));
      wheelClass.value = cls;

      document.querySelector('#nl-wheel-members').innerHTML = membersHtml();
      document.querySelector('#nl-tools-history').innerHTML = historyHtml();

      paintWheel();
      paintManual();
      return;
    }

    if (page === 'forum') {
  const forumSelect = document.querySelector('#nl-forum-class');

  if (forumSelect) {
    forumSelect.innerHTML = options();
    forumSelect.value = cls;
  }

  document.querySelector('#nl-posts').innerHTML = posts.length
    ? posts.map(p => `
      <article class="nl-post">
        <div class="nl-post-head">
          <div>
            <b>${esc(p.title)}</b><br>
            <small>${esc(p.author_name)} · ${fmt(p.created_at)}</small>
          </div>
        </div>

        <div class="nl-post-body">${esc(p.content)}</div>
      </article>
    `).join('')
    : '<div class="nl-empty">Chưa có bài viết. Hãy mở đầu cuộc thảo luận.</div>';

  return;
}

    if (page === 'groupwork') {
      const root = document.querySelector('#nl-student-groups');
      if (root) root.innerHTML = myGroupsHtml();
      return;
    }
    const root = document.querySelector('#nl-student-quiz');
    const s = sessions.find(x => x.status === 'open');

    root.innerHTML = !s
      ? '<div class="nl-empty">Hiện em chưa có quiz may mắn nào cần làm.</div>'
      : `
        <section class="nl-forum-compose">
          <span class="nl-pill">QUIZ MAY MẮN · HẾT HẠN ${esc(fmt(s.ends_at))}</span>
          <h2>Hoàn thành quiz của em</h2>
          <p>Trả lời đủ câu hỏi trước khi hết thời gian.</p>

          <form id="nl-lucky-quiz-form" data-session="${s.id}">
            ${(s.questions || []).map((q, i) => `
              <div class="nl-tool-field">
                <b>Câu ${i + 1}. ${esc(q.text)}</b>

                ${(q.options || []).map((o, j) => `
                  <label class="nl-member">
                    <input type="radio" required name="q${i}" value="${j}">
                    ${esc(o)}
                  </label>
                `).join('')}
              </div>
            `).join('')}

            <button class="nl-btn">Nộp quiz</button>
          </form>
        </section>
      `;
  }

  function paintManual(){
 const root=document.querySelector('#gw-manual'); if(!root)return;
 root.hidden=document.querySelector('#gw-mode').value!=='manual';
 document.querySelector('[data-tools="make-groups"]').hidden=!root.hidden;
 const used=new Set(draftTeams.flatMap(t=>t.members));
 root.innerHTML=`<div class="gw-layout"><div><p>${students().length} học sinh · ${used.size} đã xếp nhóm</p><div class="gw-roster">${students().map(u=>`<label class="nl-member"><input type="checkbox" class="gw-pick" value="${esc(u.id)}" ${used.has(u.id)?'disabled':''}>${esc(u.name)}</label>`).join('')}</div></div><div class="gw-side"><label class="nl-tool-field">Tên nhóm<input id="gw-name" maxlength="100"></label><label class="nl-tool-field">Nhóm trưởng<select id="gw-leader"></select></label><button class="nl-btn" data-tools="gw-add">Tạo nhóm</button>${draftTeams.map((t,i)=>`<p><b>${esc(t.name)}</b>: ${t.members.map(id=>esc(nameOf(id))).join(', ')} <button data-tools="gw-remove" data-id="${i}">Xóa / chọn lại</button></p>`).join('')}<button class="nl-btn" data-tools="gw-save">Lưu danh sách nhóm</button></div></div>`;
 const a=document.querySelector('#gw-assign');if(a)a.innerHTML=`<form id="gw-assign-form"><label class="nl-tool-field">Nhóm nhận bài<select name="team"><option value="all">Tất cả nhóm</option>${savedTeams.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label><label class="nl-tool-field">Tên bài<input name="title" required maxlength="120"></label><label class="nl-tool-field">Đề bài<textarea name="content" maxlength="30000"></textarea></label><label class="nl-tool-field">File đề bài<input type="file" name="files" multiple></label><label class="nl-tool-field">Hạn nộp<input type="datetime-local" name="deadline" required></label><button class="nl-btn" ${savedTeams.length?'':'disabled'}>Giao bài</button></form>`;
 }
 async function loadTeams(){const r=await sb().from('gw3_teams').select('*').eq('class_name',cls);if(r.error)throw r.error;savedTeams=r.data||[];}
 async function assignTeams(form){const f=form.elements, targets=savedTeams.filter(t=>f.team.value==='all'||t.id===f.team.value), files=[...f.files.files], content=f.content.value.trim();if(!targets.length||(!content&&!files.length)||files.length>5||files.some(x=>x.size>10485760))throw new Error('Kiểm tra nhóm, đề bài và giới hạn 5 file / 10 MB');const deadline=new Date(f.deadline.value);if(!(deadline>Date.now()))throw new Error('Hạn nộp phải ở tương lai');for(const t of targets){const r=await sb().rpc('gw3_assign',{team_id:t.id,assignment_title:f.title.value,assignment_content:content,deadline:deadline.toISOString()});if(r.error)throw r.error;const uploaded=[];for(const file of files){const path=r.data+'/1/teacher-'+crypto.randomUUID();const u=await sb().storage.from('group-work').upload(path,file);if(u.error)throw u.error;uploaded.push({path,name:file.name});}if(uploaded.length){const u=await sb().rpc('gw3_attach',{activity:r.data,attachments:uploaded});if(u.error)throw u.error;}}await load();paint();notify('Đã giao bài','success');}
 function paintWheel() {
 const el=document.querySelector('#nl-wheel');if(!el)return;
 const n=selected.length, colors=['#3369e8','#d90435','#f5c518','#149b58'];
 if(!n){el.innerHTML='<div style="display:grid;place-items:center;height:100%;background:#e2e8f0">Chọn học sinh</div>';return;}
 const step=360/n, point=a=>[500+498*Math.cos(a*Math.PI/180),500+498*Math.sin(a*Math.PI/180)];
 el.innerHTML=`<svg viewBox="0 0 1000 1000" style="display:block;width:100%;height:100%" xmlns="http://www.w3.org/2000/svg">${selected.map((id,i)=>{const a=i*step,b=(i+1)*step,m=(a+b)/2, p=point(a),q=point(b), color=colors[i%4], left=m>90&&m<270;const name=nameOf(id);return `${n===1?`<circle cx="500" cy="500" r="498" fill="${color}"/>`:`<path d="M500 500 L${p.join(' ')} A498 498 0 ${step>180?1:0} 1 ${q.join(' ')} Z" fill="${color}"/>`}<text transform="translate(500 500) rotate(${m}) translate(${left?480:480} 0) rotate(${left?180:0})" text-anchor="${left?'start':'end'}" dominant-baseline="middle" fill="${i%4===2?'#171717':'white'}" font-size="${Math.min(52,Math.max(14,2200/n),680/Math.max(name.length,1))}" font-family="Be Vietnam Pro, Segoe UI, Arial, sans-serif">${esc(name)}</text>`;}).join('')}</svg>`;
 el.style.transform=`rotate(${angle}deg)`;
 }
  async function load() {
    if (!sb()) return;

    const classFilter = cls || me.className;

    if (page === 'groupwork') {
      if (me.role !== 'student' || !me.className) throw new Error('Chỉ học sinh đã được xếp lớp mới xem bài nhóm.');
      const [a, b, c] = await Promise.all([
        sb().from('group_activities').select('*').eq('class_name', me.className).order('created_at', {ascending:false}),
        sb().from('group_activity_members').select('activity_id,student_id,group_number,score,feedback').eq('student_id',me.id),
        sb().from('classroom_roster').select('student_id,full_name').eq('class_name',me.className),
      ]);
      if(a.error || b.error || c.error) throw new Error('Không đọc được bài nhóm: ' + (a.error || b.error || c.error).message);
      groups = a.data || [];
      await loadSubmissions();
      studentGroupMembers = b.data || [];
      rosterNames = new Map((c.data || []).map(x=>[x.student_id,x.full_name]));
      return;
    }
    if (page === 'forum') {
      const r = await sb()
        .from('class_forum_posts')
        .select('*')
        .eq('class_name', classFilter)
        .order('created_at', { ascending: false });

      if (r.error) throw new Error('Không tải được diễn đàn: ' + r.error.message);
      posts = r.data || [];
      return;
    }

    if (page === 'tools') {
      await loadTeams();
      const qbank = await sb().from('lucky_quiz_questions')
        .select('question_text,options,correct_index')
        .eq('class_name',classFilter).eq('enabled',true);
      if (qbank.error) throw new Error('Không tải được ngân hàng Lucky Quiz: ' + qbank.error.message);
      bank = (qbank.data || []).map(q => [q.question_text,q.options,q.correct_index]);
    }
    const [a, b] = await Promise.all([
      sb()
        .from('lucky_quiz_sessions')
        .select('*')
        .eq('class_name', classFilter)
        .order('created_at', { ascending: false }),

      sb()
        .from('group_activities')
        .select('*')
        .eq('class_name', classFilter)
        .order('created_at', { ascending: false })
    ]);

    if (a.error) throw new Error('Không tải được LuckyQuiz: ' + a.error.message);
    if (b.error) throw new Error('Không tải được bài nhóm: ' + b.error.message);
    sessions = a.data || [];
    groups = b.data || [];
    if(page==='tools') await Promise.all([loadSubmissions(),loadReviews()]);
  }

  async function mount(requested, profile, classList, allUsers, toast) {
    page = requested;
    me = profile;
    classes = classList;
    users = allUsers;
    notify = toast;
    // Mỗi lượt mở mục Tools bắt đầu từ đúng lớp và quyền của tài khoản hiện tại.
    selected = []; draftTeams=[]; savedTeams=[];
    sessions = [];
    groups = [];
    studentGroupMembers = [];
    rosterNames = new Map();
    posts = [];
    cls = allowed()[0] || profile.className || '';

    try {
      await load();
      if(page==='tools')selected=students().map(x=>x.id);
      paint();
    } catch (error) {
      notify('Không tải được dữ liệu Tools/Diễn đàn: ' + (error.message || String(error)), 'error');
      const box = document.querySelector('#nl-posts, #nl-tools-history, #nl-student-quiz');
      if (box) box.textContent = 'Lỗi tải dữ liệu: ' + (error.message || String(error));
    }
  }

  function validateMinutes(v) {
    v = Number(v);

    if (!Number.isInteger(v) || v < 2 || v > 30) {
      throw new Error('Thời gian phải từ 2 đến 30 phút.');
    }

    return v;
  }

  function questions() {
    if (bank.length < 3) throw new Error('Lớp này cần ít nhất 3 câu hỏi đang bật để quay Lucky Quiz.');
    const a = [...bank].sort(() => Math.random() - 0.5).slice(0, 3);

    return {
      q: a.map(x => ({ text: x[0], options: x[1] })),
      key: a.map(x => x[2])
    };
  }

  async function spin() {
 if(!selected.length)throw new Error('Hãy chọn học sinh.');
 const student=selected[Math.floor(Math.random()*selected.length)], classAtSpin=cls;
 const minutes=validateMinutes(document.querySelector('#nl-quiz-minutes').value),penalty=Number(document.querySelector('#nl-quiz-penalty').value);
 const el=document.querySelector('#nl-wheel'), controls=[...document.querySelectorAll('#nl-wheel-class,#nl-group-class,#nl-wheel-members input,[data-tools="spin"]')];
 controls.forEach(x=>x.disabled=true);
 try {
 const desired=(360-(selected.indexOf(student)+.5)*360/selected.length)%360;
 const next=angle+1800+(desired-((angle%360+360)%360)+360)%360;
 const animation=el.animate([{transform:`rotate(${angle}deg)`},{transform:`rotate(${next}deg)`}],{duration:6500,easing:'cubic-bezier(.12,.65,.12,1)',fill:'forwards'});
 await animation.finished;angle=next;el.style.transform=`rotate(${angle}deg)`;animation.cancel();
 if(!el.isConnected||cls!==classAtSpin)return;
 const dialog=document.createElement('dialog');dialog.style.cssText='border:0;border-radius:12px;padding:0;width:min(90vw,480px);box-shadow:0 15px 70px #0006';
 dialog.innerHTML=`<div style="background:#f5c518;padding:16px;font-weight:bold">🎉 Học sinh được chọn!</div><div style="padding:30px;text-align:center;font-size:28px">${esc(nameOf(student))}</div><div style="padding:16px;display:flex;gap:8px;flex-wrap:wrap;justify-content:end"><button data-choice="close">Đóng</button><button data-choice="remove">Loại khỏi vòng quay</button><button class="nl-btn" data-choice="quiz">Giao Lucky Quiz</button></div>`;
 document.body.append(dialog);dialog.showModal();
 const choice=await new Promise(resolve=>{dialog.addEventListener('click',e=>{const c=e.target.closest('[data-choice]');if(c)resolve(c.dataset.choice);});dialog.addEventListener('cancel',e=>{e.preventDefault();resolve('close');});});dialog.close();dialog.remove();
 if(choice==='remove'){selected=selected.filter(id=>id!==student);angle=0;paintWheel();document.querySelector('#nl-wheel-members').innerHTML=membersHtml();}
 if(choice==='quiz'){const quiz=questions();const r=await sb().rpc('nl_create_lucky_quiz',{p_class_name:classAtSpin,p_student_id:student,p_questions:quiz.q,p_answer_key:quiz.key,p_penalty_points:penalty,p_time_limit_minutes:minutes});if(r.error)throw r.error;notify('Đã gửi Lucky Quiz','success');await load();paint();}
 }finally{controls.forEach(x=>x.disabled=false);}
 }

  async function makeGroups() {
    const count = Number(document.querySelector('#nl-group-count').value);
    const title = document.querySelector('#nl-group-title').value.trim();
    const minutes = validateMinutes(document.querySelector('#nl-group-minutes').value);
    const penalty = Number(document.querySelector('#nl-group-penalty').value);

    if (!title) throw new Error('Hãy nhập tên bài nhóm.');

    const ids = students().map(x => x.id);
    if (!Number.isInteger(count) || count < 1 || count > Math.max(1,Math.floor(ids.length/2))) throw new Error("Số nhóm không phù hợp với sĩ số.");
    for(let i=ids.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [ids[i],ids[j]]=[ids[j],ids[i]];}

    if (ids.length < count) {
      throw new Error('Số nhóm không thể lớn hơn số học sinh.');
    }

    const members = Array.from({ length: count }, () => []);
    for (let i=0;i<ids.length;i++) {
      let n=i%count;
      if(document.querySelector('#gw-mode').value==='manual') {const v=prompt('Nhóm (1–'+count+') của '+nameOf(ids[i]),String(n+1)); if(v===null)return; n=Number(v)-1; if(!Number.isInteger(n)||n<0||n>=count)throw new Error('Nhóm không hợp lệ');}
      members[n].push(ids[i]);
    }
    if(members.some(m=>!m.length))throw new Error('Không được để nhóm trống');
    for(const m of members){const v=prompt('Chọn nhóm trưởng bằng số thứ tự:\n'+m.map((id,i)=>(i+1)+'. '+nameOf(id)).join('\n'),'1');if(v===null)return;const i=Number(v)-1;if(!Number.isInteger(i)||i<0||i>=m.length)throw new Error('Nhóm trưởng không hợp lệ');m.unshift(m.splice(i,1)[0]);}
    if(!confirm(members.map((m,i)=>'Nhóm '+(i+1)+': '+m.map(nameOf).join(', ')).join('\n')+'\nXác nhận giao bài?'))return;

    const r = await sb().rpc('nl_create_group_activity', {
      p_class_name: cls,
      p_title: title,
      p_group_count: count,
      p_groups: members,
      p_time_limit_minutes: minutes,
      p_penalty_points: penalty
    });

    if (r.error) throw r.error;

    await load();
    paint();
    notify('Đã chia nhóm ngẫu nhiên và tạo bài nhóm.', 'success');
  }

  async function noResponse(id) {
    if (!confirm('Xác nhận học sinh đã hết hạn và không làm quiz? Hệ thống sẽ trừ điểm rèn luyện.')) return;

    const r = await sb().rpc('nl_mark_lucky_no_response', {
      p_session_id: id
    });

    if (r.error) throw r.error;

    await load();
    paint();
    notify('Đã lưu không làm quiz và trừ điểm rèn luyện.', 'success');
  }

  async function scoreGroupMembers(id) {
    const g = groups.find(x => x.id === id);
    const ids = (g?.groups || []).flat();

    if (!ids.length) {
      throw new Error('Không tìm thấy danh sách học sinh của bài nhóm.');
    }

    const scores = [];

    const common=confirm('OK: chấm chung theo nhóm. Cancel: chấm riêng từng học sinh.');
    const commonScores=new Map();
    for (const studentId of ids) {
      const groupNo=g.groups.findIndex(m=>m.includes(studentId));
      if(common&&commonScores.has(groupNo)){scores.push({student_id:studentId,score:commonScores.get(groupNo)});continue;}
      const raw = prompt(
        `Nhập điểm (0–10) cho ${common?"Nhóm "+(groupNo+1):nameOf(studentId)}.\nBấm Cancel để hủy chấm.`
      );

      if (raw === null) return;

      const score = Number(raw);

      if (!raw.trim() || !Number.isFinite(score) || score < 0 || score > 10) {
        throw new Error('Điểm phải từ 0 đến 10.');
      }

      if(common)commonScores.set(groupNo,score);
      scores.push({
        student_id: studentId,
        score
      });
    }

    const r = await sb().rpc('nl_grade_group_members', {
      p_activity_id: id,
      p_scores: scores
    });

    if (r.error) throw r.error;

    notify(
      r.data.penalized
        ? `Đã chấm. ${r.data.penalized} học sinh dưới 5 điểm đã bị trừ điểm rèn luyện.`
        : 'Đã lưu điểm bài nhóm.',
      'success'
    );

    await load();
    paint();
  }

  async function post(form) {
    if (!allowed().includes(cls)) throw new Error('Bạn không được đăng bài vào lớp này.');
    const fd = new FormData(form);

    const r = await sb()
      .from('class_forum_posts')
      .insert({
        class_name: cls,
        title: String(fd.get('title') || '').trim(),
        content: String(fd.get('content') || '').trim(),
        author_id: me.id,
        author_name: me.name
      });

    if (r.error) throw r.error;

    form.reset();
    await load();
    paint();
    notify('Đã đăng bài lên diễn đàn lớp.', 'success');
  }

  async function submitQuiz(form) {
    const fd = new FormData(form);
    const s = sessions.find(x => x.id === form.dataset.session);

    if (!s) throw new Error('Không tìm thấy phiên Quiz. Hãy làm mới dữ liệu.');
    if(Date.now() > new Date(s.ends_at).getTime()) throw new Error('Quiz đã hết hạn, không thể nộp.');
    const answers = (s.questions || []).map((_, i) => {
      const raw = fd.get(`q${i}`);
      return raw === null ? NaN : Number(raw);
    });

    if (answers.some((x, i) => !Number.isInteger(x) || x < 0 || x >= (s.questions[i]?.options?.length || 0))) {
      throw new Error('Hãy trả lời đủ các câu hỏi.');
    }

    const r = await sb().rpc('nl_submit_lucky_quiz', {
      p_session_id: s.id,
      p_answers: answers
    });

    if (r.error) throw r.error;

    await load();
    paint();

    notify(
      r.data.outcome === 'passed'
        ? 'Chính xác! Em đã hoàn thành quiz.'
        : `Đã nộp quiz. Sai câu hỏi nên bị trừ ${r.data.penalty_applied} điểm rèn luyện.`,
      r.data.outcome === 'passed' ? 'success' : 'error'
    );
  }

  document.addEventListener('change', e => {
    if (!e.target.closest('#nl-tools-root')) return;

    if (e.target.id === 'v6-class' || e.target.id === 'nl-wheel-class' || e.target.id === 'nl-group-class' || e.target.id === 'nl-forum-class') {
      cls = e.target.value;
      if (!allowed().includes(cls)) {
        notify('Bạn không được truy cập lớp này.', 'error');
        return;
      }
      selected = []; draftTeams=[];
      load().then(paint).catch(err => notify(err.message || 'Không tải được dữ liệu lớp.', 'error'));
    }

    if(e.target.id==='gw-mode')paintManual();
    if(e.target.classList.contains('gw-pick')){const picks=[...document.querySelectorAll('.gw-pick:checked')];document.querySelector('#gw-leader').innerHTML=picks.map(x=>`<option value="${esc(x.value)}">${esc(nameOf(x.value))}</option>`).join('');}
    if (e.target.id === 'nl-select-all') {
      selected = e.target.checked ? students().map(x => x.id) : [];
      paint();
    }

    if (e.target.classList.contains('nl-student')) {
      selected = [...document.querySelectorAll('.nl-student:checked')].map(x => x.value);
      paint();
    }
  });

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-tools]');
    if (!b) return;

    try {
      b.disabled = true;

      const action = b.dataset.tools;
      if(action==='v6-refresh'){await load();paint();}

      if (action === 'gw-download') {const r=await sb().storage.from('group-work').download(b.dataset.path);if(r.error)throw r.error;const u=URL.createObjectURL(r.data);const a=document.createElement('a');a.href=u;a.download=b.textContent.trim();a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);}
      if(action==='gw-add'){const members=[...document.querySelectorAll('.gw-pick:checked')].map(x=>x.value),name=document.querySelector('#gw-name').value.trim(),leader=document.querySelector('#gw-leader').value;if(members.length<2||!name)throw new Error('Chọn ít nhất 2 học sinh và đặt tên nhóm');members.unshift(members.splice(members.indexOf(leader),1)[0]);draftTeams.push({name,members});paintManual();}
      if(action==='gw-remove'){draftTeams.splice(Number(b.dataset.id),1);paintManual();}
      if(action==='gw-save'){if(!draftTeams.length)throw new Error('Chưa tạo nhóm');const r=await sb().rpc('gw3_save',{class_arg:cls,teams:draftTeams});if(r.error)throw r.error;draftTeams=[];await loadTeams();paintManual();notify('Đã lưu nhóm','success');}
      if (action === 'spin') {if(spinning)return;spinning=true;try{await spin();}finally{spinning=false;}}
      if (action === 'make-groups') await makeGroups();
      if (action === 'no-response') await noResponse(b.dataset.id);
      if (action === 'score-group') await scoreGroupMembers(b.dataset.id);
    } catch (err) {
      notify(err.message || 'Không thể thực hiện thao tác.', 'error');
    } finally {
      b.disabled = false;
    }
  });

  document.addEventListener('submit', async e => {
    if(e.target.matches('.v6-review')){
      e.preventDefault();
      const form=e.target, button=form.querySelector('button');
      button.disabled=true;
      try{
        const r=await sb().rpc('syn_v6_review',{attempt:form.dataset.id,mark:Number(form.elements.mark.value),note:form.elements.note.value});
        if(r.error)throw r.error;
        await loadReviews();paint();notify('Đã lưu điểm Quiz','success');
      }catch(err){notify(err.message,'error');}finally{button.disabled=false;}
      return;
    }
    if(e.target.matches('.gw5-grade')){e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await gradeV5(e.target);}catch(err){notify(err.message,'error');}finally{b.disabled=false;}return;}
    if(e.target.id==='gw-assign-form'){e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await assignTeams(e.target);}catch(err){notify(err.message,'error');}finally{b.disabled=false;}return;}
    if(e.target.matches('.gw-submit')){e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await submitGroup(e.target);}catch(err){notify(err.message,'error');}finally{b.disabled=false;}return;}
    if (e.target.id === 'nl-forum-form') {
      e.preventDefault();

      try {
        await post(e.target);
      } catch (err) {
        notify(err.message || 'Không đăng được bài viết.', 'error');
      }
    }

    if (e.target.id === 'nl-lucky-quiz-form') {
      e.preventDefault();

      try {
        await submitQuiz(e.target);
      } catch (err) {
        notify(err.message || 'Không thể nộp quiz.', 'error');
      }
    }
  });

  window.NovaTools = { render, mount };
})();