import ContributeForm from "@/components/ContributeForm";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function ContributePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/contribute");
  }
  return <ContributeForm user={user} />;
}
