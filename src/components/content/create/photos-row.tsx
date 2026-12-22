"use client";

import { X } from "lucide-react";
import { DrivePicker } from "@/components/composer";
import { MediaImage } from "@/components/shared/media-image";

/**
 * The photos on one version: what is attached, a way to take one off, and Drive to add more. Each version has its own row (a LinkedIn post and an Instagram post
 * rarely want the same picture), and the channel's own rules judge the file in the picker. A locked version shows its photos and nothing to change.
 */
export function PhotosRow({ channel, name, urls, onChange, locked }: { channel: string; name: string; urls: string[]; onChange: (urls: string[]) => void; locked: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${name} photos`}>
      {urls.map((url, i) => (
        <span key={url} className="relative inline-block">
          <MediaImage src={url} alt={`${name} photo ${i + 1}`} width={56} height={56} className="size-14 rounded-md border object-cover" />
          {!locked && (
            <button
              type="button"
              aria-label={`Remove ${name} photo ${i + 1}`}
              onClick={() => onChange(urls.filter((u) => u !== url))}
              className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full border bg-background text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" aria-hidden />
            </button>
          )}
        </span>
      ))}
      {!locked && (
        <DrivePicker
          destination={{ kind: "post", channel }}
          attached={urls.length}
          addLabel="Add to post"
          onSelect={(assets) => onChange([...urls, ...assets.map((a) => a.url).filter((u) => !urls.includes(u))])}
        />
      )}
      {urls.length === 0 && locked && <span className="text-sm text-muted-foreground">No photos</span>}
    </div>
  );
}
