'use client';

import { Fold, Form, TextField } from '@/components/Form';
import { request } from '@/lib/api';

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

export function NewProject() {
  return (
    <Fold title="Add a project">
      <Form
        submit="Add project"
        onSubmit={({ name = '', summary }) =>
          request('POST', '/projects', { name, slug: slugOf(name), summary })
        }
      >
        <TextField label="Name" name="name" required maxLength={80} />
        <TextField label="What it’s for" name="summary" maxLength={500} />
      </Form>
    </Fold>
  );
}
