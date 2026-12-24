import { repos } from '../../../core/localStorageRepos.ts';
import { assertPermission } from '../../../core/permissions.ts';
import { getNowISTIso, getTodayIST } from '../../../core/dateUtils.ts';
import { createId, getStorageKeys, readStorage, writeStorage } from '../../../core/storage.ts';
import { parseHistoryCsv, type HistoryKind, type HistoryRow } from './adminCsv.ts';

export type ArchivedHistoryRow = HistoryRow & { importedAt: string; importedBy: string };
type Archive = Record<HistoryKind, ArchivedHistoryRow[]>;
const key = getStorageKeys().historicalArchive;
const read = () => readStorage<Archive>(key, {monthly:[],leave:[],attendance:[],holidays:[]});
async function verifyManager(actorId:string) {
  const actor = await repos.employees.getSelf(actorId);
  assertPermission(await repos.roles.getAll(), actor, 'team.manage');
  return actor!;
}
export async function getHistoryArchive(actorId:string) {
  await verifyManager(actorId);
  return read();
}
export async function importHistoryCsv(actorId:string, kind:HistoryKind, csv:string) {
  const actor = await verifyManager(actorId);
  const employees = await repos.employees.getAll(actorId);
  const archive = read();
  const parsed = parseHistoryCsv(kind,csv,employees.map(e=>e.email),getTodayIST(),archive[kind].map(r=>r.key));
  if(parsed.errors.length) throw new Error(parsed.errors.join(' '));
  const importedAt = getNowISTIso();
  archive[kind] = [...archive[kind], ...parsed.rows.map(r=>({...r,importedAt,importedBy:actorId}))];
  writeStorage(key,archive);
  if(read()[kind].length !== archive[kind].length) throw new Error('Archive could not be saved; browser storage may be full.');
  await repos.audit.append({id:createId('aud'),actorId,actorName:actor.name,action:'history.csv_imported',entityType:'historical_archive',entityId:kind,summary:`${actor.name} imported ${parsed.rows.length} ${kind} historical records.`,timestamp:importedAt,newValue:{count:parsed.rows.length}});
  return parsed.rows.length;
}
