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
  const syncClass = () => document.querySelector('#nl-quiz-bank-class')?.value || document.querySelector('#nl-wheel-class')?.value || activeClass;

  function draw() {
    const list = document.querySelector('#nl-quiz-question-list');
    if (!list) return;
    const enabled = questions.filter(q => q.enabled).length;
    const counter = document.querySelector('#nl-quiz-question-count');
    if (counter) counter.textContent = `${questions.length} cÃ¢u há»i Â· ${enabled} Ä‘ang báº­t Â· cáº§n Ã­t nháº¥t 3 cÃ¢u báº­t Ä‘á»ƒ quay`;
    list.innerHTML = questions.length ? questions.map((q, i) => `
      <div class="nl-q-item">
        <div class="nl-q-text"><b>${i + 1}. ${html(q.question_text)}</b>
          <small>${q.enabled ? 'â— Äang báº­t' : 'â—‹ Táº¡m áº©n'} Â· ÄÃºng: ${'ABCD'[q.correct_index]}. ${html(q.options?.[q.correct_index] || '')}</small></div>
        <div class="nl-q-actions">
          <button type="button" class="nl-btn soft" data-quiz-action="edit" data-id="${q.id}">Sá»­a</button>
          <button type="button" class="nl-btn soft" data-quiz-action="toggle" data-id="${q.id}">${q.enabled ? 'áº¨n' : 'Báº­t'}</button>
          <button type="button" class="nl-btn soft" data-quiz-action="delete" data-id="${q.id}">XÃ³a</button>
        </div>
      </div>`).join('') : '<p>ChÆ°a cÃ³ cÃ¢u há»i. HÃ£y táº¡o Ã­t nháº¥t 3 cÃ¢u rá»“i má»›i quay.</p>';
  }

  function resetForm() {
    const f = document.querySelector('#nl-quiz-question-form');
    if (!f) return;
    f.reset(); f.elements.question_id.value = '';
    f.elements.correct_index.value = '0'; f.elements.enabled.checked = true;
    const title = document.querySelector('#nl-quiz-editor-title');
    if (title) title.textContent = 'ThÃªm cÃ¢u há»i má»›i';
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
    if (title) title.textContent = 'Sá»­a cÃ¢u há»i';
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
    if (error) { status('KhÃ´ng táº£i Ä‘Æ°á»£c cÃ¢u há»i: ' + error.message, true); return; }
    questions = data || [];
    draw();
    status(`ÄÃ£ táº£i cÃ¢u há»i lá»›p ${className}.`);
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
    const form = document.querySelector('#nl-quiz-question-form');
    if (!form) { status('Khong tim thay bieu mau nhap cau hoi.', true); return; }
    const saveButton = form.querySelector('button[type="submit"]');
    try {
      const fd = new FormData(form);
      const id = String(fd.get('question_id') || '').trim();
      const questionText = String(fd.get('question_text') || '').trim();
      const options = ['option_a', 'option_b', 'option_c', 'option_d']
        .map(key => String(fd.get(key) || '').trim());
      const correctIndex = Number(fd.get('correct_index'));
      const className = syncClass();
      if (!className) throw Error('Chua chon lop de luu cau hoi.');
      if (questionText.length < 5 || questionText.length > 500) throw Error('Noi dung cau hoi phai tu 5 den 500 ky tu.');
      if (options.some(x => !x || x.length > 180)) throw Error('Phai nhap du 4 dap an A/B/C/D, moi dap an toi da 180 ky tu.');
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) throw Error('Hay chon dap an dung A/B/C/D.');
      if (!sb()) throw Error('Mat ket noi Supabase.');
      if (!profile?.id || !['teacher','admin'].includes(profile.role)) throw Error('Chua dang nhap tai khoan giao vien hoac Admin.');
      if (!confirm(id ? 'Luu thay doi cau hoi?' : 'Them cau hoi moi vao lop ' + className + '?')) {
        status('Da huy thao tac luu.'); return;
      }
      busy = true;
      if (saveButton) { saveButton.disabled = true; saveButton.textContent = 'Dang luu...'; }
      status('Dang gui cau hoi len Supabase...');
      const values = {
        question_text: questionText, options,
        correct_index: correctIndex, enabled: fd.get('enabled') !== null
      };
      let result;
      if (id) result = await sb().from('lucky_quiz_questions')
        .update(values).eq('id', id).eq('class_name', className).select('id');
      else result = await sb().from('lucky_quiz_questions')
        .insert({...values, class_name:className, created_by:profile.id}).select('id');
      if (result.error) throw result.error;
      if (!result.data?.length) throw Error('Khong co du lieu duoc luu. Kiem tra quyen Admin/giao vien va lop duoc phan cong.');
      status(id ? 'DA LUU: Cap nhat cau hoi thanh cong.' : 'DA LUU: Da them cau hoi moi.');
      await fetchQuestions();
      await refreshQuiz();
      status(id ? 'DA LUU: Cap nhat cau hoi thanh cong.' : 'DA LUU: Da them cau hoi moi.');
    } catch(err) {
      const message = err?.message || String(err);
      const details = [err?.code,err?.details,err?.hint].filter(Boolean).join(' | ');
      status('LOI LUU CAU HOI: ' + message + (details ? ' ('+details+')' : ''), true);
      console.error('SynClass Lucky Quiz V3:',err);
    } finally {
      busy = false;
      if (saveButton) { saveButton.disabled = false; saveButton.textContent = 'Luu cau hoi'; }
    }
  }

  async function action(event) {
    const btn = event.target.closest('[data-quiz-action]');
    if (!btn || !editor() || busy) return;
    const action = btn.dataset.quizAction;
    const q = questions.find(x=>x.id===btn.dataset.id);
    if (action === 'cancel') { resetForm(); return; }
    if (!q) return;
    if (action === 'edit') { editQuestion(q.id);return; }
    if (action === 'delete' && !confirm(`XÃ³a cÃ¢u há»i "${q.question_text}" khá»i lá»›p ${activeClass}? CÃ¡c phiÃªn quiz Ä‘Ã£ gá»­i sáº½ khÃ´ng bá»‹ thay Ä‘á»•i.`)) return;
    if (action === 'toggle' && q.enabled && questions.filter(x=>x.enabled).length<=3 && !confirm('Lá»›p sáº½ cÃ²n dÆ°á»›i 3 cÃ¢u Ä‘ang báº­t nÃªn khÃ´ng thá»ƒ quay Lucky Quiz má»›i. Váº«n áº©n?'))return;
    busy = true;
    try {
      let result;
      if (action === 'delete') result = await sb().from('lucky_quiz_questions').delete().eq('id',q.id).eq('class_name',activeClass).select('id');
      else if (action === 'toggle') result = await sb().from('lucky_quiz_questions').update({enabled:!q.enabled}).eq('id',q.id).eq('class_name',activeClass).select('id');
      else return;
      if(result.error)throw result.error;
      if (!result.data?.length) throw Error('KhÃ´ng thay Ä‘á»•i dá»¯ liá»‡u. Kiá»ƒm tra láº¡i quyá»n.');
      await fetchQuestions();await refreshQuiz();
      status(action==='delete'?'ÄÃ£ xÃ³a cÃ¢u há»i.':'ÄÃ£ cáº­p nháº­t tráº¡ng thÃ¡i cÃ¢u há»i.');
    }catch(err){status('KhÃ´ng thá»±c hiá»‡n Ä‘Æ°á»£c: ' + (err.message || String(err)),true);}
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
      <span class="nl-pill">LUCKY QUIZ Â· CHá»ˆ GIÃO VIÃŠN / ADMIN</span>
      <h2>Quáº£n lÃ½ cÃ¢u há»i lá»›p <span id="nl-quiz-editor-classname"></span> <small style="font-size:12px;color:#52719a">V3</small></h2>
      <p>ThÃªm, sá»­a, xÃ³a hoáº·c táº¡m áº©n cÃ¢u há»i. GiÃ¡o viÃªn chá»‰ quáº£n lÃ½ lá»›p Ä‘Æ°á»£c phÃ¢n cÃ´ng. VÃ²ng quay sá»­ dá»¥ng ngáº«u nhiÃªn 3 cÃ¢u Ä‘ang báº­t.</p>
      <label class="nl-tool-field">Chá»n lá»›p Ä‘á»ƒ quáº£n lÃ½ ngÃ¢n hÃ ng cÃ¢u há»i
  <select id="nl-quiz-bank-class">
    <option value="8/2">8/2</option><option value="8/3">8/3</option><option value="8/4">8/4</option>
    <option value="8/5">8/5</option><option value="8/6">8/6</option><option value="8/7">8/7</option>
    <option value="8/8">8/8</option>
  </select>
</label>
<p id="nl-quiz-question-count"></p>
      <div id="nl-quiz-question-list" class="nl-q-list"></div>
      <form id="nl-quiz-question-form" class="nl-q-form" novalidate>
        <h3 id="nl-quiz-editor-title">ThÃªm cÃ¢u há»i má»›i</h3>
        <input type="hidden" name="question_id">
        <label class="nl-tool-field">Ná»™i dung cÃ¢u há»i
          <textarea name="question_text" required minlength="5" maxlength="500" rows="3" placeholder="Nháº­p cÃ¢u há»i..." ></textarea>
        </label>
        <div class="nl-two">
          <label class="nl-tool-field">A. ÄÃ¡p Ã¡n A<input name="option_a" maxlength="180" required></label>
          <label class="nl-tool-field">B. ÄÃ¡p Ã¡n B<input name="option_b" maxlength="180" required></label>
          <label class="nl-tool-field">C. ÄÃ¡p Ã¡n C<input name="option_c" maxlength="180" required></label>
          <label class="nl-tool-field">D. ÄÃ¡p Ã¡n D<input name="option_d" maxlength="180" required></label>
        </div>
        <div class="nl-two">
          <label class="nl-tool-field">ÄÃ¡p Ã¡n Ä‘Ãºng
            <select name="correct_index" required><option value="0">A</option><option value="1">B</option><option value="2">C</option><option value="3">D</option></select>
          </label>
          <label class="nl-tool-field" style="justify-content:end"><span><input type="checkbox" name="enabled" checked> KÃ­ch hoáº¡t cÃ¢u há»i</span></label>
        </div>
        <div class="nl-q-actions">
          <button type="submit" class="nl-btn">LÆ°u cÃ¢u há»i</button>
          <button type="button" class="nl-btn soft" data-quiz-action="cancel">Há»§y chá»‰nh sá»­a</button>
        </div>
      </form>
      <p id="nl-quiz-question-status" role="status" aria-live="polite"></p>`;
    host.append(container);
    const bankClass = container.querySelector('#nl-quiz-bank-class');
    const permitted = ['8/2','8/3','8/4','8/5','8/6','8/7','8/8'];
    const teacherPreferred = (profileArg.classes || []).find(x => permitted.includes(x));
    bankClass.value = profileArg.role === 'teacher' ? (teacherPreferred || '8/8') : (permitted.includes(activeClass) ? activeClass : '8/8');
    bankClass.addEventListener('change', () => {
      if (busy) { bankClass.value = activeClass; return; }
      activeClass = bankClass.value;
      void fetchQuestions();
    });
    container.querySelector('#nl-quiz-question-form').addEventListener('submit', event => { event.preventDefault(); void save(event); });
    container.addEventListener('click', event => { void action(event); });
    host.addEventListener('change', event => {
      if (event.target.id==='nl-wheel-class' && editor()===container && !busy && !bankClass.value) {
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