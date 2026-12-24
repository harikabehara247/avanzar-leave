import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPLOYEE_HEADERS, HISTORY_SCHEMAS, parseEmployeeCsv, parseHolidayCsv, mergeHolidayImport, parseHistoryCsv, historyCsv } from './adminCsv.ts';

test('employee CSV generates missing codes and rejects duplicate identity', () => {
  const header = EMPLOYEE_HEADERS.join(',');
  const a = parseEmployeeCsv(header+'\nExample One,one@example.com,Operations,Analyst,2020-01-01,\nExample Two,two@example.com,Operations,Analyst,2021-01-01,',[],'2026-12-24');
  assert.deepEqual(a.errors,[]);
  assert.deepEqual(a.rows.map(r=>r.employeeCode),['AVZ-001','AVZ-002']);
  const b = parseEmployeeCsv(header+'\nDuplicate,ONE@example.com,Operations,Analyst,2020-01-01,X2',a.rows,'2026-12-24');
  assert.match(b.errors[0],/already exists/);
});

test('future calendar CSV updates matching holidays without removing other entries', () => {
  const parsed=parseHolidayCsv('date,name,kind\n2027-01-01,New name,mandatory\n2027-01-26,New holiday,mandatory',2027,'2026-12-01');
  assert.deepEqual(parsed.errors,[]);
  const merged=mergeHolidayImport([{id:'old',date:'2027-01-01',name:'Old name',kind:'mandatory'},{id:'keep',date:'2027-02-01',name:'Other',kind:'optional'}],parsed.items,()=> 'new');
  assert.equal(merged.length,3);
  assert.equal(merged.find(h=>h.id==='old')?.name,'New name');
  assert.equal(merged.find(h=>h.id==='keep')?.name,'Other');
  assert.match(parseHolidayCsv('date,name,kind\n2026-01-01,Old,mandatory',2026,'2026-12-01').errors[0],/locked/);
});

test('monthly archive supports different years, exact CSV round-trip and rejects duplicates', () => {
  const csv=HISTORY_SCHEMAS.monthly.join(',')+'\nperson@example.com,2021-01,10,1,2,9,Legacy\nperson@example.com,2025-12,9,1,0,10,Legacy';
  const result=parseHistoryCsv('monthly',csv,['person@example.com'],'2026-12-24');
  assert.deepEqual(result.errors,[]);
  assert.equal(result.rows.length,2);
  assert.deepEqual(parseHistoryCsv('monthly',historyCsv('monthly',result.rows),['person@example.com'],'2026-12-24').rows,result.rows);
  assert.equal(parseHistoryCsv('monthly',csv,['person@example.com'],'2026-12-24',result.rows.map(r=>r.key)).errors.length,2);
  assert.equal(parseHistoryCsv('monthly',csv,[],'2026-12-24').errors.length,2);
});

test('history archive rejects invalid and upcoming dates while accepting prior attendance and leave', () => {
  assert.equal(parseHistoryCsv('attendance','email,date,signIn,signOut,status,notes\nperson@example.com,2024-01-01,10:00,19:00,present,', ['person@example.com'],'2026-12-24').errors.length,0);
  assert.equal(parseHistoryCsv('leave','email,startDate,endDate,type,days,status,notes\nperson@example.com,2024-01-01,2024-01-01,casual,1,approved,', ['person@example.com'],'2026-12-24').errors.length,0);
  assert.equal(parseHistoryCsv('holidays','date,name,kind\n2027-01-01,Example,mandatory',[],'2026-12-24').errors.length,1);
});
