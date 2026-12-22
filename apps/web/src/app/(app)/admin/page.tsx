'use client';

import { useQuery } from '@tanstack/react-query';
import { PageTitle } from '@/components/Section';
import { ExamMode } from '@/features/admin/ExamMode';
import { Integrations } from '@/features/admin/Integrations';
import { NewYear } from '@/features/admin/NewYear';
import { People } from '@/features/admin/People';
import { Teams } from '@/features/admin/Teams';
import { meOptions } from '@/lib/queries';

export default function AdminPage() {
  const { data: me } = useQuery(meOptions);
  if (!me) return null; // The layout only shows pages once this has loaded.
  const { admin, divisionHead } = me.roles;
  if (!admin && !divisionHead)
    return <p role="alert">You don’t have permission to see this page.</p>;
  return (
    <>
      <PageTitle>Admin</PageTitle>
      {divisionHead && <ExamMode />}
      <Integrations />
      <Teams />
      <People canGiveRoles={divisionHead} meId={me.id} />
      {divisionHead && <NewYear />}
    </>
  );
}
