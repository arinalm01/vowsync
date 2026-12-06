export interface VendorCredit {
  role: string;
  vendor_name: string;
  instagram_handle: string | null;
  tiktok_handle: string | null;
}

function formatHandle(handle: string | null): string | null {
  if (!handle) return null;
  const trimmed = handle.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function buildCaptionWithVendors(baseCaption: string, vendors: VendorCredit[]): string {
  const cleanBase = baseCaption.trim();
  const lowerBase = cleanBase.toLowerCase();
  const lines: string[] = [];

  for (const v of vendors) {
    const ig = formatHandle(v.instagram_handle);
    const tt = formatHandle(v.tiktok_handle);

    const igMissing = ig ? !lowerBase.includes(ig.toLowerCase()) : false;
    const ttMissing = tt ? !lowerBase.includes(tt.toLowerCase()) : false;

    if (ig && tt) {
      if (igMissing || ttMissing) {
        lines.push(`${v.role}: ${ig} (TikTok: ${tt})`);
      }
    } else if (ig && igMissing) {
      lines.push(`${v.role}: ${ig}`);
    } else if (tt && ttMissing) {
      lines.push(`${v.role}: TikTok ${tt}`);
    } else if (!ig && !tt && !lowerBase.includes(v.vendor_name.toLowerCase())) {
      lines.push(`${v.role}: ${v.vendor_name}`);
    }
  }

  if (lines.length === 0) return cleanBase;
  if (!cleanBase) return lines.join("\n");
  return `${cleanBase}\n\n${lines.join("\n")}`;
}
