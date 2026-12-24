import { useEffect, useMemo, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { downloadTextFile, toCsv } from '../../../../core/csvUtils.ts';
import { getTodayIST } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import { AlertBox, Button, Card, Field, Input, PageHeader, Select, Textarea } from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { getHistoryArchive, importHistoryCsv, type ArchivedHistoryRow } from '../../admin/archiveService.ts';
import { HISTORY_SCHEMAS, historyCsv, parseHistoryCsv, type HistoryKind } from '../../admin/adminCsv.ts';

const names:Record<HistoryKind,string>={monthly:'Monthly leave balances and totals',leave:'Individual leave records',attendance:'Daily attendance records',holidays:'Historical holiday calendars'};
const examples:Record<HistoryKind,string[]>={monthly:['person@example.com','2025-01','10','1','2','9','Legacy register'],leave:['person@example.com','2025-01-10','2025-01-10','casual','1','approved','Legacy register'],attendance:['person@example.com','2025-01-10','10:00','19:00','present','Legacy register'],holidays:['2025-01-26','Republic Day','mandatory']};
export function ManagerHistoryArchive(){
 const {user,bumpData,navigate}=useApp();const {showToast}=useToast();
 const [kind,setKind]=useState<HistoryKind>('monthly'),[csv,setCsv]=useState(''),[emails,setEmails]=useState<string[]>([]),[archive,setArchive]=useState<Record<HistoryKind,ArchivedHistoryRow[]>>({monthly:[],leave:[],attendance:[],holidays:[]}),[saving,setSaving]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState('');
 async function reload(){const [a,e]=await Promise.all([getHistoryArchive(user.id),repos.employees.getAll(user.id)]);setArchive(a);setEmails(e.map(x=>x.email));setReady(true);}
 useEffect(()=>{reload().catch(e=>setError(String(e)));},[user.id]);
 const parsed=useMemo(()=>parseHistoryCsv(kind,csv,emails,getTodayIST(),archive[kind].map(r=>r.key)),[kind,csv,emails,archive]);
 const shown=archive[kind].filter(r=>r.fields.join(' ').toLowerCase().includes(filter.toLowerCase()));
 async function save(){setSaving(true);setError('');try{const count=await importHistoryCsv(user.id,kind,csv);await reload();setCsv('');bumpData();showToast(`Imported ${count} historical records.`);}catch(e){setError(e instanceof Error?e.message:'Import failed.');}finally{setSaving(false);}}
 return <div className="space-y-5">
  <PageHeader title="Historical data & imports" subtitle="Import company records for previous months and years, and export the archived history." action={<Button variant="secondary" onClick={()=>navigate('/manager/import')}>Import live opening balances</Button>}/>
  <AlertBox tone="info">This historical archive preserves records as supplied, without generating missing attendance, recalculating prior balances or changing live approvals. Import the reconciled opening balance separately to establish the live ledger. Data is stored in this browser only.</AlertBox>
  {error?<AlertBox tone="error">{error}</AlertBox>:null}
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{(Object.keys(names) as HistoryKind[]).map(k=><button key={k} type="button" onClick={()=>{setKind(k);setCsv('');setFilter('');}} className={`text-left rounded-xl p-4 border cursor-pointer ${kind===k?'border-[#6D1ECC] bg-[#F3EEFF]':'border-[#E8E5F0] bg-white'}`}><p className="text-sm font-medium">{names[k]}</p><p className="mt-2 text-xl font-semibold">{archive[k].length}</p></button>)}</div>
  <Card className="space-y-4">
   <Field label="Record type" htmlFor="history-kind"><Select id="history-kind" value={kind} onChange={e=>{setKind(e.target.value as HistoryKind);setCsv('');setFilter('');}}>{(Object.keys(names) as HistoryKind[]).map(k=><option value={k} key={k}>{names[k]}</option>)}</Select></Field>
   <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={()=>downloadTextFile(`historical-${kind}-template.csv`,toCsv([...HISTORY_SCHEMAS[kind]],[examples[kind]]))}><Download className="w-4 h-4"/> Download template</Button><label className="inline-flex items-center gap-2 rounded-lg border px-3 cursor-pointer text-sm"><Upload className="w-4 h-4"/> Upload CSV<input className="sr-only" type="file" accept=".csv,text/csv" onChange={async e=>{const f=e.target.files?.[0];if(f)setCsv(await f.text());}}/></label></div>
   <Field label="CSV data" htmlFor="history-csv" hint="Add employees to Team first. Duplicate records are rejected. Dates must be in the past; monthly records must belong to completed months."><Textarea id="history-csv" rows={6} value={csv} onChange={e=>setCsv(e.target.value)} placeholder={[HISTORY_SCHEMAS[kind].join(','),examples[kind].join(',')].join('\n')}/></Field>
   {csv.trim()?<><AlertBox tone={parsed.errors.length?'error':'success'}>{parsed.errors.length?parsed.errors.join(' '):`${parsed.rows.length} valid records ready to archive.`}</AlertBox><div className="overflow-auto max-h-48"><table className="text-xs w-full"><thead><tr>{HISTORY_SCHEMAS[kind].map(h=><th key={h} className="text-left p-2">{h}</th>)}</tr></thead><tbody>{parsed.rows.slice(0,50).map(r=><tr key={r.key} className="border-t">{r.fields.map((c,i)=><td key={i} className="p-2 whitespace-nowrap">{c}</td>)}</tr>)}</tbody></table></div></>:null}
   <Button loading={saving} disabled={!ready||!parsed.rows.length||!!parsed.errors.length} onClick={save}>Confirm import ({parsed.rows.length})</Button>
  </Card>
  <Card className="space-y-3"><div className="flex flex-wrap gap-2 justify-between items-center"><h2 className="font-semibold">Archived records ({shown.length})</h2><Button disabled={!shown.length} onClick={()=>downloadTextFile(`historical-${kind}.csv`,historyCsv(kind,shown))}><Download className="w-4 h-4"/> Export CSV</Button></div><Input placeholder="Filter by email, month, year or status" value={filter} onChange={e=>setFilter(e.target.value)}/><div className="overflow-auto max-h-[500px]"><table className="text-sm w-full"><thead className="bg-[#FAF9FD] sticky top-0"><tr>{HISTORY_SCHEMAS[kind].map(h=><th key={h} className="text-left p-3 whitespace-nowrap">{h}</th>)}</tr></thead><tbody>{shown.map(r=><tr key={r.key} className="border-t border-[#E8E5F0]">{r.fields.map((c,i)=><td key={i} className="p-2 whitespace-nowrap">{c}</td>)}</tr>)}</tbody></table></div>{!shown.length?<p className="text-sm text-[#5F5875]">No matching historical records.</p>:null}</Card>
 </div>;
}
