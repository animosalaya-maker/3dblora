import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import LibraryDetailClient from "./library-detail-client";
import "../library.css";
export const metadata = { title: "تفاصيل العنصر — BLORA CAD" };
export default async function LibraryItemPage({ params }: { params: Promise<{ id: string }> }) {
 const user=await getCurrentUser();
 if(!user)redirect("/login");
 const {id}=await params;
 return <LibraryDetailClient id={id}/>;
}
