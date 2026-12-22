import { Deliverable } from '@/features/deliverables/Deliverable';

export default async function DeliverablePage({ params }: { params: Promise<{ id: string }> }) {
  return <Deliverable id={(await params).id} />;
}
