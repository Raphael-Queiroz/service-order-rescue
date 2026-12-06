import type { Metadata } from "next";
import { BeforePrototype } from "./before-client";

export const metadata: Metadata = {
  title: "Ipe Repair Workshop · Browser-only demo",
  description: "Browser-only before snapshot demonstrating isolated localStorage state.",
};

export default function BeforePage() {
  return <BeforePrototype />;
}
