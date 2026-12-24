import { useMemo, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { downloadTextFile, toCsv } from '../../../../core/csvUtils.ts';
import { getTodayIST, getNowISTIso } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import { createId } from '../../../../core/storage.ts';
import type { Employee } from '../../../../core/types.ts';
import { AlertBox, Button, Modal, Textarea } from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import { EMPLOYEE_HEADERS, parseEmployeeCsv } from '../../admin/adminCsv.ts';

export function ManagerEmployeeImport({employees,open,onClose}:{employees:Employee[];open:boolean;onClose:()=>void}) {
  const {user,bumpData}=useApp(); const {showToast}=useToast();
  const [csv,setCsv]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const parsed=useMemo(()=>parseEmployeeCsv(csv,employees,getTodayIST()),[csv,employees]);
  const close=()=>{setCsv('');setError('');onClose();};
  async function submit(){
    setSaving(true);setError('');
    try {
      const latest=await repos.employees.getAll(user.id);
      const checked=parseEmployeeCsv(csv,latest,getTodayIST());
      if(checked.errors.length) throw new Error(checked.errors.join(' '));
      const created=await repos.employees.createBatch(user.id,checked.rows.map(e=>({...e,designation:e.designation||'Team Member',roleId:'employee',active:true})));
      await repos.audit.append({id:createId('aud'),actorName:user.name,actorId:user.id,action:'employee.csv_imported',entityType:'employee',entityId:'batch',summary:`Imported ${created.length} employees.`,timestamp:getNowISTIso(),newValue:{count:created.length}});
      bumpData();showToast(`${created.length} employees added. Complete their opening balance setup next.`);close();
    } catch(e){setError(e instanceof Error?e.message:'Import failed.');} finally{setSaving(false);}
  }
  return <Modal open={open} title="Import employees (CSV)" onClose={close} footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button loading={saving} disabled={!parsed.rows.length||!!parsed.errors.length} onClick={submit}>Import {parsed.rows.length} employees</Button></>}>
    <p className="text-sm text-[#5F5875] mb-3">Add new employee records in bulk. Existing employees are never overwritten. All new accounts have employee access only.</p>
    <div className="flex flex-wrap gap-2 mb-4"><Button variant="secondary" size="sm" onClick={()=>downloadTextFile('employee-import-template.csv',toCsv(EMPLOYEE_HEADERS,[['Example Person','person@example.com','Operations','Team Member',getTodayIST(),'']]))}><Download className="w-4 h-4"/> Template</Button>
    <label className="inline-flex gap-2 cursor-pointer items-center border rounded-lg px-3 text-sm"><Upload className="w-4 h-4"/> Upload CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={async e=>{const f=e.target.files?.[0]; if(f)setCsv(await f.text());}}/></label></div>
    <Textarea aria-label="Employee CSV" rows={6} value={csv} onChange={e=>setCsv(e.target.value)} placeholder={EMPLOYEE_HEADERS.join(',')} />
    {csv.trim() ? <div className="mt-3 space-y-2"><AlertBox tone={parsed.errors.length?'error':'success'}>{parsed.errors.length?parsed.errors.join(' '):`${parsed.rows.length} valid new records ready to import.`}</AlertBox>
    <ul className="max-h-44 overflow-auto text-sm divide-y divide-[#E8E5F0]">{parsed.rows.map(r=><li key={r.email} className="py-2">{r.name} · {r.department} · {r.employeeCode}</li>)}</ul></div>:null}
    {error?<AlertBox tone="error">{error}</AlertBox>:null}
  </Modal>;
}
