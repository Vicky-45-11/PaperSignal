import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/site/auth-forms";

export const metadata: Metadata = { title: "Sign in", alternates: { canonical: "/login" } };
export default function Page() { return <Suspense><LoginForm /></Suspense>; }
