import type { Metadata } from "next";
import { tripName } from "@/lib/trips";
import Trip from "./trip";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const name = await tripName((await params).id).catch(() => null);
  const title = name ? `Join the trip: ${name}` : "Trip Vote";
  const description = "Add your budget, dates and interests, then vote. No account needed.";
  return { title, description, openGraph: { title, description } };
}

export default async function Page({ params }: Props) {
  return <Trip id={(await params).id} />;
}
