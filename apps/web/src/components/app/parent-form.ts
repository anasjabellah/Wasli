export type ParentDraft = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
};

export function parentSaveRequest(editingId: string | null, draft: ParentDraft): {
  path: string;
  method: 'POST' | 'PATCH';
  body: { firstName: string; lastName: string; phone: string | null; email?: string };
} {
  const profile = {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    phone: draft.phone.trim() || null,
  };
  if (editingId) {
    return { path: `/directory/parents/${editingId}`, method: 'PATCH', body: profile };
  }
  return {
    path: '/directory/parents',
    method: 'POST',
    body: { ...profile, email: draft.email.trim() },
  };
}
