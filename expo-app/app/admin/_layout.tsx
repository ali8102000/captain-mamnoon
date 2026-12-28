import { Redirect, Slot } from "expo-router";
import { APP_VARIANT } from "@/lib/app-variant";

export default function AdminRouteLayout() {
  if (APP_VARIANT !== "customer") return <Redirect href="/" />;
  return <Slot />;
}
