import { Suspense } from "react";
import { LoadingState } from "@/components/console/page-states";
import { MessageEditorPage } from "@/components/whatsapp/message-editor";

/** A new message: the question first, or the editor when another language of a message is being started (`?name=&language=&from=`). */
export default function NewWhatsAppMessagePage() {
  return (
    <Suspense fallback={<LoadingState shape="form" label="Opening the message…" />}>
      <MessageEditorPage />
    </Suspense>
  );
}
