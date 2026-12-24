import { useMemo, useState } from 'react';
import { Download, Lock, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { downloadTextFile, toCsv } from '../../../../core/csvUtils.ts';
import { formatDayMonthWeekday, getTodayIST, isValidDateStr, toMonthKey } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import { createId } from '../../../../core/storage.ts';
import { AlertBox, Button, Card, ConfirmDialog, Field, Input, Modal, SectionTitle, Select, Textarea } from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { HOLIDAY_HEADERS, mergeHolidayImport, parseHolidayCsv } from '../../admin/adminCsv.ts';
import { saveHolidayYearPreservingPast } from '../../data/leaveService.ts';
import type { HolidayItem, HolidayListYear } from '../../types.ts';

export function ManagerHolidayCalendar({lists}:{lists:HolidayListYear[]}) {
 const {user,bumpData,navigate}=useApp(); const {showToast}=useToast();
 const currentYear=Number(getTodayIST().slice(0,4)), cutoff=toMonthKey(getTodayIST())+'-01';
 const [year,setYear]=useState(currentYear),[draft,setDraft]=useState<HolidayItem|null>(null),[editing,setEditing]=useState(false),[csvOpen,setCsvOpen]=useState(false),[csv,setCsv]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState(''),[remove,setRemove]=useState<HolidayItem|null>(null);
 const rows=useMemo(()=>[...(lists.find(l=>l.year===year)?.holidays??[])].sort((a,b)=>a.date.localeCompare(b.date)),[lists,year]);
 const preview=useMemo(()=>parseHolidayCsv(csv,year,cutoff),[csv,year,cutoff]);
 const readCurrent=async()=> (await repos.leave.getHolidayLists()).find(l=>l.year===year)?.holidays??[];
 async function persist(next:HolidayItem[]){
   await saveHolidayYearPreservingPast({actor:user,year,holidays:next});
   bumpData(); showToast(`${year} holiday calendar saved.`);
 }
 async function action(fn:()=>Promise<void>){
   setSaving(true);setError('');
   try{await fn();}catch(e){setError(e instanceof Error?e.message:'Unable to save calendar.');}finally{setSaving(false);}
 }
 function openNew(){setError('');setEditing(false);setDraft({id:createId('hol'),date:year===currentYear?getTodayIST():`${year}-01-01`,name:'',kind:'mandatory'});}
 function openEdit(h:HolidayItem){setError('');setEditing(true);setDraft({...h});}
 function saveDraft(){if(!draft)return;void action(async()=>{
   if(!draft.name.trim()||!isValidDateStr(draft.date)||!draft.date.startsWith(`${year}-`)||draft.date<cutoff)throw new Error('Enter a holiday name and a valid date in this year on or after the current month.');
   const latest=await readCurrent();
   const old=latest.find(h=>h.id===draft.id);
   if(editing&&(!old||old.date<cutoff))throw new Error('This holiday is no longer editable.');
   if(latest.some(h=>h.id!==draft.id&&h.date===draft.date&&h.kind===draft.kind))throw new Error('A holiday with this date and type already exists.');
   await persist([...latest.filter(h=>h.id!==draft.id),{...draft,name:draft.name.trim()}]);setDraft(null);
 });}
 return <Card className="space-y-4">
  <SectionTitle subtitle="Add holidays individually, edit current or future holidays, and plan a calendar for any coming year.">Manage holiday calendar</SectionTitle>
  <div className="flex flex-wrap gap-2 items-end"><div className="w-40"><Field label="Calendar year" htmlFor="calendar-year"><Select id="calendar-year" value={year} onChange={e=>{setYear(Number(e.target.value));setError('');setCsv('');}}>{Array.from(new Set([...lists.map(l=>l.year),...Array.from({length:12},(_,i)=>currentYear+i-1)])).sort((a,b)=>a-b).map(y=><option key={y} value={y}>{y}</option>)}</Select></Field></div><Button disabled={year<currentYear} onClick={openNew}><Plus className="w-4 h-4"/> Add holiday</Button><Button variant="secondary" disabled={year<currentYear} onClick={()=>{setCsvOpen(true);setError('');}}><Upload className="w-4 h-4"/> Import CSV</Button><Button variant="secondary" disabled={!rows.length} onClick={()=>downloadTextFile(`holidays-${year}.csv`,toCsv(HOLIDAY_HEADERS,rows.map(h=>[h.date,h.name,h.kind])))}><Download className="w-4 h-4"/> Export CSV</Button></div>
  <AlertBox tone="info">Earlier months are locked to protect attendance and leave history. Import historical holiday calendars into <button className="underline cursor-pointer font-medium" onClick={()=>navigate('/manager/history')}>Historical data</button>. Current and future calendar changes may affect leave calculations; review impacted requests after saving.</AlertBox>
  {error&&!draft&&!csvOpen?<AlertBox tone="error">{error}</AlertBox>:null}
  <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-[#FAF9FD] text-left text-[#5F5875]"><tr><th className="p-3">Date</th><th className="p-3">Holiday</th><th className="p-3">Type</th><th className="p-3 text-right">Actions</th></tr></thead><tbody>{rows.map(h=><tr key={h.id} className="border-t border-[#E8E5F0]"><td className="p-3 whitespace-nowrap">{formatDayMonthWeekday(h.date)}</td><td className="p-3">{h.name}</td><td className="p-3 capitalize">{h.kind}</td><td className="p-3 text-right">{h.date<cutoff?<span className="inline-flex gap-1 items-center text-xs text-[#5F5875]"><Lock className="w-3 h-3"/>Locked</span>:<div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={()=>openEdit(h)}><Pencil className="w-3.5 h-3.5"/> Edit</Button><Button size="sm" variant="ghost" onClick={()=>{setError('');setRemove(h);}}><Trash2 className="w-3.5 h-3.5"/> Remove</Button></div>}</td></tr>)}</tbody></table></div>
  {!rows.length?<p className="text-sm text-center py-6 text-[#5F5875]">No holidays for {year}. Add a holiday or import a CSV to plan the calendar.</p>:null}
  <Modal open={!!draft} title={editing?'Edit holiday':'Add holiday'} onClose={()=>setDraft(null)} footer={<><Button variant="secondary" onClick={()=>setDraft(null)}>Cancel</Button><Button loading={saving} onClick={saveDraft}>Save holiday</Button></>}>
   {draft?<div className="space-y-4">{error?<AlertBox tone="error">{error}</AlertBox>:null}<Field label="Holiday name" htmlFor="holiday-name"><Input id="holiday-name" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></Field><Field label="Date" htmlFor="holiday-date"><Input id="holiday-date" type="date" min={year===currentYear?cutoff:`${year}-01-01`} max={`${year}-12-31`} value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></Field><Field label="Holiday type" htmlFor="holiday-kind"><Select id="holiday-kind" value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value as HolidayItem['kind']})}><option value="mandatory">Mandatory</option><option value="optional">Optional</option></Select></Field></div>:null}
  </Modal>
  <Modal open={csvOpen} title={`Import ${year} holiday calendar`} onClose={()=>{setCsvOpen(false);setCsv('');}} footer={<><Button variant="secondary" onClick={()=>{setCsvOpen(false);setCsv('');}}>Cancel</Button><Button disabled={!preview.items.length||!!preview.errors.length} loading={saving} onClick={()=>void action(async()=>{const latest=await readCurrent();await persist(mergeHolidayImport(latest,preview.items,()=>createId('hol')));setCsvOpen(false);setCsv('');})}>Import {preview.items.length} holidays</Button></>}>
   <p className="text-sm text-[#5F5875] mb-3">Import merges by date and type. Matching entries update their name; all other entries are retained.</p><div className="flex flex-wrap gap-2 mb-3"><Button variant="secondary" size="sm" onClick={()=>downloadTextFile('holiday-template.csv',toCsv(HOLIDAY_HEADERS,[[year===currentYear?getTodayIST():`${year}-01-01`,'Example holiday','mandatory']]))}><Download className="w-4 h-4"/> Template</Button><label className="flex items-center gap-2 rounded-lg border px-3 cursor-pointer text-sm"><Upload className="w-4 h-4"/>Upload CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={async e=>{const f=e.target.files?.[0];if(f)setCsv(await f.text());}}/></label></div><Textarea aria-label="Holiday CSV" rows={5} value={csv} onChange={e=>setCsv(e.target.value)} placeholder="date,name,kind"/>
   {csv.trim()?<div className="mt-3 space-y-2"><AlertBox tone={preview.errors.length?'error':'success'}>{preview.errors.length?preview.errors.join(' '):`${preview.items.length} records ready.`}</AlertBox><ul className="text-sm max-h-40 overflow-auto">{preview.items.map(h=><li key={h.date+h.kind}>{h.date} · {h.name} · {h.kind}</li>)}</ul></div>:null}{error?<AlertBox tone="error">{error}</AlertBox>:null}
  </Modal>
  <ConfirmDialog open={!!remove} title="Remove holiday?" message={`Remove ${remove?.name??''} from this year's calendar? Other records stay in place.`} confirmLabel="Remove" destructive loading={saving} onCancel={()=>setRemove(null)} onConfirm={()=>void action(async()=>{if(!remove)return;const latest=await readCurrent();if(remove.date<cutoff)throw new Error('Historical holiday is locked.');await persist(latest.filter(h=>h.id!==remove.id));setRemove(null);})}/>
 </Card>;
}
