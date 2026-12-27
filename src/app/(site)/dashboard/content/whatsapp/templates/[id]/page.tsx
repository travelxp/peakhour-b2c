import { Suspense } from "react";
import { LoadingState } from "@/components/console/page-states";
import { MessageEditorPage } from "@/components/whatsapp/message-editor";

/** One message: its words, Meta's answer, the check and the send. Next 16: params is a Promise. */
export default async function WhatsAppMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<LoadingState shape="form" label="Opening the message…" />}>
      <MessageEditorPage id={id} />
    </Suspense>
  );
}
