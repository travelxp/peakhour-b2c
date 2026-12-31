"use client";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ProductSelectorBody } from "@/components/shared/product-selector";
import { useProductImages } from "@/hooks/use-studio-flow";
import { useIsMobile } from "@/hooks/use-mobile";
import { MAX_BATCH_PRODUCTS, MAX_BRIEF_PRODUCTS, type PickerProduct } from "@/lib/studio-flow";
import { SELECTOR_COPY } from "@/lib/product-selector-view";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { cn } from "@/lib/utils";

const P = STUDIO_COPY.picker;
const B = STUDIO_COPY.batchStart;

/**
 * Studio's shell around the one product selector (`shared/product-selector`): a full-height bottom sheet on a phone and a side sheet on a larger screen.
 * Only products with a usable photo are listed. The picks are kept until the footer button; closing any other way leaves the plan as it was.
 */
export function ProductPicker({
  open,
  onOpenChange,
  selected,
  onChange,
  max,
  batch = false,
  doneLabel,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: string[];
  onChange: (ids: string[], products: PickerProduct[]) => void;
  max?: number;
  /** Batch mode (Pro tools, UX spec S4): up to the batch cap, and the footer button carries on to the price. */
  batch?: boolean;
  doneLabel?: (chosen: number) => string;
  /** Pressed instead of closing, when the footer button carries on (batch mode). */
  onDone?: () => void;
}) {
  const limit = max ?? (batch ? MAX_BATCH_PRODUCTS : MAX_BRIEF_PRODUCTS);
  const mobile = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={mobile ? "bottom" : "right"} className={cn("gap-3 p-4", mobile ? "h-[92dvh]" : "sm:max-w-lg")}>
        <SheetHeader className="p-0">
          <SheetTitle>{batch ? B.pickerTitle : SELECTOR_COPY.title}</SheetTitle>
          <SheetDescription>{batch ? B.pickerDescription : P.description}</SheetDescription>
        </SheetHeader>
        {open && (
          <Picks
            selected={selected}
            limit={limit}
            batch={batch}
            doneLabel={doneLabel}
            onCancel={() => onOpenChange(false)}
            onUse={(ids, products) => {
              onChange(ids, products);
              if (onDone) onDone();
              else onOpenChange(false);
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Inside the open sheet only: the Library read says whether a store import is still bringing photos in. */
function Picks({ selected, limit, batch, doneLabel, onUse, onCancel }: { selected: string[]; limit: number; batch: boolean; doneLabel?: (chosen: number) => string; onUse: (ids: string[], products: PickerProduct[]) => void; onCancel: () => void }) {
  const images = useProductImages();
  const stopped = images.imports.find((i) => i.status === "stopped");
  return (
    <ProductSelectorBody
      idOf={(i) => i.productId}
      selected={selected}
      max={limit}
      withPhoto
      studio
      requireOne={batch}
      chosenSuffix={batch ? undefined : P.forThisPicture}
      overText={batch ? B.over : P.over}
      useLabel={doneLabel}
      importing={images.imports.some((i) => i.status === "running")}
      importStopped={stopped ? (stopped.stoppedReason ?? P.importStopped) : undefined}
      onCancel={onCancel}
      onUse={(ids, seen) =>
        onUse(
          ids,
          seen.map((s) => ({ id: s.productId, title: s.title, ...(s.photo?.mediaId ? { photo: { mediaId: s.photo.mediaId, url: s.photo.url, width: s.photo.width, height: s.photo.height } } : {}) })),
        )
      }
    />
  );
}
