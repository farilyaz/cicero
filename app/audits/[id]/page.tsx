import { Workspace } from "@/components/workspace";

export default async function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  return <Workspace key={(await params).id} id={(await params).id} />;
}
