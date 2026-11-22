from pathlib import Path
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
soup=BeautifulSoup((root/'index.html').read_text(),'html.parser')
for el in soup.select('script,link[rel="stylesheet"]'): el.decompose()
html=str(soup)
mock=r'''
window.__state = {active:null, invites:[], verifyCount:0, deleted:[], grades:[], sessions:[], posts:[], disabled:false,
 groupActivities:[{id:'00000000-0000-4000-8000-000000000020',class_name:'8/8',title:'Hoạt động nhóm thử',group_count:2,time_limit_minutes:20,ends_at:'2030-01-01T00:00:00Z',status:'open',groups:[['00000000-0000-4000-8000-000000000003'],['00000000-0000-4000-8000-000000000004']]}],
 groupMembers:[{activity_id:'00000000-0000-4000-8000-000000000020',student_id:'00000000-0000-4000-8000-000000000003',group_number:1,score:8.5}]};
const USERS=[
 {id:'00000000-0000-4000-8000-000000000001',name:'Sinh Phuc',username:'sinhphuc',role:'admin',className:'',classes:[],subject:'',conductScore:100},
 {id:'00000000-0000-4000-8000-000000000002',name:'Giáo viên Toán',username:'gvtoan',role:'teacher',className:'',classes:['8/8'],subject:'Toán',teacherCode:'TEST-12345678',conductScore:100},
 {id:'00000000-0000-4000-8000-000000000003',name:'Học sinh Bình',username:'hsbinh',role:'student',className:'8/8',classes:[],conductScore:97},
 {id:'00000000-0000-4000-8000-000000000004',name:'Học sinh Hoa',username:'hshoa',role:'student',className:'8/8',classes:[],conductScore:100}
];
const ASSIGNMENT = {id:'00000000-0000-4000-8000-000000000010',title:'Bài tập số 1',subject:'Toán',className:'8/8',teacherId:USERS[1].id,teacherName:USERS[1].name,description:'Hoàn thành 5 câu',dueAt:'2030-12-30T10:00:00.000Z',maxScore:10,createdAt:'2026-11-01T00:00:00Z'};
const SUBMISSION = {id:'00000000-0000-4000-8000-000000000011',assignmentId:ASSIGNMENT.id,studentId:USERS[2].id,studentName:USERS[2].name,score:null,answer:'Bài làm',attachmentName:'',attachmentPath:'',feedback:'',submittedAt:'2026-11-01T00:00:00Z'};
window.__store={users:USERS,schedules:[],assignments:[ASSIGNMENT],submissions:[SUBMISSION]};
const deep = v=> JSON.parse(JSON.stringify(v));
const findMe=()=>USERS.find(u=>u.username===window.__state.active);
const rows = (table) => table==='class_forum_posts' ? window.__state.posts : table==='lucky_quiz_sessions' ? window.__state.sessions : table==='group_activities' ? window.__state.groupActivities : table==='group_activity_members' ? window.__state.groupMembers : table==='classroom_roster' ? USERS.filter(u=>u.role==='student').map(u=>({student_id:u.id,full_name:u.name,class_name:u.className})) : table==='classroom_state' ? [] : [];
function chain(table){
 const obj={filters:[], select(){return this}, order(){return this}, eq(k,v){this.filters.push([k,v]);return this},
   maybeSingle(){return Promise.resolve({data:rows(table).find(x=>this.filters.every(([k,v])=>x[k]===v))||null,error:null})},
   insert(items){
     const data=Array.isArray(items)?items:[items];
     rows(table).push(...data.map((x,i)=>({...x,id:'00000000-0000-4000-8000-0000000000'+(20+i),created_at:new Date().toISOString()})));
     return Promise.resolve({error:null,data});
   },
   then(resolve){return Promise.resolve({data:rows(table).filter(x=>this.filters.every(([k,v])=>x[k]===v)),error:null}).then(resolve)}
 }; return obj;
}
window.NovaSupabase = {
 configured:true,
 client:{auth:{async getSession(){return {data:{session:null},error:null}}},from:chain,
   rpc:async(name,args)=>({data:{outcome:'passed',penalty_applied:0},error:null})},
 signIn:async(username,password)=>{
   if(!USERS.find(x=>x.username===username)) throw Error('Invalid login credentials');
   window.__state.active=username;return {id:findMe().id};
 },
 getCurrentProfile:async()=>deep(findMe()),
 verifyTeacherCode:async(code)=>{window.__state.verifyCount++;if(!code)throw Error('Code missing');return {ok:true}},
 loadData:async()=>{
   const me=findMe(); if(!me)throw Error('not logged in');
   const users=me.role==='admin'?USERS:me.role==='teacher'?USERS.filter(u=>u.id===me.id || (u.role==='student'&&u.className==='8/8')):[me];
   const submissions=me.role==='student'?window.__store.submissions.filter(s=>s.studentId===me.id):window.__store.submissions;
   return {user:deep(me),db:deep({...window.__store,users,submissions})};
 },
 signOut:async()=>{window.__state.active=null},
 registerTeacher:async()=>({ok:true}),
 listTeacherInvites:async()=>deep(window.__state.invites),
 manageUser:async(payload)=>{
   if(payload.action==='create-invite') {const code='NL-GV-1234-1234-1234-1234-1234-1234-1234-1234';window.__state.invites.push({id:'00000000-0000-4000-8000-000000000099',label:payload.label,subject:payload.subject,classes:payload.classes,code_hint:'1234',expires_at:'2030-01-01',issued_at:'2026-01-01'});return {code}}
   if(payload.action==='revoke-invite'){window.__state.invites.forEach(x=>x.revoked_at=new Date().toISOString());return {ok:true}}
   if(payload.action==='delete'){window.__state.deleted.push(payload.userId);return {ok:true}}
   return {ok:true};
 },
 syncCollection:async(table,previous,current)=>{window.__store[table]=deep(current)},
 uploadAttachment:async()=> 'path/example',
 submitAssignment:async()=>{},
 gradeSubmission:async()=>{},
};
'''

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1380,'height':900})
    failures=[]
    page.on('pageerror',lambda err:failures.append(str(err)))
    page.on('dialog',lambda dialog:dialog.accept() if dialog.type=='confirm' else dialog.accept('hsbinh'))
    page.set_content(html,wait_until='domcontentloaded')
    page.add_style_tag(content='\n'.join(line for line in (root/'styles.css').read_text(encoding='utf-8').splitlines() if not line.lstrip().startswith('@import'))) 
    page.add_script_tag(content=mock)
    for js in ['classroom.js','app.js','tools.js']:
        page.add_script_tag(content=(root/js).read_text())
    page.wait_for_timeout(100)

    assert 'OPTIFINE QUANTUESE' in page.title(),page.title()
    page.locator('button[data-action="open-login"]').first.click()
    page.locator('button[data-action="login-role"][data-role="teacher"]').click()
    assert page.locator('[data-action="open-teacher-registration"]').count()==1,'missing registration link'
    page.locator('[data-action="open-teacher-registration"]').click()
    assert page.locator('#teacher-registration-form').count()==1
    page.locator('[data-action="back-teacher-login"]').click()
    page.locator('[name="username"]').last.fill('gvtoan')
    page.locator('[name="password"]').last.fill('xxxxxxxxy')
    page.locator('[name="teacherCode"]').last.fill('TEST-12345678')
    page.locator('#login-form [type="submit"]').click()
    page.wait_for_timeout(180)
    assert page.locator('#workspace-root').is_visible(),'teacher login not working'
    assert page.evaluate('window.__state.verifyCount')==1
    assert page.locator('.topbar-logout').is_visible(), 'teacher logout button hidden on desktop'
    assert 'Đăng xuất' in page.locator('.topbar-logout').inner_text()
    page.set_viewport_size({'width':360,'height':780})
    page.wait_for_timeout(100)
    r=page.locator('.topbar-logout').bounding_box()
    assert page.locator('.topbar-logout').is_visible() and r and r['x']>=0 and r['x']+r['width']<=360, 'teacher mobile logout hidden/out of frame'
    page.set_viewport_size({'width':1380,'height':900})
    page.locator('.sidebar [data-action="navigate"][data-page="assignments"]').click()
    page.locator('[data-action="assignment-add"]').click()
    assert page.locator('[name="className"] option').count()==1,'teacher sees other classes'
    page.locator('[data-action="close-modal"]').first.click()
    page.locator('.sidebar [data-action="navigate"][data-page="forum"]').click()
    assert page.locator('#nl-forum-form').count()==1,'teacher forum missing'
    page.locator('#nl-forum-form [name="title"]').fill('Hỏi bài')
    page.locator('#nl-forum-form [name="content"]').fill('Ai giải bài 3?')
    page.locator('#nl-forum-form button[type="submit"],#nl-forum-form button:not([type])').click()
    page.wait_for_timeout(130)
    assert page.evaluate('window.__state.posts[0].class_name')=='8/8','teacher posted wrong class'
    page.locator('.sidebar [data-action="navigate"][data-page="classroom"]').click()
    page.wait_for_timeout(140)
    assert page.locator('#classroom-app').count()==1,'classroom absent'
    page.locator('.sidebar [data-action="navigate"][data-page="submissions"]').first.click()
    page.locator('[data-action="grade-submission"]').first.click()
    assert page.locator('[data-form="grade"]').count()==1,'grade form not displayed'
    page.locator('[data-form="grade"] input[name="score"]').fill('8.5')
    page.locator('[data-action="close-modal"]').first.click()
    page.locator('.topbar-logout').click();page.wait_for_timeout(120)

    page.locator('button[data-action="open-login"]').first.click()
    page.locator('button[data-action="login-role"][data-role="admin"]').click()
    page.locator('#login-username').fill('sinhphuc');page.locator('#login-password').fill('xxxxxxxx')
    page.locator('#login-form [type="submit"]').click();page.wait_for_timeout(150)
    assert page.locator('#workspace-root').is_visible()
    assert page.locator('.topbar-logout').is_visible(), 'admin logout button hidden on desktop'
    page.set_viewport_size({'width':360,'height':780})
    page.wait_for_timeout(100)
    r=page.locator('.topbar-logout').bounding_box()
    assert page.locator('.topbar-logout').is_visible() and r and r['x']>=0 and r['x']+r['width']<=360, 'admin mobile logout hidden/out of frame'
    page.set_viewport_size({'width':1380,'height':900})
    # Time table: admin add and delete a schedule, with a server-side mock.
    page.locator('.sidebar [data-action="navigate"][data-page="timetable"]').click()
    page.locator('[data-action="schedule-add"]').click()
    page.locator('[data-form="schedule"] [type="submit"]').click()
    page.wait_for_timeout(100)
    assert page.evaluate('window.__store.schedules.length')==1,'schedule not created'
    page.locator('[data-action="schedule-delete"]').first.click()
    page.wait_for_timeout(100)
    assert page.evaluate('window.__store.schedules.length')==0,'schedule not removed'
    page.locator('.sidebar [data-action="navigate"][data-page="accounts"]').click();page.wait_for_timeout(150)
    page.locator('[data-action="teacher-invite-add"]').click()
    page.locator('[data-form="teacher-invite"] [name="label"]').fill('Giáo viên thử')
    page.locator('[data-form="teacher-invite"] #f-classes').select_option('8/8')
    page.locator('[data-form="teacher-invite"] [type="submit"]').click();page.wait_for_timeout(180)
    assert page.locator('[data-action="copy-teacher-invite"]').count()==1,'invite form failed'
    page.locator('[data-action="close-teacher-invite"]').click()
    page.locator('[data-action="revoke-teacher-invite"]').first.click();page.wait_for_timeout(130)
    assert page.evaluate('window.__state.invites[0].revoked_at')
    page.locator('.sidebar [data-action="navigate"][data-page="assignments"]').click()
    page.locator('[data-action="view-assignment-submissions"]').first.click()
    assert 'Danh sách bài nộp' in page.locator('#page-content').inner_text()
    assert page.locator('[data-action="clear-assignment-filter"]').count()==1
    page.locator('[data-action="clear-assignment-filter"]').click()
    page.locator('#submission-status-filter').select_option('pending')
    assert 'Học sinh Bình' in page.locator('#submission-results').inner_text()
    page.locator('#submission-status-filter').select_option('graded')
    assert 'Chưa có bài nộp' in page.locator('#submission-results').inner_text()
    page.locator('.sidebar [data-action="navigate"][data-page="assignments"]').click()
    page.locator('[data-action="assignment-delete"]').first.click()
    assert page.evaluate('window.__store.assignments.length')==1,'deleted assignment with submissions'
    page.locator('.topbar-logout').click();page.wait_for_timeout(100)

    page.locator('button[data-action="open-login"]').first.click()
    page.locator('#login-username').fill('hsbinh');page.locator('#login-password').fill('abcdefgh')
    page.locator('#login-form [type="submit"]').click();page.wait_for_timeout(130)
    page.locator('[data-action="navigate"][data-page="grades"]').click()
    assert '97/100' in page.locator('#page-content').inner_text()
    page.locator('.sidebar [data-action="navigate"][data-page="assignments"]').click()
    page.locator('[data-action="submit-assignment"]').first.click()
    assert page.locator('[data-form="submit"]').count()==1,'student submission form not displayed'
    assert page.locator('[data-form="submit"] textarea[name="answer"]').input_value()=='Bài làm'
    page.locator('[data-action="close-modal"]').first.click()
    page.locator('#assignment-status-filter').select_option('submitted')
    assert 'Bài tập số 1' in page.locator('#assignment-results').inner_text()
    page.locator('#assignment-status-filter').select_option('pending')
    assert 'Không tìm thấy bài tập' in page.locator('#assignment-results').inner_text()
    page.locator('.sidebar [data-action="navigate"][data-page="forum"]').click()
    assert page.locator('#nl-forum-class').count()==0,'student should not be able to switch forum classes'
    assert 'Hỏi bài' in page.locator('#nl-posts').inner_text()
    page.locator('.sidebar [data-action="navigate"][data-page="groupwork"]').click()
    page.wait_for_timeout(150)
    assert 'Hoạt động nhóm thử' in page.locator('#nl-student-groups').inner_text()
    assert '8.5/10' in page.locator('#nl-student-groups').inner_text()
    # Check real responsive CSS at narrow viewport. Topbar logout must stay visible.
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_timeout(180)
    btn=page.locator('.topbar-logout')
    assert btn.is_visible(), 'student logout not visible on phone'
    rect=btn.bounding_box()
    assert rect is not None and rect['x']>=0 and rect['x']+rect['width']<=390, 'logout outside phone viewport'
    btn.click();page.wait_for_timeout(140)
    assert page.locator('#app').is_visible() and not page.locator('#workspace-root').is_visible(), 'logout did not return to landing'
    if failures: raise AssertionError('JS ERRORS: '+str(failures))
    print('PASS: 3 roles, teacher verification, CRUD guards, invitations, submission forms, filters, forum, classroom, student groupwork')
    browser.close()
