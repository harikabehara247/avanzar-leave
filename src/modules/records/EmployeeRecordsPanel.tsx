import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileUp,
  Paperclip,
  Send,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../app/AppContext.tsx';
import {
  daysBetween,
  formatShortDate,
  getNowISTIso,
  getTodayIST,
} from '../../core/dateUtils.ts';
import {
  deleteFileFromIdb,
  formatBytes,
  getFileFromIdb,
  saveFileToIdb,
} from '../../core/indexedDb.ts';
import { repos } from '../../core/localStorageRepos.ts';
import { createId } from '../../core/storage.ts';
import type {
  Employee,
  EmployeeDocument,
  ProfileChangeRequest,
} from '../../core/types.ts';
import {
  AlertBox,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../../ui/components.tsx';
import { useToast } from '../../ui/ToastProvider.tsx';

export function EmployeeRecordsPanel({
  employee,
  section,
  canEditAll = false,
  onEmployeeUpdated,
}: {
  employee: Employee;
  section: 'personal' | 'job' | 'emergency' | 'documents';
  canEditAll?: boolean;
  onEmployeeUpdated?: (emp: Employee) => void;
}) {
  const { user, bumpData, dataVersion } = useApp();
  const { showToast } = useToast();
  const today = getTodayIST();

  const [docs, setDocs] = useState<EmployeeDocument[]>([]);
  const [changeRequests, setChangeRequests] = useState<ProfileChangeRequest[]>([]);
  const [saving, setSaving] = useState(false);

  // Contact form
  const [phone, setPhone] = useState(employee.phone ?? '');
  const [address, setAddress] = useState(employee.address ?? '');
  const [emName, setEmName] = useState(employee.emergencyContact?.name ?? '');
  const [emPhone, setEmPhone] = useState(employee.emergencyContact?.phone ?? '');
  const [emRel, setEmRel] = useState(employee.emergencyContact?.relationship ?? '');

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<EmployeeDocument['category']>('id_proof');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docError, setDocError] = useState('');

  // Change request modal (employees request edits to non-contact fields)
  const [reqOpen, setReqOpen] = useState(false);
  const [reqField, setReqField] = useState('designation');
  const [reqValue, setReqValue] = useState('');
  const [reqReason, setReqReason] = useState('');

  useEffect(() => {
    setPhone(employee.phone ?? '');
    setAddress(employee.address ?? '');
    setEmName(employee.emergencyContact?.name ?? '');
    setEmPhone(employee.emergencyContact?.phone ?? '');
    setEmRel(employee.emergencyContact?.relationship ?? '');
  }, [employee]);

  useEffect(() => {
    let active = true;
    Promise.all([
      repos.records.getDocuments(user.id, employee.id),
      repos.records.getProfileChangeRequests(user.id),
    ]).then(([d, cr]) => {
      if (!active) return;
      setDocs(d);
      setChangeRequests(cr.filter((r) => r.employeeId === employee.id));
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [user.id, employee.id, dataVersion]);

  const handleSaveContact = async () => {
    setSaving(true);
    try {
      const emergencyContact =
        emName.trim() || emPhone.trim() || emRel.trim()
          ? { name: emName.trim(), relationship: emRel.trim(), phone: emPhone.trim() }
          : undefined;
      const patch = {
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        emergencyContact,
      };
      const updated = canEditAll
        ? await repos.employees.update(user.id, employee.id, patch)
        : await repos.employees.updateOwnContact(user.id, patch);
      onEmployeeUpdated?.(updated);
      bumpData();
      showToast('Contact details saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save details.', { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async () => {
    setDocError('');
    if (!docTitle.trim()) {
      setDocError('Enter a document title.');
      return;
    }
    if (!docFile) {
      setDocError('Choose a PDF, JPG, or PNG file.');
      return;
    }
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(docFile.type)) {
      setDocError('Only PDF, JPG, or PNG files are allowed.');
      return;
    }
    if (docFile.size > 2 * 1024 * 1024) {
      setDocError('File must be 2 MB or smaller.');
      return;
    }

    setSaving(true);
    try {
      const docId = createId('doc');
      await saveFileToIdb(docId, docFile);
      const doc: EmployeeDocument = {
        id: docId,
        employeeId: employee.id,
        title: docTitle.trim(),
        category: docType,
        fileName: docFile.name,
        mimeType: docFile.type,
        sizeBytes: docFile.size,
        issueDate: issueDate || today,
        expiryDate: expiryDate || undefined,
        hasStoredBlob: true,
        uploadedById: user.id,
        uploadedAt: getNowISTIso(),
      };
      await repos.records.saveDocument(user.id, doc);
      setDocs((prev) => [doc, ...prev]);
      setUploadOpen(false);
      setDocTitle('');
      setIssueDate('');
      setExpiryDate('');
      setDocFile(null);
      bumpData();
      showToast('Document saved.');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to save document.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async (doc: EmployeeDocument) => {
    const stored = await getFileFromIdb(doc.id);
    if (!stored) {
      showToast('This document has no file attached.', { tone: 'warning' });
      return;
    }
    const url = URL.createObjectURL(stored.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDeleteDoc = async (doc: EmployeeDocument) => {
    await repos.records.deleteDocument(user.id, doc.id);
    await deleteFileFromIdb(doc.id).catch(() => {});
    setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    bumpData();
    showToast('Document removed.');
  };

  const handleSubmitChangeRequest = async () => {
    if (!reqValue.trim() || !reqReason.trim()) {
      showToast('Enter the requested value and a reason.', { tone: 'error' });
      return;
    }
    const req: ProfileChangeRequest = {
      id: createId('pcr'),
      employeeId: employee.id,
      field: reqField,
      requestedValue: reqValue.trim(),
      reason: reqReason.trim(),
      status: 'pending',
      createdAt: getNowISTIso(),
    };
    await repos.records.saveProfileChangeRequest(req);
    setChangeRequests((prev) => [req, ...prev]);
    setReqOpen(false);
    setReqValue('');
    setReqReason('');
    bumpData();
    showToast('Change request sent to manager.');
  };

  if (section === 'personal') {
    return (
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-[#1B1530]">Personal details</h3>
          {!canEditAll ? (
            <Button variant="secondary" size="sm" onClick={() => setReqOpen(true)}>
              Request change
            </Button>
          ) : null}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Full name">
            <Input value={employee.name} disabled />
          </Field>
          <Field label="Work email">
            <Input value={employee.email} disabled />
          </Field>
          <Field label="Phone number" htmlFor="rec-phone">
            <Input
              id="rec-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98000 00000"
            />
          </Field>
          <Field label="Date of birth">
            <Input value={employee.dateOfBirth ? formatShortDate(employee.dateOfBirth) : 'Not set'} disabled />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Address" htmlFor="rec-address">
              <Textarea
                id="rec-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="City, State"
              />
            </Field>
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={handleSaveContact} loading={saving}>
            Save contact details
          </Button>
        </div>

        {changeRequests.length > 0 ? (
          <div className="pt-4 border-t border-[#E8E5F0] space-y-2">
            <p className="text-[12px] font-semibold text-[#5F5875] uppercase tracking-wider">
              Change requests
            </p>
            {changeRequests.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-[#F6F5FA] text-[13px]"
              >
                <span>
                  <strong className="capitalize">{r.field}</strong> → {r.requestedValue}{' '}
                  <span className="text-[#5F5875]">({r.reason})</span>
                </span>
                <StatusLabel status={r.status} />
              </div>
            ))}
          </div>
        ) : null}

        <Modal
          open={reqOpen}
          title="Request profile change"
          onClose={() => setReqOpen(false)}
          maxWidth="max-w-md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setReqOpen(false)}>Cancel</Button>
              <Button onClick={handleSubmitChangeRequest}>
                <Send className="w-4 h-4" />
                Submit request
              </Button>
            </>
          }
        >
          <div className="space-y-3.5">
            <Field label="Field to update" htmlFor="cr-field">
              <Select id="cr-field" value={reqField} onChange={(e) => setReqField(e.target.value)}>
                <option value="name">Legal name</option>
                <option value="designation">Designation</option>
                <option value="department">Department</option>
                <option value="dateOfBirth">Date of birth</option>
              </Select>
            </Field>
            <Field label="Requested value" htmlFor="cr-val" required>
              <Input id="cr-val" value={reqValue} onChange={(e) => setReqValue(e.target.value)} />
            </Field>
            <Field label="Reason" htmlFor="cr-reason" required>
              <Textarea id="cr-reason" rows={2} value={reqReason} onChange={(e) => setReqReason(e.target.value)} />
            </Field>
          </div>
        </Modal>
      </Card>
    );
  }

  if (section === 'job') {
    return (
      <Card>
        <h3 className="text-[15px] font-semibold text-[#1B1530] mb-4">Job information</h3>
        <dl className="grid sm:grid-cols-2 gap-4 text-[13px]">
          <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
            <dt className="text-[#5F5875]">Employee ID</dt>
            <dd className="font-semibold text-[#1B1530] mt-0.5 tabular-nums">{employee.employeeCode}</dd>
          </div>
          <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
            <dt className="text-[#5F5875]">Department</dt>
            <dd className="font-semibold text-[#1B1530] mt-0.5">{employee.department}</dd>
          </div>
          <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
            <dt className="text-[#5F5875]">Designation</dt>
            <dd className="font-semibold text-[#1B1530] mt-0.5">{employee.designation}</dd>
          </div>
          <div className="p-3.5 rounded-[10px] bg-[#F6F5FA]">
            <dt className="text-[#5F5875]">Joining date</dt>
            <dd className="font-semibold text-[#1B1530] mt-0.5 tabular-nums">
              {employee.joiningDate ? formatShortDate(employee.joiningDate) : 'Setup needed'}
            </dd>
          </div>
        </dl>
      </Card>
    );
  }

  if (section === 'emergency') {
    return (
      <Card className="space-y-4">
        <h3 className="text-[15px] font-semibold text-[#1B1530]">Emergency contact</h3>
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Contact name" htmlFor="em-name">
            <Input id="em-name" value={emName} onChange={(e) => setEmName(e.target.value)} />
          </Field>
          <Field label="Relationship" htmlFor="em-rel">
            <Input id="em-rel" value={emRel} onChange={(e) => setEmRel(e.target.value)} placeholder="Spouse, Parent…" />
          </Field>
          <Field label="Phone number" htmlFor="em-phone">
            <Input id="em-phone" value={emPhone} onChange={(e) => setEmPhone(e.target.value)} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button onClick={handleSaveContact} loading={saving}>
            Save emergency contact
          </Button>
        </div>
      </Card>
    );
  }

  // Documents tab
  return (
    <Card className="space-y-4">
      <AlertBox tone="warning">
        Files are saved on this device only, up to 2 MB each.
      </AlertBox>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-[#1B1530]">Documents ({docs.length})</h3>
        <Button size="sm" onClick={() => setUploadOpen(true)}>
          <FileUp className="w-4 h-4" />
          Upload document
        </Button>
      </div>

      {docs.length === 0 ? (
        <EmptyState
          title="No documents yet"
          description="Add ID proofs, offer letters or certificates."
        />
      ) : (
        <div className="divide-y divide-[#E8E5F0] border border-[#E8E5F0] rounded-[12px] overflow-hidden">
          {docs.map((doc) => {
            const expiringSoon =
              doc.expiryDate &&
              doc.expiryDate >= today &&
              daysBetween(today, doc.expiryDate) <= 30;
            const expired = doc.expiryDate && doc.expiryDate < today;
            return (
              <div
                key={doc.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-white"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-[8px] bg-[#EDE9FE] text-[#5B21B6] flex items-center justify-center shrink-0">
                    <Paperclip className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#1B1530] truncate">{doc.title}</p>
                    <p className="text-[12px] text-[#5F5875] mt-0.5 tabular-nums">
                      {doc.fileName} · {formatBytes(doc.sizeBytes)}
                      {doc.expiryDate ? ` · Expires ${formatShortDate(doc.expiryDate)}` : ''}
                    </p>
                    {expired ? (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] text-[11px] font-medium">
                        <AlertTriangle className="w-3 h-3" />
                        Expired
                      </span>
                    ) : expiringSoon ? (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[11px] font-medium">
                        <AlertTriangle className="w-3 h-3" />
                        Expires in {daysBetween(today, doc.expiryDate!)} days
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => handleDownload(doc)}>
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </Button>
                  {canEditAll ? (
                    <Button variant="ghost" size="sm" onClick={() => handleDeleteDoc(doc)} aria-label="Delete document">
                      <Trash2 className="w-4 h-4 text-[#991B1B]" />
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={uploadOpen}
        title="Upload document"
        onClose={() => setUploadOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button onClick={handleUploadDoc} loading={saving}>Save document</Button>
          </>
        }
      >
        <div className="space-y-3.5">
          {docError ? <AlertBox tone="error">{docError}</AlertBox> : null}
          <Field label="Title" htmlFor="doc-title" required>
            <Input id="doc-title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="e.g. Offer Letter" />
          </Field>
          <Field label="Type" htmlFor="doc-type">
            <Select
              id="doc-type"
              value={docType}
              onChange={(e) => setDocType(e.target.value as EmployeeDocument['category'])}
            >
              <option value="id_proof">ID proof</option>
              <option value="offer_letter">Offer letter</option>
              <option value="contract">Contract</option>
              <option value="certificate">Certificate</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Issue date" htmlFor="doc-issue">
              <Input id="doc-issue" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
            </Field>
            <Field label="Expiry date" htmlFor="doc-expiry">
              <Input id="doc-expiry" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </Field>
          </div>
          <Field label="File (PDF, JPG, PNG — max 2 MB)" htmlFor="doc-file" required>
            <input
              id="doc-file"
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="text-[13px] text-[#5F5875]"
            />
          </Field>
        </div>
      </Modal>
    </Card>
  );
}
