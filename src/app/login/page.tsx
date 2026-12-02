import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const requested = params.next;
  const next = typeof requested === "string" &&
    /^\/invite\/aui_[A-Za-z0-9_-]{40,80}$/.test(requested)
      ? requested
      : "";
  return <LoginForm next={next} />;
}
