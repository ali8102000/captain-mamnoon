import { APP_VARIANT } from "@/lib/app-variant";

export const BRAND_ROLE_LABEL = APP_VARIANT === "driver"
  ? "ممنون كابتن"
  : APP_VARIANT === "large_driver"
    ? "ممنون ناقل"
    : APP_VARIANT === "worker"
      ? "ممنون أسطة"
      : "ممنون";
