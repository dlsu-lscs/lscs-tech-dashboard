import { Project } from '@/features/projects/Project';

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Project slug={(await params).slug} />;
}
