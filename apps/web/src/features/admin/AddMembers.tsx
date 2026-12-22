'use client';

import { Fold, Form, LongField } from '@/components/Form';
import { ApiError, request } from '@/lib/api';
import { parseMembers } from './parseMembers';

export function AddMembers({ canAddHeads }: { canAddHeads: boolean }) {
  return (
    <Fold title="Add members">
      <Form
        submit="Add them"
        onSubmit={({ members = '', head }) => {
          const parsed = parseMembers(members);
          if (parsed.length === 0) {
            throw new ApiError({ title: 'Add at least one person.', status: 400, requestId: '' });
          }
          return request('POST', '/admin/people', { members: parsed, head: head === 'on' });
        }}
      >
        <LongField
          label="People, one per line"
          name="members"
          required
          rows={6}
          hint="Full name, DLSU email, then their GitHub username if they have one. For example: Ari Mendoza, ari_mendoza@dlsu.edu.ph, ari-gh"
        />
        {canAddHeads && (
          <label className="flex items-start gap-2 py-1">
            <input type="checkbox" name="head" className="mt-1 size-4 shrink-0 accent-primary" />
            Add them as heads. Heads decide on late work and see their area’s follow-ups.
          </label>
        )}
      </Form>
    </Fold>
  );
}
