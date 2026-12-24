import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { formatDateTimeIST } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import type { AuditEntry } from '../../../../core/types.ts';
import { Card, EmptyState, LoadingSkeleton, PageHeader } from '../../../../ui/components.tsx';

function formatAuditValue(value: AuditEntry['oldValue']): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
    .join(' · ');
}

export function ManagerActivityLog() {
  const { user, dataVersion } = useApp();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    repos.audit.getAll(user.id).then((list) => {
      if (!active) return;
      setEntries(list);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.id, dataVersion]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity log"
        subtitle="Audit trail showing who changed what and when, including previous and updated values"
      />

      <Card padding={false}>
        {loading ? (
          <div className="p-6">
            <LoadingSkeleton rows={6} />
          </div>
        ) : entries.length === 0 ? (
          <EmptyState title="No activity yet" description="Changes to requests, balances, team members, and policies appear here." />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E3EC] bg-[#FAF9FC] text-left text-xs font-medium text-[#5A5568]">
                    <th className="py-3 px-6">When</th>
                    <th className="py-3 px-4">Who</th>
                    <th className="py-3 px-4">Change</th>
                    <th className="py-3 px-4">Old value</th>
                    <th className="py-3 px-6">New value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EEF5]">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="align-top hover:bg-[#FAF9FC]">
                      <td className="py-3.5 px-6 text-xs text-[#5A5568] tabular-nums whitespace-nowrap">
                        {formatDateTimeIST(entry.timestamp)}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#171520] whitespace-nowrap">
                        {entry.actorName}
                      </td>
                      <td className="py-3.5 px-4 text-[#353042]">
                        <div>{entry.summary}</div>
                        <div className="text-xs text-[#7A748A] mt-0.5">{entry.action}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5A5568] max-w-[200px] break-words">
                        {formatAuditValue(entry.oldValue)}
                      </td>
                      <td className="py-3.5 px-6 text-xs text-[#171520] max-w-[220px] break-words">
                        {formatAuditValue(entry.newValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone Expandable Rows */}
            <ul className="md:hidden divide-y divide-[#F0EEF5]">
              {entries.map((entry) => {
                const expanded = expandedId === entry.id;
                return (
                  <li key={entry.id} className="px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : entry.id)}
                      className="w-full flex items-start justify-between gap-3 text-left"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171520]">{entry.summary}</p>
                        <p className="text-xs text-[#5A5568] mt-0.5 tabular-nums">
                          {entry.actorName} · {formatDateTimeIST(entry.timestamp)}
                        </p>
                      </div>
                      {expanded ? <ChevronUp className="w-4 h-4 text-[#847E96] shrink-0" /> : <ChevronDown className="w-4 h-4 text-[#847E96] shrink-0" />}
                    </button>
                    {expanded ? (
                      <dl className="mt-3 pt-3 border-t border-[#F0EEF5] space-y-1.5 text-xs">
                        <div>
                          <dt className="text-[#5A5568]">Old value</dt>
                          <dd className="text-[#171520] mt-0.5 break-words">{formatAuditValue(entry.oldValue)}</dd>
                        </div>
                        <div>
                          <dt className="text-[#5A5568]">New value</dt>
                          <dd className="text-[#171520] mt-0.5 break-words">{formatAuditValue(entry.newValue)}</dd>
                        </div>
                      </dl>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
