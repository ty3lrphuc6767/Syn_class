/* SƠ ĐỒ LỚP SynClass - 2 dãy x 7 bàn x 4 ghế; Supabase RLS. */
'use strict';

window.NovaClassroom = (() => {
  const DUTIES = [
    'Lớp trưởng', 'Lớp phó học tập', 'Lớp phó kỷ luật',
    'Lớp phó văn thể mỹ', 'Tổ trưởng', 'Tổ phó'
  ];

  const html = value => String(value ?? '').replace(/[&<>"']/g,
    c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])
  );

  let root, user, sb, alertUser, className = '', students = [], model = null;
  let selectedId = null, editable = false, busy = false, dirty = false;
  let dragId = null, pointer = null, ghost = null, suppressClick = false;

  function canEdit(cls) {
    return user.role === 'admin' ||
      (user.role === 'teacher' && (user.classes || []).includes(cls));
  }

  function classes(options, users) {
    if (user.role === 'student') return user.className ? [user.className] : [];
    if (user.role === 'teacher') return [...new Set(user.classes || [])];

    return [...new Set([
      ...options,
      ...users
        .filter(x => x.role === 'student')
        .map(x => x.className)
        .filter(Boolean)
    ])];
  }

  function member(id) {
    return students.find(s => s.student_id === id);
  }

  function occupant(seat) {
    return Object.keys(model?.seats || {}).find(id => model.seats[id] === seat) || null;
  }

  function assigned(id) {
    return Number.isInteger(model?.seats?.[id]);
  }

  function extras(id) {
    return model.assignments?.[id] || { group: 1, roles: [] };
  }

  function roleText(id) {
    const x = extras(id);
    const roles = Array.isArray(x.roles) ? x.roles.slice() : [];
    if (x.roleLabel === 'Lớp phó' && !roles.includes('Lớp phó')) roles.push('Lớp phó');
    return `Tổ ${x.group || 1}${roles.length ? ' · ' + roles.join(', ') : ''}`;
  }

  function label(id) {
    return member(id)?.full_name || 'Không xác định';
  }

  function info(msg, isError = false) {
    const el = root?.querySelector('#nl-notice');
    if (el) {
      el.textContent = msg;
      el.classList.toggle('nl-error', isError);
    }
  }

  function studentTile(id) {
    return `
      <button
        type="button"
        class="nl-student ${selectedId === id ? 'nl-selected' : ''}"
        data-student="${html(id)}"
        draggable="${editable}"
        title="${html(label(id))} — ${html(roleText(id))}">
        <strong>${html(label(id))}</strong>
        <small>${html(roleText(id))}</small>
      </button>
    `;
  }

  function seatTile(index) {
    const id = occupant(index);

    return `
      <div
        class="nl-seat"
        data-seat="${index}"
        tabindex="${editable ? 0 : -1}"
        aria-label="Ghế số ${index + 1}">
        ${id ? studentTile(id) : '<div class="nl-empty">Ghế trống</div>'}
      </div>
    `;
  }

  function desk(aisle, row) {
    const first = aisle * 28 + row * 4;

    return `
      <div class="nl-table">
        <div class="nl-table-title">
          <span>Bàn ${row + 1}</span>
          <span>4 ghế</span>
        </div>
        <div class="nl-seats">
          ${[0, 1, 2, 3].map(k => seatTile(first + k)).join('')}
        </div>
      </div>
    `;
  }

  function board() {
    if (!root || !model) return;

    const remaining = students.filter(s => !assigned(s.student_id));
    const occupied = students.filter(s => assigned(s.student_id)).length;
    const count = students.length;
    const block = root.querySelector('#nl-content');

    if (!block) return;

    block.innerHTML = `
      <div class="nl-note">
        <span class="nl-summary">
          Lớp ${html(className)}: ${count}/45 học sinh ·
          ${occupied} đã xếp ghế · ${56 - occupied} ghế trống
        </span>
        <span> · ${dirty ? 'Có thay đổi chưa lưu' : 'Đã đồng bộ'}</span>
        <br>
        ${
          editable
            ? 'Kéo thả tên học sinh vào ghế, hoặc bấm tên rồi bấm ghế đích. Bấm “Chức vụ” để phân công tổ và nhiệm vụ.'
            : 'Chế độ xem. Chỉ Admin hoặc giáo viên phụ trách mới được sắp xếp và đổi chức vụ.'
        }
      </div>

      ${
        count > 45
          ? '<div class="nl-note nl-error">Dữ liệu lớp đang vượt 45 học sinh; cần xử lý trước khi lưu.</div>'
          : ''
      }

      <div class="nl-room">
        <div class="nl-blackboard">BẢNG LỚP ${html(className)}</div>
        <div class="nl-teacher"><span>▱ BÀN GIÁO VIÊN</span></div>

        <div class="nl-two-aisles">
          ${[0, 1].map(a => `
            <div class="nl-aisle">
              <div class="nl-aisle-label">DÃY ${a + 1}</div>
              ${Array.from({ length: 7 }, (_, row) => desk(a, row)).join('')}
            </div>
          `).join('')}
        </div>
      </div>

      <div class="nl-pool" data-pool="1">
        <h3>Học sinh chưa xếp chỗ (${remaining.length})</h3>
        <div class="nl-pool-list">
          ${
            remaining.length
              ? remaining.map(s => studentTile(s.student_id)).join('')
              : '<span class="nl-muted">Tất cả học sinh đã được xếp chỗ.</span>'
          }
        </div>
      </div>

      ${
        editable
          ? `
            <div class="nl-pool">
              <h3>Phân công chức vụ</h3>
              <div class="nl-pool-list">
                ${
                  students.map(s => `
                    <button type="button" class="nl-btn" data-duty="${html(s.student_id)}">
                      ✎ ${html(s.full_name)}
                    </button>
                  `).join('') || '<span class="nl-muted">Chưa có học sinh trong lớp.</span>'
                }
              </div>
            </div>
          `
          : ''
      }

      <div id="nl-duty-popup"></div>
    `;

    const save = root.querySelector('[data-nl="save"]');
    if (save) save.disabled = !dirty || busy || count > 45;

    const auto = root.querySelector('[data-nl="auto"]');
    if (auto) auto.disabled = busy || !remaining.length || count > 45;
  }

  function changed() {
    dirty = true;
    board();
  }

  function move(id, target) {
    if (!editable || !member(id) || !model || busy) return;

    const old = model.seats[id];

    if (target === null) {
      delete model.seats[id];
    } else {
      if (!Number.isInteger(target) || target < 0 || target > 55) return;

      const other = occupant(target);

      if (other === id) {
        selectedId = null;
        board();
        return;
      }

      if (other) {
        if (Number.isInteger(old)) model.seats[other] = old;
        else delete model.seats[other];
      }

      model.seats[id] = target;
    }

    selectedId = null;
    changed();
  }

  async function load(cls) {
    if (!cls || !root?.isConnected) return;

    className = cls;
    model = null;
    students = [];
    dirty = false;
    selectedId = null;
    busy = true;

    info('Đang tải sơ đồ từ Supabase...');

    const block = root.querySelector('#nl-content');
    if (block) block.innerHTML = '';

    try {
      const [rosterRes, stateRes] = await Promise.all([
        sb
          .from('classroom_roster')
          .select('student_id,full_name,class_name')
          .eq('class_name', cls)
          .order('full_name'),

        sb
          .from('classroom_state')
          .select('class_name,seats,assignments,revision')
          .eq('class_name', cls)
          .maybeSingle()
      ]);

      if (rosterRes.error) throw rosterRes.error;
      if (stateRes.error) throw stateRes.error;
      if (!root?.isConnected || className !== cls) return;

      students = rosterRes.data || [];
      editable = canEdit(cls);

      const saved = stateRes.data;
      const validIds = new Set(students.map(s => s.student_id));

      const seats = Object.fromEntries(
        Object.entries(saved?.seats || {}).filter(
          ([id, seat]) => validIds.has(id) && Number.isInteger(seat) && seat >= 0 && seat < 56
        )
      );

      const assignments = Object.fromEntries(
        Object.entries(saved?.assignments || {}).filter(([id]) => validIds.has(id))
      );

      model = {
        seats,
        assignments,
        revision: saved?.revision || 0
      };

      info(`${students.length} học sinh · tối đa 45 · ${editable ? 'Bạn có quyền chỉnh sửa' : 'Chỉ xem'}`);
      board();
    } catch (err) {
      info(
        'Không tải được sơ đồ: ' +
        (err.message || String(err)) +
        '. Hãy kiểm tra đã chạy classroom-schema.sql và quyền lớp.',
        true
      );
    } finally {
      busy = false;
      if (model && className === cls && root?.isConnected) board();
    }
  }

  async function save() {
    if (!editable || !dirty || busy || !model || students.length > 45) return;

    busy = true;

    try {
      const payload = {
        class_name: className,
        seats: model.seats,
        assignments: model.assignments
      };

      let res;

      if (model.revision === 0) {
        res = await sb
          .from('classroom_state')
          .insert(payload)
          .select('revision')
          .single();
      } else {
        res = await sb
          .from('classroom_state')
          .update(payload)
          .eq('class_name', className)
          .eq('revision', model.revision)
          .select('revision')
          .maybeSingle();
      }

      if (res.error) throw res.error;

      if (!res.data) {
        throw new Error('Sơ đồ đã được người khác cập nhật. Bấm Tải lại trước khi sửa tiếp.');
      }

      model.revision = res.data.revision;
      dirty = false;
      selectedId = null;

      info('Đã lưu thành công lên Supabase. Các máy khác có thể tải lại để xem.');
      alertUser?.('Đã lưu sơ đồ lớp.', 'success');
    } catch (err) {
      info('Không lưu được: ' + (err.message || String(err)), true);
    } finally {
      busy = false;
      board();
    }
  }

  function autoFill() {
    if (!editable || busy) return;

    const used = new Set(Object.values(model.seats));
    const free = Array.from({ length: 56 }, (_, i) => i).filter(i => !used.has(i));

    for (const s of students) {
      if (!assigned(s.student_id) && free.length) {
        model.seats[s.student_id] = free.shift();
      }
    }

    changed();
  }

  function openDuties(id) {
    if (!editable || !member(id)) return;

    const x = extras(id);
    const popup = root.querySelector('#nl-duty-popup');

    popup.innerHTML = `
      <div class="nl-duty-modal" data-nl="close-duty-backdrop">
        <div class="nl-duty-card" role="dialog" aria-modal="true">
          <h3>${html(label(id))}</h3>
          <p>Chọn tổ và các chức vụ của học sinh.</p>

          <label>
            Tổ
            <select class="nl-select" id="nl-duty-group">
              ${[1, 2, 3, 4].map(n => `
                <option value="${n}" ${x.group === n ? 'selected' : ''}>Tổ ${n}</option>
              `).join('')}
            </select>
          </label>

          ${DUTIES.map(role => `
            <label>
              <input
                type="checkbox"
                name="nl-duty"
                value="${html(role)}"
                ${(x.roles || []).includes(role) ? 'checked' : ''}>
              ${html(role)}
            </label>
          `).join('')}

          <label><input type="checkbox" name="nl-vice" ${x.roleLabel === 'Lớp phó' ? 'checked' : ''}> Lớp phó (chưa phân loại)</label>
          <div class="nl-duty-actions">
            <button class="nl-btn" data-nl="close-duty">Hủy</button>
            <button class="nl-btn primary" data-nl="apply-duty" data-id="${html(id)}">
              Áp dụng
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function applyDuties(id) {
    if (!editable || !member(id)) return;

    const popup = root.querySelector('#nl-duty-popup');
    const group = Number(popup.querySelector('#nl-duty-group').value);

    const roles = [...popup.querySelectorAll('input[name="nl-duty"]:checked')]
      .map(e => e.value);

    const isVice = popup.querySelector('input[name="nl-vice"]')?.checked;
    model.assignments[id] = { group, roles, ...(isVice ? { roleLabel:'Lớp phó' } : {}) };
    changed();
  }

  function onClick(e) {
    if (suppressClick) {
      e.preventDefault();
      return;
    }

    const cmd = e.target.closest('[data-nl]');

    if (cmd) {
      const act = cmd.dataset.nl;

      if (act === 'save') void save();

      if (act === 'reload') {
        if (!dirty || confirm('Hủy thay đổi chưa lưu và tải lại?')) void load(className);
      }

      if (act === 'auto') autoFill();

      if (act === 'clear' && confirm('Bỏ toàn bộ vị trí đã xếp? Chức vụ vẫn giữ nguyên.')) {
        model.seats = {};
        changed();
      }

      if (
        act === 'close-duty' ||
        (act === 'close-duty-backdrop' && e.target === cmd)
      ) {
        root.querySelector('#nl-duty-popup').innerHTML = '';
      }

      if (act === 'apply-duty') applyDuties(cmd.dataset.id);

      return;
    }

    const edit = e.target.closest('[data-duty]');
    if (edit) {
      openDuties(edit.dataset.duty);
      return;
    }

    if (!editable) return;

    const person = e.target.closest('[data-student]');

    if (person) {
      const id = person.dataset.student;

      if (selectedId && selectedId !== id) {
        const targetSeat = model.seats[id];

        if (Number.isInteger(targetSeat)) move(selectedId, targetSeat);
        else {
          selectedId = id;
          board();
        }
      } else {
        selectedId = selectedId === id ? null : id;
        board();
      }

      return;
    }

    const seat = e.target.closest('[data-seat]');

    if (seat && selectedId) {
      move(selectedId, Number(seat.dataset.seat));
    }

    if (e.target.closest('[data-pool]') && selectedId) {
      move(selectedId, null);
    }
  }

  function onDragStart(e) {
    if (!editable || busy) return;

    const item = e.target.closest('[data-student]');
    if (!item) return;

    dragId = item.dataset.student;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  }

  function onDragOver(e) {
    if (!editable) return;

    if (e.target.closest('[data-seat],[data-pool]')) {
      e.preventDefault();
    }
  }

  function onDrop(e) {
    if (!editable || !dragId) return;

    const seat = e.target.closest('[data-seat]');
    const pool = e.target.closest('[data-pool]');

    if (!seat && !pool) return;

    e.preventDefault();

    move(dragId, seat ? Number(seat.dataset.seat) : null);
    dragId = null;
  }

  function onPointerDown(e) {
    if (!editable || e.pointerType === 'mouse') return;

    const item = e.target.closest('[data-student]');
    if (!item) return;

    pointer = {
      id: e.pointerId,
      studentId: item.dataset.student,
      x: e.clientX,
      y: e.clientY,
      dragging: false
    };

    try {
      root.setPointerCapture(e.pointerId);
    } catch (_) {}
  }

  function onPointerMove(e) {
    if (!pointer || e.pointerId !== pointer.id) return;

    if (!pointer.dragging && Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 12) {
      pointer.dragging = true;
      ghost = document.createElement('div');
      ghost.className = 'nl-ghost';
      ghost.textContent = label(pointer.studentId);
      document.body.append(ghost);
    }

    if (pointer.dragging) {
      e.preventDefault();
      ghost.style.left = `${e.clientX + 12}px`;
      ghost.style.top = `${e.clientY + 12}px`;
    }
  }

  function onPointerUp(e) {
    if (!pointer || e.pointerId !== pointer.id) return;

    if (pointer.dragging) {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const seat = target?.closest('[data-seat]');
      const pool = target?.closest('[data-pool]');

      if (seat && root.contains(seat)) {
        move(pointer.studentId, Number(seat.dataset.seat));
      } else if (pool && root.contains(pool)) {
        move(pointer.studentId, null);
      }

      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    }

    ghost?.remove();
    ghost = null;
    pointer = null;
  }

  async function mount(profile, options, users, notify) {
    root = document.getElementById('classroom-app');
    if (!root) return;

    user = profile;
    sb = window.NovaSupabase?.client;
    alertUser = notify;

    if (!sb) {
      root.textContent = 'Chưa kết nối Supabase.';
      return;
    }

    const allowed = classes(options, users);

    if (!allowed.length) {
      root.innerHTML = '<div class="nl-note nl-error">Tài khoản chưa được gán lớp học.</div>';
      return;
    }

    root.innerHTML = `
      <div class="nl-head">
        <div>
          <h2>🪑 Sơ đồ lớp học</h2>
          <p>Hai dãy · 7 bàn/dãy · 4 ghế/bàn · tối đa 45 học sinh</p>
        </div>

        <div class="nl-actions">
          <select class="nl-select" id="nl-class-select">
            ${allowed.map(s => `<option value="${html(s)}">Lớp ${html(s)}</option>`).join('')}
          </select>

          <button class="nl-btn" data-nl="reload">↻ Tải lại</button>

          ${
            user.role !== 'student'
              ? `
                <button class="nl-btn" data-nl="auto">Xếp tự động</button>
                <button class="nl-btn" data-nl="clear">Bỏ xếp chỗ</button>
                <button class="nl-btn primary" data-nl="save">✓ Lưu sơ đồ</button>
              `
              : ''
          }
        </div>
      </div>

      <div class="nl-note" id="nl-notice">Đang tải...</div>
      <div id="nl-content"></div>
    `;

    root.addEventListener('click', onClick);
    root.addEventListener('dragstart', onDragStart);
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('drop', onDrop);
    root.addEventListener('dragend', () => { dragId = null; });
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointermove', onPointerMove, { passive: false });
    root.addEventListener('pointerup', onPointerUp);
    root.addEventListener('pointercancel', () => {
      ghost?.remove();
      ghost = null;
      pointer = null;
    });

    root.querySelector('#nl-class-select').addEventListener('change', e => {
      const requested = e.target.value;

      if (dirty && !confirm('Đổi lớp sẽ hủy thay đổi chưa lưu. Tiếp tục?')) {
        e.target.value = className;
        return;
      }

      void load(requested);
    });

    await load(allowed[0]);
  }

  return {
    render: () => '<section class="nl-classroom" id="classroom-app">Đang mở sơ đồ lớp...</section>',
    mount
  };
})();