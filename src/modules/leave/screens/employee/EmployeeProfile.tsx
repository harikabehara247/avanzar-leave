import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import {
  formatDateRange,
  formatDateTimeIST,
  formatDaysUnit,
  formatShortDate,
} from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { AuditEntry } from '../../../../core/types.ts';
import { EmployeeRecordsPanel } from '../../../records/EmployeeRecordsPanel.tsx';
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  LeaveTypeText,
  PageHeader,
  PhotoUploadCropModal,
  StatusLabel,
  Tabs,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import type { LeaveRequest } from '../../types.ts';

type ProfileTab = 'overview' | 'leave' | 'activity' | 'personal' | 'job' | 'emergency' | 'documents';

export function EmployeeProfile() {
  const { user, leaveTypeConfigs, isModuleEnabled, updateCurrentUser, bumpData, dataVersion } = useApp();
  const { showToast } = useToast();
  const recordsOn = isModuleEnabled('records');

  const [tab, setTab] = useState<ProfileTab>('overview');
  const [photoModal, setPhotoModal] = useState(false);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      repos.leave.getRequests(user.id),
      repos.audit.getAll(user.id).catch(() => []),
    ]).then(([reqs, logs]) => {
      if (!active) return;
      setRequests([...reqs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
      setAudit(logs.filter((l) => l.actorId === user.id || l.entityId === user.id).slice(0, 20));
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  const handlePhotoSave = async (dataUrl: string) => {
    const updated = await repos.employees.updateOwnContact(user.id, { avatarUrl: dataUrl });
    updateCurrentUser(updated);
    bumpData();
    showToast('Profile photo updated.');
  };

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'leave', label: 'Leave' },
    { id: 'activity', label: 'Activity' },
    ...(recordsOn
      ? [
          { id: 'personal' as const, label: 'Personal' },
          { id: 'job' as const, label: 'Job' },
          { id: 'emergency' as const, label: 'Emergency contact' },
          { id: 'documents' as const, label: 'Documents' },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="My profile" subtitle="Your account details and history." />

      {/* Header Card with Photo upload + crop */}
      <Card className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            <Avatar name={user.name} avatarUrl={user.avatarUrl} size="xl" />
            <button
              type="button"
              onClick={() => setPhotoModal(true)}
              aria-label="Change profile photo"
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#6D1ECC] text-white flex items-center justify-center shadow-md hover:bg-[#5B18AD] cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="min-w-0">
            <h2 className="text-[20px] font-semibold text-[#1B1530] truncate">{user.name}</h2>
            <p className="text-[13px] text-[#5F5875] truncate">
              {user.designation} · {user.department}
            </p>
            <p className="text-[12px] text-[#5F5875] mt-1 tabular-nums">
              {user.employeeCode} · {user.joiningDate ? `Joined ${formatShortDate(user.joiningDate)}` : 'Joining date: Setup needed'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#DCFCE7] text-[#166534] text-[12px] font-medium">
            Active
          </span>
          <Button variant="secondary" size="sm" onClick={() => setPhotoModal(true)}>
            Upload photo
          </Button>
        </div>
      </Card>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'overview' ? (
        <Card>
          <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[13px]">
            <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
              <dt className="text-[#5F5875]">Work email</dt>
              <dd className="font-semibold text-[#1B1530] mt-0.5 truncate">{user.email}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
              <dt className="text-[#5F5875]">Department</dt>
              <dd className="font-semibold text-[#1B1530] mt-0.5">{user.department}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
              <dt className="text-[#5F5875]">Designation</dt>
              <dd className="font-semibold text-[#1B1530] mt-0.5">{user.designation}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
              <dt className="text-[#5F5875]">Employee ID</dt>
              <dd className="font-semibold text-[#1B1530] mt-0.5 tabular-nums">{user.employeeCode}</dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
              <dt className="text-[#5F5875]">Joining date</dt>
              <dd className="font-semibold text-[#1B1530] mt-0.5 tabular-nums">
                {user.joiningDate ? formatShortDate(user.joiningDate) : 'Setup needed'}
              </dd>
            </div>
            <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
              <dt className="text-[#5F5875]">Total requests</dt>
              <dd className="font-semibold text-[#1B1530] mt-0.5 tabular-nums">{requests.length}</dd>
            </div>
          </dl>
        </Card>
      ) : null}

      {tab === 'leave' ? (
        <Card padding={false}>
          {requests.length === 0 ? (
            <EmptyState title="No leave requests" description="Requests you submit will appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-left">
                <thead className="bg-[#FAF9FD] border-b border-[#E8E5F0] text-[#5F5875]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Type</th>
                    <th className="px-5 py-3 font-medium">Dates</th>
                    <th className="px-5 py-3 font-medium">Days</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E5F0]">
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3"><LeaveTypeText type={r.type} configs={leaveTypeConfigs} /></td>
                      <td className="px-5 py-3 tabular-nums text-[#1B1530]">{formatDateRange(r.startDate, r.endDate)}</td>
                      <td className="px-5 py-3 tabular-nums text-[#1B1530]">{r.type === 'optional' ? 'Optional' : formatDaysUnit(r.days)}</td>
                      <td className="px-5 py-3"><StatusLabel status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'activity' ? (
        <Card>
          {audit.length === 0 ? (
            <EmptyState title="No recent activity" description="Changes to your leave or profile appear here." />
          ) : (
            <ul className="divide-y divide-[#E8E5F0]">
              {audit.map((ev) => (
                <li key={ev.id} className="py-3 first:pt-0 last:pb-0 text-[13px]">
                  <p className="text-[#1B1530] font-medium">{ev.summary}</p>
                  <p className="text-[12px] text-[#5F5875] mt-0.5 tabular-nums">{formatDateTimeIST(ev.timestamp)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {recordsOn && (tab === 'personal' || tab === 'job' || tab === 'emergency' || tab === 'documents') ? (
        <EmployeeRecordsPanel
          employee={user}
          section={tab}
          onEmployeeUpdated={updateCurrentUser}
        />
      ) : null}

      <PhotoUploadCropModal
        open={photoModal}
        onClose={() => setPhotoModal(false)}
        onSave={handlePhotoSave}
      />
    </div>
  );
}
