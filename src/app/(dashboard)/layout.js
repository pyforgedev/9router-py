import DashboardLayout from "@/shared/components/layouts/DashboardLayout";
import { getSettings } from "@/lib/localDb";

// The dashboard is auth-gated and every page already loads its data on the client, so a
// prerendered shell buys nothing and costs correctness: the branding read below would be
// baked at build time. Render the shell per request instead.
export const dynamic = "force-dynamic";

// Branding is read here, on the server, and handed to the client layout as initial state.
// It used to arrive from a client fetch after mount, so the first paint showed the default
// logo for ~460 ms before the uploaded one replaced it.
export default async function DashboardRootLayout({ children }) {
  let brand = null;
  try {
    const settings = await getSettings();
    brand = {
      name: String(settings.appName || "").trim(),
      logoUrl: String(settings.logoUrl || "").trim(),
      faviconUrl: String(settings.faviconUrl || "").trim(),
    };
  } catch {
    brand = null;
  }
  return <DashboardLayout initialBrand={brand}>{children}</DashboardLayout>;
}

