"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WA_NEW_MESSAGE, type MessageRow } from "@/lib/wa-channel";
import { addableLanguages } from "@/lib/wa-template-editor";

/** The new-version link: the editor opens on the message, in the language picked, starting from the words it already has. */
/** The version a new language starts from: the one changed most recently (the api names it in `next.id`, and each language carries when it changed). */
export function seedVersionId(row: MessageRow): string | undefined {
  const dated = row.languages.filter((l) => l.id && l.updatedAt).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return dated[0]?.id ?? row.next.id;
}

export const addLanguageHref = (row: MessageRow, language: string): string => {
  const from = seedVersionId(row);
  return `${WA_NEW_MESSAGE}?name=${encodeURIComponent(row.name)}&language=${encodeURIComponent(language)}${from ? `&from=${encodeURIComponent(from)}` : ""}`;
};


export function AddLanguageDialog({ row, onClose }: { row: MessageRow | null; onClose: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const options = row ? addableLanguages(row.languages.map((l) => l.language)) : [];
  const held = row?.languages.map((l) => l.languageName).join(", ");
  return (
    <Dialog open={row !== null} onOpenChange={(o) => { if (!o) { setCode(""); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a language to “{row?.title}”</DialogTitle>
          <DialogDescription>Meta approves each language separately. The ones you have keep sending.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="wa-add-language" className="text-sm font-medium">Language</label>
          <Select value={code} onValueChange={setCode}>
            <SelectTrigger id="wa-add-language"><SelectValue placeholder="Pick a language" /></SelectTrigger>
            <SelectContent>{options.map((o) => <SelectItem key={o.code} value={o.code}>{o.name}</SelectItem>)}</SelectContent>
          </Select>
          {held ? <p className="text-micro text-muted-foreground">{held} {row!.languages.length === 1 ? "is" : "are"} already there, so can&apos;t be picked again.</p> : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => { setCode(""); onClose(); }}>Cancel</Button>
          <Button disabled={!code} onClick={() => row && router.push(addLanguageHref(row, code))}>Start the {options.find((o) => o.code === code)?.name ?? ""} version</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
