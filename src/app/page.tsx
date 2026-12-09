import { connection } from "next/server";
import AuthGuard from "@/components/auth/auth-guard";
import LoginForm from "@/components/auth/login-form";
import ReaderHome from "@/components/home/reader-home";
import { DEMO_CREDENTIALS, isDummyAuthEnabled } from "@/lib/auth/demo";

export default async function HomePage() {
  await connection();
  const demo = isDummyAuthEnabled() ? DEMO_CREDENTIALS : null;
  return (
    <AuthGuard signedOut={<LoginForm demo={demo} />}>
      <ReaderHome />
    </AuthGuard>
  );
}
