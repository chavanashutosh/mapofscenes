import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import DevelopersSuccess from "@/components/DevelopersSuccess";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ session_id?: string | string[] }>;
};

export const metadata = {
  title: "API key issued",
  description: "Your Map of Scenes Agent API key.",
  robots: { index: false, follow: false },
};

export default async function DevelopersSuccessPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const sp = await searchParams;
  const sessionId =
    typeof sp.session_id === "string" ? sp.session_id : null;

  return (
    <div className="detail-page developers-page">
      <header className="detail-header">
        <MapOfScenesLogo />
        <div className="detail-header-actions">
          <Link href="/developers" className="back-link">
            Back to docs
          </Link>
        </div>
      </header>
      <main className="detail-main developers-main">
        <p className="panel-eyebrow">Checkout</p>
        <h1 className="detail-title">Agent API key</h1>
        {sessionId ? (
          <DevelopersSuccess sessionId={sessionId} />
        ) : (
          <p className="form-error">
            Missing checkout session. Return to{" "}
            <Link href="/developers">/developers</Link> to purchase access.
          </p>
        )}
      </main>
    </div>
  );
}
