import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Upload } from 'lucide-react';
import { useApp } from '../../../../app/AppContext.tsx';
import { parseCsvRows } from '../../../../core/csvUtils.ts';
import { getNowISTIso, getTodayIST, isValidMonthKey, toMonthKey } from '../../../../core/dateUtils.ts';
import { repos } from '../../../../core/localStorageRepos.ts';
import { createId } from '../../../../core/storage.ts';
import type { Employee } from '../../../../core/types.ts';
import {
  AlertBox,
  Button,
  Card,
  Field,
  PageHeader,
  SectionTitle,
  Textarea,
} from '../../../../ui/components.tsx';
import { useToast } from '../../../../ui/ToastProvider.tsx';
import type { OpeningBalanceEntry } from '../../types.ts';

interface PreviewRow {
  rowNumber: number;
  email: string;
  month: string;
  balanceRaw: string;
  reason: string;
  employee?: Employee;
  balance?: number;
  errors: string[];
}

const SAMPLE_CSV = `email,effectiveMonth,balance,reason
person@company.com,2026-12,9.5,December opening balance verified`;

export function ManagerImportBalances() {
  const { user, bumpData } = useApp();
  const { showToast } = useToast();
  const currentMonth = toMonthKey(getTodayIST());

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [csvText, setCsvText] = useState('');
  const [previewed, setPreviewed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    repos.employees.getAll(user.id).then(setEmployees);
  }, [user.id]);

  const parsedRows = useMemo<PreviewRow[]>(() => {
    if (!csvText.trim()) return [];
    const rows = parseCsvRows(csvText);
    if (rows.length === 0) return [];

    // Detect header row
    const firstLower = rows[0].map((c) => c.toLowerCase());
    const hasHeader =
      firstLower.some((c) => c.includes('email')) || firstLower.some((c) => c.includes('balance'));
    const dataRows = hasHeader ? rows.slice(1) : rows;

    const byEmail = new Map<string, Employee>();
    for (const e of employees) byEmail.set(e.email.toLowerCase(), e);

    return dataRows.map((cols, i) => {
      const rowNumber = hasHeader ? i + 2 : i + 1;
      const email = (cols[0] ?? '').trim();
      const month = (cols[1] ?? currentMonth).trim();
      const balanceRaw = (cols[2] ?? '').trim();
      const reason = (cols[3] ?? '').trim();
      const errors: string[] = [];

      const employee = byEmail.get(email.toLowerCase());
      if (!email) errors.push('Missing email');
      else if (!employee) errors.push('Employee email not found');

      if (!isValidMonthKey(month)) errors.push('Month must be YYYY-MM');

      const num = Number(balanceRaw);
      if (balanceRaw === '' || !Number.isFinite(num) || num < 0) {
        errors.push('Balance must be a number >= 0');
      }

      if (!reason) errors.push('Reason is required');

      return {
        rowNumber,
        email,
        month,
        balanceRaw,
        reason,
        employee,
        balance: Number.isFinite(num) ? Math.round(num * 100) / 100 : undefined,
        errors,
      };
    });
  }, [csvText, employees, currentMonth]);

  const validRows = parsedRows.filter((r) => r.errors.length === 0);
  const errorCount = parsedRows.length - validRows.length;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
      setPreviewed(true);
    };
    reader.readAsText(file);
  };

  const handleConfirm = async () => {
    if (validRows.length === 0) return;
    setSaving(true);
    try {
      const now = getNowISTIso();
      const entries: OpeningBalanceEntry[] = validRows.map((row) => ({
        id: createId('ob'),
        employeeId: row.employee!.id,
        effectiveMonth: row.month,
        balance: row.balance!,
        reason: row.reason,
        source: 'import',
        updatedAt: now,
        updatedById: user.id,
      }));
      await repos.leave.saveOpeningBalancesBatch(user.id, entries);
      await repos.audit.append({
        id: createId('aud'),
        actorId: user.id,
        actorName: user.name,
        action: 'balance.csv_imported',
        entityType: 'opening_balance',
        entityId: 'batch',
        summary: `${user.name} imported ${entries.length} opening balance rows from CSV.`,
        oldValue: null,
        newValue: { count: entries.length },
        timestamp: now,
      });
      bumpData();
      setCsvText('');
      setPreviewed(false);
      showToast(`Imported ${entries.length} opening balance ${entries.length === 1 ? 'row' : 'rows'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import balances"
        subtitle="Upload or paste opening balances as CSV. An opening balance already includes that month’s leave credit."
      />

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle>CSV input</SectionTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setCsvText(SAMPLE_CSV);
                setPreviewed(true);
              }}
            >
              Load an example
            </Button>
            <label className="inline-flex items-center gap-2 h-9 px-3 text-sm font-medium rounded-lg border border-[#D8D4E2] bg-white hover:bg-[#F6F6F9] cursor-pointer">
              <Upload className="w-4 h-4" aria-hidden="true" />
              Upload CSV
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileUpload} />
            </label>
          </div>
        </div>

        <Field
          label="Paste CSV rows"
          htmlFor="csv-import-input"
          hint="Columns: email, effectiveMonth (YYYY-MM), balance, reason"
        >
          <Textarea
            id="csv-import-input"
            rows={6}
            className="font-mono text-xs"
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreviewed(false);
            }}
            placeholder={SAMPLE_CSV}
          />
        </Field>

        <Button
          variant="secondary"
          disabled={!csvText.trim()}
          onClick={() => setPreviewed(true)}
        >
          Preview import
        </Button>
      </Card>

      {previewed && parsedRows.length > 0 ? (
        <Card padding={false}>
          <div className="p-4 md:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E5E3EC]">
            <div>
              <h2 className="text-[18px] font-semibold text-[#171520]">Preview ({parsedRows.length} rows)</h2>
              <p className="text-xs text-[#5A5568] mt-0.5 tabular-nums">
                {validRows.length} valid · {errorCount} with errors
              </p>
            </div>
            <Button
              loading={saving}
              disabled={validRows.length === 0 || errorCount > 0}
              onClick={handleConfirm}
            >
              Confirm import ({validRows.length})
            </Button>
          </div>

          {errorCount > 0 ? (
            <div className="px-4 md:px-6 pt-4">
              <AlertBox tone="error">
                Fix {errorCount} {errorCount === 1 ? 'row' : 'rows'} with errors before confirming import.
              </AlertBox>
            </div>
          ) : null}

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E5E3EC] bg-[#FAF9FC] text-left text-xs font-medium text-[#5A5568]">
                  <th className="py-2.5 px-6">Row</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Month</th>
                  <th className="py-2.5 px-4 text-right">Balance</th>
                  <th className="py-2.5 px-4">Reason</th>
                  <th className="py-2.5 px-6">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EEF5]">
                {parsedRows.map((row) => (
                  <tr key={row.rowNumber} className={row.errors.length > 0 ? 'bg-[#FEF2F2]/60' : ''}>
                    <td className="py-3 px-6 tabular-nums text-[#5A5568]">{row.rowNumber}</td>
                    <td className="py-3 px-4 text-[#171520]">
                      <div>{row.email || '—'}</div>
                      {row.employee ? (
                        <div className="text-xs text-[#5A5568]">{row.employee.name}</div>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 tabular-nums">{row.month || '—'}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">{row.balanceRaw || '—'}</td>
                    <td className="py-3 px-4 text-[#4A4557]">{row.reason || '—'}</td>
                    <td className="py-3 px-6">
                      {row.errors.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Ready
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-[#B91C1C]">
                          {row.errors.join('; ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
