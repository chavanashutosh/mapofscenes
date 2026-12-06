import Link from "next/link";
import DevelopersSuccess from "@/components/DevelopersSuccess";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";

type Props = {
  searchParams: Promise<{ session_id?: string | string[] }>;
};

export const metadata = {
  title: "API key issued",
  description: "Your Map of Scenes Agent API key.",
};

export default async function DevelopersSuccessPage({ searchParams }: Props) {
  const params = await searchParams;
  const sessionId =
    typeof params.session_id === "string" ? params.session_id : null;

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
