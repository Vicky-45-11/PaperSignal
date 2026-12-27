import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupForm } from "@/components/site/auth-forms";

export const metadata: Metadata = { title: "Create an account", alternates: { canonical: "/signup" } };
export default function Page() { return <Suspense><SignupForm /></Suspense>; }
