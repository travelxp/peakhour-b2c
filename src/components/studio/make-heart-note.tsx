import { STUDIO_COPY } from "@/lib/studio-copy";

/** What step 3 says when no previews are shown: where hearts happen (the previews page opens by itself after the press). Its own file so the previews step can load apart from it. */
export function HeartStepNote() {
  return <p className="text-sm text-muted-foreground">{STUDIO_COPY.make.heart.text}</p>;
}
