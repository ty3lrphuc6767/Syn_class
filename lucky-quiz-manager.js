'use strict';
/* SynClass LuckyQuiz teacher question bank manager */
(() => {
  const originalMount = window.NovaTools?.mount;
  if (typeof originalMount !== 'function') return;
  const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const sb = () => window.NovaSupabase?.client;
  let questions = [];
  let profile = null;
  let activeClass = '';
  let busy = false;
  let generation = 0;

  const editor = () => document.querySelector('#nl-quiz-question-editor');
  const status = (message, isError = false) => {
    const elem = document.querySelector('#nl-quiz-question-status');
    if (elem) { elem.textContent = message; elem.style.color = isError ? '#a51b35' : '#225a43'; }
  };
  const syncClass = () => document.querySelector('#nl-wheel-class')?.value || activeClass;

  function draw() {
    const list = document.querySelector('#nl-quiz-question-list');
    if (!list) return;
    const enabled = questions.filter(q => q.enabled).length;
    const counter = document.querySelector('#nl-quiz-question-count');
    if (counter) counter.textContent = `${questions.length} câu hỏi · ${enabled} đang bật · cần ít nhất 3 câu bật để quay`;
    list.innerHTML = questions.length ? questions.map((q, i) => `
      <div class="nl-q-item">
        <div class="nl-q-text"><b>${i + 1}. ${html(q.question_text)}</b>
          <small>${q.enabled ? '● Đang bật' : '○ Tạm ẩn'} · Đúng: ${'ABCD'[q.correct_index]}. ${html(q.options?.[q.correct_index] || '')}</small></div>
        <div class="nl-q-actions">
          <button type="button" class="nl-btn soft" data-quiz-action="edit" data-id="${q.id}">Sửa</button>
          <button type="button" class="nl-btn soft" data-quiz-action="toggle" data-id="${q.id}">${q.enabled ? 'Ẩn' : 'Bật'}</button>
          <button type="button" class="nl-btn soft" data-quiz-action="delete" data-id="${q.id}">Xóa</button>
        </div>
      </div>`).join('') : '<p>Chưa có câu hỏi. Hãy tạo ít nhất 3 câu rồi mới quay.</p>';
  }

  function resetForm() {
    const f = document.querySelector('#nl-quiz-question-form');
    if (!f) return;
    f.reset(); f.elements.question_id.value = '';
    f.elements.correct_index.value = '0'; f.elements.enabled.checked = true;
    const title = document.querySelector('#nl-quiz-editor-title');
    if (title) title.textContent = 'Thêm câu hỏi mới';
  }

  function editQuestion(id) {
    const q = questions.find(x => x.id === id);
    const f = document.querySelector('#nl-quiz-question-form');
    if (!q || !f) return;
    f.elements.question_id.value = q.id;
    f.elements.question_text.value = q.question_text;
    ['option_a', 'option_b', 'option_c', 'option_d'].forEach((field, i) => { f.elements[field].value = q.options[i]; });
    f.elements.correct_index.value = String(q.correct_index);
    f.elements.enabled.checked = Boolean(q.enabled);
    const title = document.querySelector('#nl-quiz-editor-title');
    if (title) title.textContent = 'Sửa câu hỏi';
    f.scrollIntoView({behavior:'smooth',block:'center'});
  }

  async function fetchQuestions() {
    const root = editor();
    if (!root) return;
    const token = ++generation;
    const className = syncClass();
    activeClass = className;
    const label = document.querySelector('#nl-quiz-editor-classname');
    if (label) label.textContent = className;
    const {data, error} = await sb().from('lucky_quiz_questions')
      .select('id,class_name,question_text,options,correct_index,enabled,created_by')
      .eq('class_name', className).order('created_at', {ascending:true});
    if (token !== generation || !editor()) return;
    if (error) { status('Không tải được câu hỏi: ' + error.message, true); return; }
    questions = data || [];
    draw();
    status(`Đã tải câu hỏi lớp ${className}.`);
    resetForm();
  }

  async function refreshQuiz() {
    if (!editor()) return;
    // Existing Tools listens for wheel class changes and refreshes quiz pool.
    const s = document.querySelector('#nl-wheel-class');
    if (s) s.dispatchEvent(new Event('change', {bubbles:true}));
    else await fetchQuestions();
  }

  async function save(event) {
    event.preventDefault();
    if (busy || !editor()) return;
    const f = event.currentTarget;
    const id = f.elements.question_id.value;
    const questionText = f.elements.question_text.value.trim();
    const options = ['option_a','option_b','option_c','option_d'].map(k=>f.elements[k].value.trim());
    const correctIndex = Number(f.elements.correct_index.value);
    if (questionText.length < 5 || questionText.length > 500 || options.some(x => !x || x.length > 180) || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
      status('Câu hỏi phải từ 5–500 ký tự và 4 đáp án phải có nội dung (tối đa 180 ký tự/đáp án).', true);return;
    }
    if (!confirm(id ? 'Lưu thay đổi cho câu hỏi này?' : 'Thêm câu hỏi mới vào lớp ' + activeClass + '?')) return;
    busy = true;
    const values = {question_text:questionText,options,correct_index:correctIndex,enabled:f.elements.enabled.checked};
    try {
      if (!sb()) throw Error('Mất kết nối Supabase.');
      let result;
      if (id) result = await sb().from('lucky_quiz_questions').update(values).eq('id',id).eq('class_name',activeClass).select('id');
      else result = await sb().from('lucky_quiz_questions').insert({...values,class_name:activeClass,created_by:profile.id}).select('id');
      if (result.error) throw result.error;
      if (!result.data?.length) throw Error('Không có câu hỏi nào được lưu. Kiểm tra lại quyền giáo viên.');
      await fetchQuestions();
      await refreshQuiz();
      status(id ? 'Đã cập nhật câu hỏi.' : 'Đã thêm câu hỏi mới.');
    } catch(err) { status('Không lưu được: ' + (err.message || String(err)),true); }
    finally { busy = false; }
  }

  async function action(event) {
    const btn = event.target.closest('[data-quiz-action]');
    if (!btn || !editor() || busy) return;
    const action = btn.dataset.quizAction;
    const q = questions.find(x=>x.id===btn.dataset.id);
    if (action === 'cancel') { resetForm(); return; }
    if (!q) return;
    if (action === 'edit') { editQuestion(q.id);return; }
    if (action === 'delete' && !confirm(`Xóa câu hỏi "${q.question_text}" khỏi lớp ${activeClass}? Các phiên quiz đã gửi sẽ không bị thay đổi.`)) return;
    if (action === 'toggle' && q.enabled && questions.filter(x=>x.enabled).length<=3 && !confirm('Lớp sẽ còn dưới 3 câu đang bật nên không thể quay Lucky Quiz mới. Vẫn ẩn?'))return;
    busy = true;
    try {
      let result;
      if (action === 'delete') result = await sb().from('lucky_quiz_questions').delete().eq('id',q.id).eq('class_name',activeClass).select('id');
      else if (action === 'toggle') result = await sb().from('lucky_quiz_questions').update({enabled:!q.enabled}).eq('id',q.id).eq('class_name',activeClass).select('id');
      else return;
      if(result.error)throw result.error;
      if (!result.data?.length) throw Error('Không thay đổi dữ liệu. Kiểm tra lại quyền.');
      await fetchQuestions();await refreshQuiz();
      status(action==='delete'?'Đã xóa câu hỏi.':'Đã cập nhật trạng thái câu hỏi.');
    }catch(err){status('Không thực hiện được: ' + (err.message || String(err)),true);}
    finally{busy=false;}
  }

  function show(profileArg) {
    const host = document.querySelector('#nl-tools-root');
    if (!host || !['teacher','admin'].includes(profileArg?.role)) return;
    profile = profileArg;
    activeClass = syncClass();
    const container = document.createElement('section');
    container.id='nl-quiz-question-editor';
    container.className='nl-tool-card nl-full';
    container.innerHTML = `
      <span class="nl-pill">LUCKY QUIZ · CHỈ GIÁO VIÊN / ADMIN</span>
      <h2>Quản lý câu hỏi lớp <span id="nl-quiz-editor-classname"></span></h2>
      <p>Thêm, sửa, xóa hoặc tạm ẩn câu hỏi. Giáo viên chỉ quản lý lớp được phân công. Vòng quay sử dụng ngẫu nhiên 3 câu đang bật.</p>
      <p id="nl-quiz-question-count"></p>
      <div id="nl-quiz-question-list" class="nl-q-list"></div>
      <form id="nl-quiz-question-form" class="nl-q-form">
        <h3 id="nl-quiz-editor-title">Thêm câu hỏi mới</h3>
        <input type="hidden" name="question_id">
        <label class="nl-tool-field">Nội dung câu hỏi
          <textarea name="question_text" required minlength="5" maxlength="500" rows="3" placeholder="Nhập câu hỏi..." ></textarea>
        </label>
        <div class="nl-two">
          <label class="nl-tool-field">A. Đáp án A<input name="option_a" maxlength="180" required></label>
          <label class="nl-tool-field">B. Đáp án B<input name="option_b" maxlength="180" required></label>
          <label class="nl-tool-field">C. Đáp án C<input name="option_c" maxlength="180" required></label>
          <label class="nl-tool-field">D. Đáp án D<input name="option_d" maxlength="180" required></label>
        </div>
        <div class="nl-two">
          <label class="nl-tool-field">Đáp án đúng
            <select name="correct_index" required><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select>
          </label>
          <label class="nl-tool-field" style="justify-content:end"><span><input type="checkbox" name="enabled" checked> Kích hoạt câu hỏi</span></label>
        </div>
        <div class="nl-q-actions">
          <button type="submit" class="nl-btn">Lưu câu hỏi</button>
          <button type="button" class="nl-btn soft" data-quiz-action="cancel">Hủy chỉnh sửa</button>
        </div>
      </form>
      <p id="nl-quiz-question-status" role="status" aria-live="polite"></p>`;
    host.append(container);
    container.addEventListener('submit', event => { if(event.target.id === 'nl-quiz-question-form') void save(event); });
    container.addEventListener('click', event => { void action(event); });
    host.addEventListener('change', event => {
      if (event.target.id==='nl-wheel-class' && editor()===container && !busy) {
        activeClass=event.target.value;
        void fetchQuestions();
      }
    });
    void fetchQuestions();
  }

  window.NovaTools.mount = async function(...args) {
    const result = await originalMount.apply(this,args);
    if (args[0] === 'tools') show(args[1]);
    return result;
  };
})();