import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import LibraryClient from "./library-client";
import "./library.css";
export const metadata = { title: "المكتبة الهندسية — BLORA CAD" };
export default async function LibraryPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <LibraryClient />;
}
