'use client';

import { useState } from 'react';
import { capacityIssue, focusInvalid, hasIssues, issueText, nameIssue, notesIssue, paintIssue, roomIssues, type Issue } from '@/components/app/form-rules';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { DirectorySkeleton, StatsCardSkeleton } from '@/components/app/skeleton';
import { AreaInput, ConfirmationDialog, DataTable, DetailsDialog, EmptyState, ErrorState, FormDialog, PageHeader, RowAction, StatCard, StatusBadge, TextInput } from '@/components/app/ui';
import { roomCensus } from './room-census';

type Room = {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  isActive: boolean;
  scheduleCount: number;
};

const blank = { name: '', description: '', capacity: '' };

export default function RoomsPage() {
  const { text } = useDash();
  const admin = useAdmin();
  const records = useRecords<{ items: Room[] }>('/directory/rooms');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Room | null>(null);
  const [form, setForm] = useState(blank);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [deactivate, setDeactivate] = useState<Room | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [issues, setIssues] = useState<Partial<Record<'name' | 'description' | 'capacity', Issue>>>({});

  function edit(room?: Room): void {
    setIssues({});
    records.clearError();
    setEditing(room ?? null);
    setForm(room ? { name: room.name, description: room.description ?? '', capacity: room.capacity ? String(room.capacity) : '' } : blank);
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    records.clearError();
    const trimmed = { name: form.name.trim(), description: form.description.trim(), capacity: form.capacity.trim() };
    setForm(trimmed);
    const next = roomIssues(trimmed);
    setIssues(next);
    if (hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const capacity = trimmed.capacity ? Number(trimmed.capacity) : null;
    const body = {
      name: trimmed.name,
      description: trimmed.description || null,
      capacity,
      ...(editing ? { isActive: editing.isActive } : {}),
    };
    const ok = await records.mutate(editing ? `/directory/rooms/${editing.id}` : '/directory/rooms', editing ? 'PATCH' : 'POST', body, editing ? text.roomUpdated : text.roomAdded);
    if (ok) setOpen(false);
  }

  async function setActive(room: Room, isActive: boolean): Promise<boolean> {
    return records.mutate(`/directory/rooms/${room.id}`, 'PATCH', {
      name: room.name,
      description: room.description,
      capacity: room.capacity,
      isActive,
    }, isActive ? text.roomActivated : text.roomDeactivated);
  }

  if (records.error && !records.data) return <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} />;
  if (!records.data || admin === null) {
    return (
      <>
        <PageHeader title={text.pages['/app/rooms']} lede={text.scheduleNote} />
        <div className="dk-kpi-grid">
          {Array.from({ length: 4 }, (_, index) => <StatsCardSkeleton key={index} kpi />)}
        </div>
        <DirectorySkeleton label={text.loading} columns={5} />
      </>
    );
  }
  if (!admin) return <ErrorState message={text.actionFailed} retry={text.retry} onRetry={() => undefined} />;

  const focus = records.data.items.find((room) => room.id === focusId) ?? null;
  const rooms = roomCensus(records.data.items);

  return (
    <>
      <div className="dk-roster-page">
      <PageHeader title={text.pages['/app/rooms']} lede={text.scheduleNote}>
        <button className="dk-btn" type="button" onClick={() => edit()}>{text.newRoom}</button>
      </PageHeader>
      <section className="dk-kpi-grid" aria-label={text.pages['/app/rooms']}>
        <StatCard icon="rooms" tone="default" label={text.pages['/app/rooms']} value={rooms.total} hint={text.roomTotalHint} />
        <StatCard icon="check" tone="positive" label={text.roomActive} value={rooms.active} hint={text.roomOpenHint} />
        <StatCard icon="deactivate" tone="secondary" label={text.roomInactive} value={rooms.inactive} hint={text.roomClosedHint} />
        <StatCard icon="schedules" tone="info" label={text.roomScheduled} value={rooms.scheduled} hint={text.roomScheduledHint} />
      </section>
      <section className="dk-roster">
      {records.data.items.length === 0 ? <EmptyState icon="rooms">{text.noRooms}</EmptyState> : (
        <DataTable
          columns={[text.name, text.roomCapacity, text.roomDescription, text.status, text.roomSchedules, text.actions]}
          empty={text.noRooms}
          rows={records.data.items.map((room) => ({
            id: room.id,
            cells: [
              room.name,
              room.capacity ?? text.unavailable,
              room.description || text.unavailable,
              <StatusBadge key={`${room.id}-status`} status={room.isActive ? 'ACTIVE' : 'INACTIVE'} label={room.isActive ? text.roomActive : text.roomInactive} />,
              room.scheduleCount,
              <span className="dk-row-actions" key={room.id}>
                <RowAction label={text.details} icon="view" onClick={() => setFocusId(room.id)} />
                <RowAction label={text.edit} icon="edit" onClick={() => edit(room)} />
                <RowAction label={room.isActive ? text.deactivate : text.activate} icon={room.isActive ? 'deactivate' : 'check'} onClick={() => { if (room.isActive) setDeactivate(room); else void setActive(room, true); }} />
                {room.scheduleCount === 0 ? <RowAction label={text.remove} icon="remove" danger onClick={() => setRemoveId(room.id)} /> : null}
              </span>,
            ],
          }))}
        />
      )}
      </section>
      </div>
      <DetailsDialog open={focus !== null} title={focus?.name ?? text.details} onClose={() => setFocusId(null)}>
        {focus ? (
          <>
            <dl className="dk-facts">
              <div><dt>{text.status}</dt><dd>{focus.isActive ? text.roomActive : text.roomInactive}</dd></div>
              <div><dt>{text.roomCapacity}</dt><dd>{focus.capacity ?? text.unavailable}</dd></div>
              <div><dt>{text.roomSchedules}</dt><dd>{focus.scheduleCount}</dd></div>
              <div className="dk-span"><dt>{text.roomDescription}</dt><dd>{focus.description || text.unavailable}</dd></div>
            </dl>
            {focus.scheduleCount > 0 ? <p className="dk-muted">{text.deleteRoomBody}</p> : null}
          </>
        ) : null}
      </DetailsDialog>
      <FormDialog open={open} title={editing ? text.edit : text.newRoom} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.name} required value={form.name} error={issueText(issues.name, text)} onChange={(name) => { setForm((current) => ({ ...current, name })); setIssues((current) => paintIssue(current, 'name', nameIssue(name), false)); }} onBlur={(name) => setIssues((current) => paintIssue(current, 'name', nameIssue(name), true))} />
          <AreaInput label={text.roomDescription} value={form.description} error={issueText(issues.description, text)} onChange={(description) => { setForm((current) => ({ ...current, description })); setIssues((current) => paintIssue(current, 'description', notesIssue(description), false)); }} onBlur={(description) => setIssues((current) => paintIssue(current, 'description', notesIssue(description), true))} />
          <TextInput label={text.roomCapacity} type="number" min={1} max={10000} dir="ltr" value={form.capacity} error={issueText(issues.capacity, text)} onChange={(capacity) => { setForm((current) => ({ ...current, capacity })); setIssues((current) => paintIssue(current, 'capacity', capacityIssue(capacity), false)); }} onBlur={(capacity) => setIssues((current) => paintIssue(current, 'capacity', capacityIssue(capacity), true))} />
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={deactivate !== null}
        title={deactivate ? `${text.deactivate} ${deactivate.name}` : text.deactivate}
        body={text.deactivateRoomBody}
        confirmLabel={text.deactivate}
        cancelLabel={text.cancel}
        onClose={() => setDeactivate(null)}
        onConfirm={() => {
          if (deactivate) void setActive(deactivate, false).then((ok) => { if (ok) setDeactivate(null); });
        }}
      />
      <ConfirmationDialog
        open={removeId !== null}
        title={text.deleteRoom}
        body={text.deleteRoomBody}
        confirmLabel={text.remove}
        cancelLabel={text.cancel}
        onClose={() => setRemoveId(null)}
        onConfirm={() => {
          if (removeId) void records.mutate(`/directory/rooms/${removeId}`, 'DELETE', undefined, text.roomRemoved).then((ok) => { if (ok) setRemoveId(null); });
        }}
      />
    </>
  );
}
