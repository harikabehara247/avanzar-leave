import { parseCsvRows, toCsv } from '../../../core/csvUtils.ts';
import { isValidDateStr, isValidMonthKey } from '../../../core/dateUtils.ts';
import type { Employee } from '../../../core/types.ts';
import type { HolidayItem } from '../types.ts';

export const EMPLOYEE_HEADERS = ['name', 'email', 'department', 'designation', 'joiningDate', 'employeeCode'];
export type EmployeeInput = Pick<Employee, 'name'|'email'|'department'|'designation'|'joiningDate'|'employeeCode'>;

export function nextEmployeeCode(taken: string[]): string {
  const used = new Set(taken.map(x => x.trim().toUpperCase()));
  let n = 1;
  while (used.has(`AVZ-${String(n).padStart(3, '0')}`)) n++;
  return `AVZ-${String(n).padStart(3, '0')}`;
}
export function validateEmployeeInput(input: EmployeeInput, existing: EmployeeInput[], today: string): string[] {
  const errors: string[] = [];
  if (!input.name.trim()) errors.push('Name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) errors.push('Enter a valid work email.');
  if (!input.department.trim()) errors.push('Department is required.');
  if (input.joiningDate && (!isValidDateStr(input.joiningDate) || input.joiningDate > today)) errors.push('Joining date must be a valid date on or before today.');
  if (!input.employeeCode.trim()) errors.push('Employee code is required.');
  if (existing.some(e => e.email.toLowerCase() === input.email.trim().toLowerCase())) errors.push('Work email already exists.');
  if (existing.some(e => e.employeeCode.toUpperCase() === input.employeeCode.trim().toUpperCase())) errors.push('Employee code already exists.');
  return errors;
}
export function parseEmployeeCsv(text: string, existing: EmployeeInput[], today: string) {
  const rows = parseCsvRows(text);
  const first = rows.shift();
  if (!first || first.map(s=>s.toLowerCase()).join(',') !== EMPLOYEE_HEADERS.map(s=>s.toLowerCase()).join(',')) return { rows: [], errors: ['Use the supplied CSV template with all six column headers.'] };
  const accepted = [...existing];
  const result: EmployeeInput[] = [], errors: string[] = [];
  for (const [i, row] of rows.entries()) {
    const [name='',email='',department='',designation='',joiningDate='',code=''] = row;
    const input = { name, email: email.toLowerCase(), department, designation, joiningDate, employeeCode: code || nextEmployeeCode(accepted.map(e=>e.employeeCode)) };
    const validation = validateEmployeeInput(input, accepted, today);
    if (row.length !== 6) validation.push('Expected exactly six columns.');
    if (validation.length) errors.push(`Row ${i+2}: ${validation.join(' ')}`);
    else { result.push(input); accepted.push(input); }
  }
  if (!rows.length) errors.push('No employee rows found.');
  return { rows: result, errors };
}

export const HOLIDAY_HEADERS = ['date','name','kind'];
export function parseHolidayCsv(text: string, year: number, cutoff: string) {
  const rows = parseCsvRows(text);
  const first = rows.shift();
  const errors: string[] = [], items: Omit<HolidayItem,'id'>[] = [];
  if (!first || first.map(s=>s.toLowerCase()).join(',') !== HOLIDAY_HEADERS.join(',')) return { items, errors: ['Expected date,name,kind header.'] };
  const keys = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const [date='',name='',raw=''] = row;
    const kind = raw.toLowerCase();
    if (row.length !== 3 || !isValidDateStr(date) || !date.startsWith(`${year}-`) || !name || (kind !== 'mandatory' && kind !== 'optional')) {
      errors.push(`Row ${i+2}: valid date in ${year}, name and mandatory/optional type required.`); continue;
    }
    if (date < cutoff) { errors.push(`Row ${i+2}: historical date is locked. Use Historical archive for earlier calendar records.`); continue; }
    const key = date+'|'+kind;
    if (keys.has(key)) { errors.push(`Row ${i+2}: duplicate date and type.`); continue; }
    keys.add(key); items.push({date,name,kind});
  }
  if (!rows.length) errors.push('No holiday rows found.');
  return {items,errors};
}
export function mergeHolidayImport(existing: HolidayItem[], incoming: Omit<HolidayItem,'id'>[], makeId:()=>string): HolidayItem[] {
  const next = [...existing];
  for (const h of incoming) {
    const index = next.findIndex(x=>x.date===h.date && x.kind===h.kind);
    if (index >= 0) next[index] = {...next[index],name:h.name};
    else next.push({...h,id:makeId()});
  }
  return next.sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind));
}

export const HISTORY_SCHEMAS = {
  monthly: ['email','month','openingBalance','credited','leaveTaken','closingBalance','notes'],
  leave: ['email','startDate','endDate','type','days','status','notes'],
  attendance: ['email','date','signIn','signOut','status','notes'],
  holidays: ['date','name','kind'],
} as const;
export type HistoryKind = keyof typeof HISTORY_SCHEMAS;
export interface HistoryRow { key:string; fields:string[] }
export function parseHistoryCsv(kind: HistoryKind, text:string, knownEmails:string[], today:string, existingKeys:string[] = []) {
  const header = HISTORY_SCHEMAS[kind], raw = parseCsvRows(text), first = raw.shift();
  const errors:string[] = [], rows:HistoryRow[] = [], keys = new Set(existingKeys);
  if (!first || first.map(s=>s.toLowerCase()).join(',') !== header.map(s=>s.toLowerCase()).join(',')) return {rows,errors:['CSV header must match the selected template exactly.']};
  const emailSet = new Set(knownEmails.map(e=>e.toLowerCase()));
  const past = (s:string) => isValidDateStr(s) && s < today && Number(s.slice(0,4)) >= 1900;
  const num = (s:string) => s!=='' && Number.isFinite(Number(s)) && Number(s)>=0;
  const time = (s:string) => !s || /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  for (const [i, input] of raw.entries()) {
    const f = [...input], err:string[] = [];
    if (f.length!==header.length) {errors.push(`Row ${i+2}: expected ${header.length} fields.`); continue;}
    if(kind!=='holidays'){ f[0]=f[0].toLowerCase(); if(!emailSet.has(f[0])) err.push('Employee email not found'); }
    let key='';
    if(kind==='monthly'){
      if(!isValidMonthKey(f[1]) || f[1]>=today.slice(0,7)) err.push('Use a completed month (YYYY-MM, 2000–2100)');
      if(!f.slice(2,6).every(num)) err.push('Four non-negative balance/day values required');
      key=f.slice(0,2).join('|');
    } else if(kind==='leave'){
      if(!past(f[1]) || !past(f[2]) || f[2]<f[1]) err.push('Valid past start/end dates required');
      if(!['casual','sick','paid','optional'].includes(f[3]) || !num(f[4]) || Number(f[4])<=0 || !['approved','rejected','withdrawn','pending'].includes(f[5])) err.push('Valid leave type, positive days and status required');
      key=f.slice(0,4).join('|')+'|'+f[4]+'|'+f[5];
    } else if(kind==='attendance'){
      if(!past(f[1]) || !time(f[2]) || !time(f[3]) || !f[4]) err.push('Valid past date, HH:MM times (or blank), and status required');
      if(f[2]&&f[3]&&f[3]<f[2]) err.push('Sign-out must follow sign-in');
      key=f.slice(0,2).join('|');
    } else {
      if(!past(f[0]) || !f[1] || !['mandatory','optional'].includes(f[2])) err.push('Valid past date, name and holiday type required');
      key=f[0]+'|'+f[2];
    }
    if(keys.has(key)) err.push('Record already exists in the archive or this file');
    if(err.length) errors.push(`Row ${i+2}: ${err.join('; ')}.`);
    else {keys.add(key); rows.push({key,fields:f});}
  }
  if(!raw.length) errors.push('No historical records found.');
  return {rows,errors};
}
export function historyCsv(kind:HistoryKind, rows:HistoryRow[]) {
  return toCsv([...HISTORY_SCHEMAS[kind]],rows.map(r=>r.fields));
}
