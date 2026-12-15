import "@/components/concept/concept.css";

/*
 * Layout rhythm for the SEO template kit, taken from the concept artifact (the .band rhythm, the 1200px container with a
 * 20px phone gutter, the .kick eyebrow, the h2 scale). The colours and fonts come from the `.kx` token scope in
 * components/concept/concept.css, which Frame and the other kit entry points put on their <main>.
 */
export const wrap = "mx-auto w-full max-w-[1200px] px-[max(5vw,20px)]";
export const sectionPad = "py-[clamp(56px,8vw,112px)]";
export const eyebrowCls = "kx-kick";
export const h2Cls = "mt-[18px] font-semibold text-[clamp(34px,4.6vw,66px)] leading-[1.02] tracking-[-0.045em] text-balance";
export const subCls = "mt-5 max-w-[620px] text-[clamp(18px,1.6vw,21px)] text-muted-foreground";
export const primaryBtn = "kx-btn kx-pk group";
export const ghostBtn = "kx-btn kx-ln";
export const linkCls =
  "font-semibold text-foreground underline decoration-brand decoration-2 underline-offset-4 hover:text-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm";
export const cardCls = "rounded-[20px] border bg-card";
