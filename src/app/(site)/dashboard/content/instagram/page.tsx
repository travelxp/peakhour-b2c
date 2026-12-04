import { ChannelPage } from "@/components/content/channel-page";
import { CommentsWorkspace } from "@/components/meta-comments/comments-workspace";
import { MetaHub } from "../_meta-hub/meta-hub";

export default function InstagramHubPage() {
  return (
    <ChannelPage channel="instagram" description="See how your Instagram account is doing and everything posted on it." manageLabel="Posts and moderation">
      <MetaHub channel="instagram" />
      <section aria-labelledby="moderate" className="mt-6 flex flex-col gap-3">
        <h2 id="moderate" className="font-display text-[0.9375rem] font-semibold">Hide or delete comments</h2>
        <CommentsWorkspace platform="instagram" />
      </section>
    </ChannelPage>
  );
}
