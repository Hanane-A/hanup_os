import AcceptInvitation from "@/components/invitation/AcceptInvitation";

export default async function InvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <AcceptInvitation token={token ?? ""} />;
}
