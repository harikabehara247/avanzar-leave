import assert from 'node:assert/strict';
import test from 'node:test';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.get(k) ?? null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
}
Object.defineProperty(globalThis, 'window', { value: { localStorage: new MemoryStorage() }, configurable: true });

const { repos } = await import('./localStorageRepos.ts');
const { addDays, addMonths, getTodayIST, toMonthKey } = await import('./dateUtils.ts');
const { buildSampleData, fillSampleAttendance } = await import('../modules/leave/data/sampleData.ts');
const { calculateMonthlyLedger } = await import('../modules/leave/rules/balanceEngine.ts');
const { evaluateEmployeeDayAttendance } = await import('../modules/attendance/attendanceRules.ts');
const { decideLeaveRequest, submitLeaveRequest, undoLeaveDecision, getSummariesForTeam } = await import('../modules/leave/data/leaveService.ts');
const { workingDayFrom } = await import('../modules/leave/data/sampleData.ts');

const NAVEEN = 'avz-naveen';
const CHIRAG = 'avz-chirag';

for (const [today, time] of [['2026-12-24', '18:30'], ['2026-12-25', '11:00'], ['2026-12-27', '09:00'], ['2027-01-04', '09:50'], ['2027-03-15', '20:00']]) {
  test(`sample data follows the leave rules when opened on ${today} at ${time}`, () => {
    const d = buildSampleData(today, time);
    assert.equal(d.employees.length, 11);
    assert.equal(d.requests.filter((r) => r.status === 'pending').length, 3);

    for (const e of d.employees) {
      const tenure = (Date.parse(today) - Date.parse(e.joiningDate)) / 86_400_000;
      assert.ok(tenure > 115 && tenure < 1100, `${e.name} joined ${tenure} days ago`);
      const ledger = calculateMonthlyLedger({ employeeId: e.id, joiningDate: e.joiningDate, currentDate: today, requests: d.requests, policyVersions: d.policyVersions, openingBalances: d.openingBalances, confirmations: d.confirmations });
      assert.ok(ledger.length <= 12 && ledger[0].monthKey >= addMonths(toMonthKey(today), -11));
      for (const row of ledger) {
        assert.equal(row.overBalance, 0, `${e.name} over balance in ${row.monthKey}`);
        assert.ok(row.remaining >= 0 && row.remaining <= 12);
      }
      const mine = d.requests.filter((r) => r.employeeId === e.id && r.status !== 'rejected');
      for (const r of mine) {
        assert.ok(r.startDate > e.joiningDate && r.createdAt.slice(0, 10) <= today);
        assert.ok(r.type === 'optional' || r.days > 0);
        assert.ok(!mine.some((o) => o !== r && o.startDate <= r.endDate && o.endDate >= r.startDate), `${e.name} overlap`);
        assert.notEqual(r.decidedById, e.id);
      }
      for (const y of ['2026', '2027']) assert.ok(mine.filter((r) => r.type === 'optional' && r.startDate.startsWith(y)).length <= 2);
    }

    const team = d.employees.filter((e) => e.roleId === 'employee');
    const recs = new Map(d.attendanceRecords.map((r) => [`${r.employeeId}|${r.date}`, r]));
    const late = new Map<string, number>();
    for (const e of team) {
      for (let day = addDays(today, -60); day < today; day = addDays(day, 1)) {
        const s = evaluateEmployeeDayAttendance({ employee: e, date: day, today, currentTimeIST: time, attendanceEnabledDate: d.portalSettings.attendanceEnabledDate, record: recs.get(`${e.id}|${day}`), requests: d.requests, holidayLists: d.holidayLists, policyVersions: d.attendancePolicies }).status;
        assert.notEqual(s, 'absent', `${e.name} absent on ${day}`);
        if (s === 'late') late.set(e.id, (late.get(e.id) ?? 0) + 1);
      }
    }
    const counts = team.map((e) => late.get(e.id) ?? 0);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 3, `late arrivals are even: ${counts}`);
    assert.ok(d.attendanceRecords.every((r) => r.date <= today));
  });
}

test('attendance continues on later days without touching a viewer’s own entries', () => {
  const d = buildSampleData('2026-12-21', '12:00');
  const mine = { id: 'attrec-1', employeeId: 'avz-harika', date: '2026-12-21', signInTime: '11:11', updatedAt: '' };
  const next = fillSampleAttendance({ records: [...d.attendanceRecords, mine], employees: d.employees, requests: d.requests, holidayLists: d.holidayLists, from: '2026-12-21', today: '2026-12-23', nowTime: '20:00' });
  assert.deepEqual(next.find((r) => r.id === 'attrec-1'), mine);
  assert.ok(next.filter((r) => r.date === '2026-12-23').length >= 7);
  assert.ok(next.filter((r) => r.date === '2026-12-21' && r.id.startsWith('att-')).every((r) => r.signOutTime));
});

test('signing in opens the right area, and employees see only their own records', async () => {
  const people = buildSampleData('2026-12-24', '12:00').employees;
  assert.equal(people.length, 11);
  const password = ['#Avanzar', '2026'].join('@');
  for (const p of people) assert.equal((await repos.auth.signIn(`  ${p.email.toUpperCase()} `, password)).session.area, p.roleId);
  await assert.rejects(() => repos.auth.signIn(people[0].email, 'wrong'), /not correct/);
  await assert.rejects(() => repos.auth.signIn('nobody@example.com', password), /not correct/);
  await repos.auth.signIn(people[0].email, password);
  assert.equal(await repos.auth.getSession('employee'), null);
  await repos.auth.logout();
  assert.equal(await repos.auth.getSession('manager'), null);

  const own = await repos.leave.getRequests('avz-malati');
  assert.ok(own.length > 0 && own.every((r) => r.employeeId === 'avz-malati'));
  assert.ok((await repos.attendance.getRecords('avz-malati')).every((r) => r.employeeId === 'avz-malati'));
  await assert.rejects(() => repos.employees.getAll('avz-malati'));
  await assert.rejects(() => repos.settings.setModuleEnabled('avz-malati', 'attendance', false));
});

test('apply, approve and undo change the balance and leave a trail', async () => {
  const actor = (await repos.employees.getSelf('avz-nimisha'))!;
  const naveen = (await repos.employees.getSelf(NAVEEN))!;
  // A working day this month keeps the check on the current balance
  let date = getTodayIST();
  const mine = await repos.leave.getRequests(actor.id);
  const { isWorkingDay } = await import('../modules/leave/rules/workingDays.ts');
  const lists = await repos.leave.getHolidayLists();
  while (!isWorkingDay(date, lists) || mine.some((r) => r.startDate <= date && r.endDate >= date)) date = addDays(date, -1);
  const balance = async () => (await getSummariesForTeam(NAVEEN)).summariesById.get(actor.id)!.currentBalance;

  const before = await balance();
  const req = await submitLeaveRequest({ actor, type: 'casual', duration: 'full', startDate: date, endDate: date, reason: 'Test' });
  assert.equal(await balance(), before);
  await decideLeaveRequest({ actor: naveen, requestId: req.id, decision: 'approved' });
  assert.equal(await balance(), before - 1);
  await undoLeaveDecision({ actor: naveen, requestId: req.id });
  assert.equal(await balance(), before);

  await assert.rejects(() => decideLeaveRequest({ actor: naveen, requestId: req.id, decision: 'rejected' }), /reason/);
  const notes = await repos.notifications.getForRecipient(actor.id);
  assert.ok(notes.some((n) => n.title.includes('approved')));
  assert.ok((await repos.audit.getAll(NAVEEN)).some((a) => a.action === 'leave.decision_undone'));
});

test('a manager cannot decide their own leave; the other manager can', async () => {
  const naveen = (await repos.employees.getSelf(NAVEEN))!;
  const chirag = (await repos.employees.getSelf(CHIRAG))!;
  const date = workingDayFrom(getTodayIST(), 8);
  const req = await submitLeaveRequest({ actor: naveen, type: 'casual', duration: 'full', startDate: date, endDate: date, reason: 'Test' });
  await assert.rejects(() => decideLeaveRequest({ actor: naveen, requestId: req.id, decision: 'approved' }));
  const done = await decideLeaveRequest({ actor: chirag, requestId: req.id, decision: 'approved' });
  assert.equal(done.request.decidedByName, 'Chirag');
});

test('a module that is off blocks its data and keeps its records', async () => {
  const count = (await repos.attendance.getRecords(NAVEEN)).length;
  await repos.settings.setModuleEnabled(NAVEEN, 'attendance', false);
  await assert.rejects(() => repos.attendance.getRecords(NAVEEN));
  await repos.settings.setModuleEnabled(NAVEEN, 'attendance', true);
  assert.equal((await repos.attendance.getRecords(NAVEEN)).length, count);
});

test('resetting restores the sample records', async () => {
  await repos.resetSampleData();
  assert.equal((await repos.leave.getRequests(NAVEEN)).filter((r) => r.status === 'pending').length, 3);
});

test('manager employee import is atomic and unavailable to employees', async () => {
  const before = (await repos.employees.getAll(NAVEEN)).length;
  const input = { name:'Example Person',email:'demo-import@example.com',department:'Operations',designation:'Analyst',joiningDate:'2020-01-01',employeeCode:'TEST-001',roleId:'employee' as const,active:true };
  await assert.rejects(()=>repos.employees.createBatch('avz-malati',[input]));
  await assert.rejects(()=>repos.employees.createBatch(NAVEEN,[input,{...input,employeeCode:'TEST-002'}]),/already exists/);
  assert.equal((await repos.employees.getAll(NAVEEN)).length,before);
  const [created]=await repos.employees.createBatch(NAVEEN,[input]);
  assert.equal(created.setupComplete,false);
  assert.equal((await repos.employees.getAll(NAVEEN)).length,before+1);
  await assert.rejects(()=>repos.employees.update(NAVEEN,created.id,{roleId:'manager'}),/Role changes/);
  await repos.resetSampleData();
});

test('historical records persist separately from the live ledger; manager only', async () => {
  const {getHistoryArchive,importHistoryCsv}=await import('../modules/leave/admin/archiveService.ts');
  const email=(await repos.employees.getSelf('avz-malati'))!.email;
  const csv='email,month,openingBalance,credited,leaveTaken,closingBalance,notes\n'+email+',2021-01,10,1,2,9,Example\n'+email+',2022-02,9,1,0,10,Example';
  const before=await repos.leave.getRequests(NAVEEN);
  await assert.rejects(()=>importHistoryCsv('avz-malati','monthly',csv));
  assert.equal(await importHistoryCsv(NAVEEN,'monthly',csv),2);
  assert.equal((await getHistoryArchive(NAVEEN)).monthly.length,2);
  await assert.rejects(()=>importHistoryCsv(NAVEEN,'monthly',csv),/already exists/);
  assert.equal((await getHistoryArchive(NAVEEN)).monthly.length,2);
  assert.deepEqual(await repos.leave.getRequests(NAVEEN),before);
  await assert.rejects(()=>getHistoryArchive('avz-malati'));
  await repos.resetSampleData();
  assert.equal((await getHistoryArchive(NAVEEN)).monthly.length,0);
});
